// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3.1、§7；使用者裁定 12/09：學識點同時用於買戰法與升學堂等級（一種點數、兩個用途）
/**
 * AcademyKnowledgeLedger — 學識點統一帳本（純函式，不依賴 cc，不接畫面）。
 *
 * 一種點數、兩個用途：
 * - 入帳來源（KnowledgeSource）：課程（course）、外出（outing）、期中（midterm）、夏訓（summer）、風華祭排名賽（festival）。
 * - 花費用途（KnowledgeUse）：買戰法（tactic）、升學堂等級（facility）。
 *
 * 帳本同時保存明細（entries），每筆記錄來源或用途、金額、花費後餘額，方便畫面顯示與除錯。
 * 不變式：balance = earned − spent，三者皆為非負整數，且 balance 不為負數。
 *
 * 只新增轉接函式（toSkillPointLedger／fromSkillPointLedger／purchaseTacticWithKnowledge），
 * 不改 AcademySkillPointLedger 與 AcademyGraduationPurchase 既有函式的簽名與行為。
 * 所有函式都不修改傳入物件；回傳新物件。
 */
import knowledgeJson from '../../../../resources/data/academy-knowledge-ledger.json';
import { FACILITY_MAX_LEVEL } from './AcademyFacilityLevel';
import {
    quoteTacticPrice,
    readAcademyPoints,
    tacticBlockReason,
    withinSeasonCap,
    type AcademySkillPointLedger,
    type AcademySkillTier,
} from './AcademySkillPointLedger';

/** 入帳來源。 */
export type KnowledgeSource = 'course' | 'outing' | 'midterm' | 'summer' | 'festival';
/** 花費用途。 */
export type KnowledgeUse = 'tactic' | 'facility';

export const KNOWLEDGE_SOURCES: readonly KnowledgeSource[] = ['course', 'outing', 'midterm', 'summer', 'festival'];
export const KNOWLEDGE_USES: readonly KnowledgeUse[] = ['tactic', 'facility'];

/** 明細一筆。kind 為 earn（入帳）或 spend（花費）；category 為來源或用途。 */
export interface KnowledgeEntry {
    readonly kind: 'earn' | 'spend';
    readonly category: KnowledgeSource | KnowledgeUse;
    readonly amount: number;
    /** 這筆變動之後的餘額 */
    readonly balanceAfter: number;
    /** 關聯的戰法 id 或學堂 id（選填） */
    readonly refId?: string;
    /** 發生的回合（選填） */
    readonly turn?: number;
}

/** 統一學識點帳本。entries 依發生順序排列。 */
export interface AcademyKnowledgeLedger {
    readonly balance: number;
    readonly earned: number;
    readonly spent: number;
    readonly entries: readonly KnowledgeEntry[];
}

/** 帳本操作結果。ok:false 時 ledger 為傳入的原物件。 */
export type KnowledgeLedgerResult =
    | { ok: true; ledger: AcademyKnowledgeLedger }
    | { ok: false; ledger: AcademyKnowledgeLedger; reason: 'invalid-amount' | 'unknown-source' | 'unknown-use' | 'insufficient' };

/** 升學堂結果。level 為升級後的等級（失敗時為原等級）。 */
export type FacilityUpgradeResult =
    | { ok: true; ledger: AcademyKnowledgeLedger; level: number; price: number }
    | { ok: false; ledger: AcademyKnowledgeLedger; level: number; price: number; reason: 'invalid-level' | 'max-level' | 'insufficient' };

/** 買戰法結果（沿用 purchaseTactic 的計價與上限判定，成功時同步記入統一明細）。 */
export type KnowledgeTacticPurchaseResult =
    | { ok: true; ledger: AcademyKnowledgeLedger; price: number }
    | { ok: false; ledger: AcademyKnowledgeLedger; price: number; reason: 'insufficient' | 'season-cap' | 'invalid-amount' | 'secret' | 'learned' };

/** 升學堂價格表（academy-knowledge-ledger.json）的型別。 */
export interface AcademyKnowledgeConfig {
    schemaVersion: number;
    facilityUpgradeCost: Record<string, number>;
}

export const ACADEMY_KNOWLEDGE_CONFIG = knowledgeJson as unknown as AcademyKnowledgeConfig;

/** 畫面文案的 i18n 鍵（四語系只新增 ui.academy.ledger.*）。 */
export const KNOWLEDGE_LABEL_KEYS = {
    source: {
        course: 'ui.academy.ledger.source.course',
        outing: 'ui.academy.ledger.source.outing',
        midterm: 'ui.academy.ledger.source.midterm',
        summer: 'ui.academy.ledger.source.summer',
        festival: 'ui.academy.ledger.source.festival',
    },
    use: {
        tactic: 'ui.academy.ledger.use.tactic',
        facility: 'ui.academy.ledger.use.facility',
    },
} as const;

function isNonNegativeInteger(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** 建立空帳本（0 點）。學識點只能經由入帳函式增加，不設起始值。 */
export function createKnowledgeLedger(): AcademyKnowledgeLedger {
    return { balance: 0, earned: 0, spent: 0, entries: [] };
}

/**
 * 入帳：來源必須是 KNOWLEDGE_SOURCES 之一，金額為非負整數。金額 0 視為合法但不產生明細。
 */
export function earnKnowledge(
    ledger: AcademyKnowledgeLedger,
    source: KnowledgeSource,
    amount: number,
    options: { refId?: string; turn?: number } = {},
): KnowledgeLedgerResult {
    if (!KNOWLEDGE_SOURCES.includes(source)) {
        return { ok: false, ledger, reason: 'unknown-source' };
    }
    if (!isNonNegativeInteger(amount)) {
        return { ok: false, ledger, reason: 'invalid-amount' };
    }
    if (amount === 0) {
        return { ok: true, ledger };
    }
    const balance = ledger.balance + amount;
    return {
        ok: true,
        ledger: {
            balance,
            earned: ledger.earned + amount,
            spent: ledger.spent,
            entries: [...ledger.entries, buildEntry('earn', source, amount, balance, options)],
        },
    };
}

/**
 * 花費：用途必須是 KNOWLEDGE_USES 之一，金額為非負整數。餘額不足時回 insufficient，帳本不變。
 */
export function spendKnowledge(
    ledger: AcademyKnowledgeLedger,
    use: KnowledgeUse,
    amount: number,
    options: { refId?: string; turn?: number } = {},
): KnowledgeLedgerResult {
    if (!KNOWLEDGE_USES.includes(use)) {
        return { ok: false, ledger, reason: 'unknown-use' };
    }
    if (!isNonNegativeInteger(amount)) {
        return { ok: false, ledger, reason: 'invalid-amount' };
    }
    if (amount > ledger.balance) {
        return { ok: false, ledger, reason: 'insufficient' };
    }
    if (amount === 0) {
        return { ok: true, ledger };
    }
    const balance = ledger.balance - amount;
    return {
        ok: true,
        ledger: {
            balance,
            earned: ledger.earned,
            spent: ledger.spent + amount,
            entries: [...ledger.entries, buildEntry('spend', use, amount, balance, options)],
        },
    };
}

function buildEntry(
    kind: 'earn' | 'spend',
    category: KnowledgeSource | KnowledgeUse,
    amount: number,
    balanceAfter: number,
    options: { refId?: string; turn?: number },
): KnowledgeEntry {
    const entry: { -readonly [K in keyof KnowledgeEntry]: KnowledgeEntry[K] } = { kind, category, amount, balanceAfter };
    if (options.refId !== undefined) entry.refId = options.refId;
    if (options.turn !== undefined) entry.turn = options.turn;
    return entry;
}

/** 升到第 level 級學堂所需學識點（level 1～FACILITY_MAX_LEVEL）。 */
export function facilityUpgradePrice(level: number): number {
    if (!Number.isInteger(level) || level < 1 || level > FACILITY_MAX_LEVEL) {
        throw new RangeError(`升級目標等級必須為 1～${FACILITY_MAX_LEVEL} 的整數，收到 ${level}`);
    }
    const price = ACADEMY_KNOWLEDGE_CONFIG.facilityUpgradeCost[String(level)];
    if (!isNonNegativeInteger(price)) {
        throw new RangeError(`facilityUpgradeCost 缺少第 ${level} 級價格`);
    }
    return price;
}

/**
 * 用學識點把學堂從 currentLevel 升一級。不改學堂進度（TURNS_PER_FACILITY_LEVEL 與夏訓仍走 AcademyFacilityLevel）；
 * 呼叫端依回傳的 level 更新該學堂等級。已達上限、等級不合法或餘額不足時回 ok:false。
 */
export function upgradeFacilityWithKnowledge(
    ledger: AcademyKnowledgeLedger,
    currentLevel: number,
    facilityId: string,
    options: { turn?: number } = {},
): FacilityUpgradeResult {
    if (!Number.isInteger(currentLevel) || currentLevel < 0 || currentLevel > FACILITY_MAX_LEVEL) {
        return { ok: false, ledger, level: currentLevel, price: 0, reason: 'invalid-level' };
    }
    if (currentLevel >= FACILITY_MAX_LEVEL) {
        return { ok: false, ledger, level: currentLevel, price: 0, reason: 'max-level' };
    }
    const nextLevel = currentLevel + 1;
    const price = facilityUpgradePrice(nextLevel);
    const spent = spendKnowledge(ledger, 'facility', price, { refId: facilityId, turn: options.turn });
    if (!spent.ok) {
        return { ok: false, ledger, level: currentLevel, price, reason: 'insufficient' };
    }
    return { ok: true, ledger: spent.ledger, level: nextLevel, price };
}

/**
 * 買戰法（Lv1）：價格與上限判定與 purchaseTactic 相同（共用 quoteTacticPrice，含選填 seasonDiscountPct），
 * 扣點走 spendKnowledge（用途 tactic），成功時同步記入統一明細。
 * AcademyGraduationPurchase.purchaseTacticFromKnowledge 轉呼叫本函式。
 */
export function purchaseTacticWithKnowledge(
    ledger: AcademyKnowledgeLedger,
    tacticId: string,
    tier: AcademySkillTier,
    options: {
        purchasesThisSeason: number;
        spentThisSeason: number;
        hintLevel?: number;
        seasonDiscountPct?: number;
        /** 敏學折扣百分比（選填）；由 quickLearnDiscountPct 取得 */
        quickLearnPct?: number;
        turn?: number;
        /** 已學會的戰法 id（選填）：列入即回 learned，不扣點。 */
        learnedIds?: ReadonlySet<string> | readonly string[];
        /** 奧義 id（選填，與靜態表取聯集）：列入即回 secret，不扣點。 */
        secretIds?: readonly string[];
    },
): KnowledgeTacticPurchaseResult {
    // 身分檢查與結業版（purchaseTacticFromKnowledge）共用 tacticBlockReason：擋奧義與已學會。
    const blocked = tacticBlockReason(tacticId, options);
    if (blocked) return { ok: false, ledger, price: 0, reason: blocked };
    // 計價與上限判定同 purchaseTactic（共用 quoteTacticPrice／withinSeasonCap），扣點走 spendKnowledge。
    const price = quoteTacticPrice(tier, options);
    if (!withinSeasonCap(options.spentThisSeason, price)) {
        return { ok: false, ledger, price, reason: 'season-cap' };
    }
    const spent = spendKnowledge(ledger, 'tactic', price, { refId: tacticId, turn: options.turn });
    if (!spent.ok) {
        return { ok: false, ledger, price, reason: spent.reason === 'insufficient' ? 'insufficient' : 'invalid-amount' };
    }
    return { ok: true, ledger: spent.ledger, price };
}

/** 轉接：統一帳本 → 既有 AcademySkillPointLedger（只取 balance／earned／spent，供 purchaseTactic 等既有函式使用）。 */
export function toSkillPointLedger(ledger: AcademyKnowledgeLedger): AcademySkillPointLedger {
    return { balance: ledger.balance, earned: ledger.earned, spent: ledger.spent };
}

/**
 * 轉接：既有 AcademySkillPointLedger → 統一帳本。既有數字原樣保留；若 earned 大於 0，
 * 以一筆 course 明細（refId 'legacy-carry'）記下舊點數，讓明細加總與 earned 對得上。
 */
export function fromSkillPointLedger(ledger: AcademySkillPointLedger): AcademyKnowledgeLedger {
    const entries: KnowledgeEntry[] = [];
    if (ledger.earned > 0) {
        entries.push({ kind: 'earn', category: 'course', amount: ledger.earned, balanceAfter: ledger.earned, refId: 'legacy-carry' });
    }
    if (ledger.spent > 0) {
        entries.push({
            kind: 'spend',
            category: 'tactic',
            amount: ledger.spent,
            balanceAfter: ledger.balance,
            refId: 'legacy-carry',
        });
    }
    return { balance: ledger.balance, earned: ledger.earned, spent: ledger.spent, entries };
}

/** 存檔裡的帳本是否結構合格（三個數字皆為非負整數，且 balance = earned − spent）。 */
export function isKnowledgeLedgerShape(raw: unknown): boolean {
    const r = raw as Partial<AcademyKnowledgeLedger> | null | undefined;
    return !!r && isNonNegativeInteger(r.balance) && isNonNegativeInteger(r.earned)
        && isNonNegativeInteger(r.spent) && r.balance === r.earned - r.spent;
}

/**
 * 轉接讀取：從快照取「目前有效的學識點帳本」，不合併兩本帳、不改快照欄位。
 * 優先讀 knowledgeLedger（結構合格才採用）；沒有或壞掉且尚未遷移（academyPointsMigrated 不是 true）時，
 * 改讀舊 academyPoints 並轉成統一帳本；已遷移但帳本壞掉回空帳本，避免舊值回彈。兩者都沒有回空帳本。
 * 所有「讀餘額」的地方都走這支；舊欄位 academyPoints 視為唯讀。
 */
export function readSnapshotKnowledgeLedger(
    snapshot: { readonly knowledgeLedger?: unknown; readonly academyPoints?: unknown; readonly academyPointsMigrated?: boolean },
): AcademyKnowledgeLedger {
    if (isKnowledgeLedgerShape(snapshot.knowledgeLedger)) return readKnowledgeLedger(snapshot.knowledgeLedger);
    if (snapshot.academyPointsMigrated === true) return createKnowledgeLedger();
    return fromSkillPointLedger(readAcademyPoints(snapshot.academyPoints));
}

/**
 * 快照入帳（S13 唯一寫入口）：把 amount 以 source 記入統一帳本，回傳新帳本；呼叫端自行寫回 knowledgeLedger。
 * 金額不合法時回原帳本。舊 academyPoints 不會被改動。
 */
export function earnSnapshotKnowledge(
    snapshot: { readonly knowledgeLedger?: unknown; readonly academyPoints?: unknown; readonly academyPointsMigrated?: boolean },
    source: KnowledgeSource,
    amount: number,
    options: { refId?: string; turn?: number } = {},
): AcademyKnowledgeLedger {
    return earnKnowledge(readSnapshotKnowledgeLedger(snapshot), source, amount, options).ledger;
}

/**
 * 舊存檔一次性遷移：未標記 academyPointsMigrated 時，把學識點收斂到 knowledgeLedger 並打旗標。
 * 已有合格帳本以帳本為準；否則有舊 academyPoints 就轉成期初餘額；兩者都沒有不補點、不打旗標。
 * 已打旗標的快照原樣回傳（不重轉）。回傳新物件，舊 academyPoints 保留為唯讀。
 */
export function migrateLegacyAcademyPoints<T extends { knowledgeLedger?: AcademyKnowledgeLedger; academyPoints?: unknown; academyPointsMigrated?: boolean }>(
    snapshot: T,
): T {
    if (snapshot.academyPointsMigrated === true) return snapshot;
    if (isKnowledgeLedgerShape(snapshot.knowledgeLedger)) {
        return { ...snapshot, knowledgeLedger: readKnowledgeLedger(snapshot.knowledgeLedger), academyPointsMigrated: true };
    }
    if (snapshot.academyPoints === undefined) return snapshot;
    return { ...snapshot, knowledgeLedger: fromSkillPointLedger(readAcademyPoints(snapshot.academyPoints)), academyPointsMigrated: true };
}

/**
 * 讀回存檔。舊檔缺欄、型別錯誤時回空帳本（0 點），不補點。
 * balance ≠ earned − spent 時不歸零：只要 earned ≥ spent 就保留 earned − spent 當餘額（審查 L3）；無法還原才回空帳本。
 * 明細中不合法的筆數會被略過；明細不影響餘額的判定。
 */
export function readKnowledgeLedger(raw: unknown): AcademyKnowledgeLedger {
    const r = raw as Partial<AcademyKnowledgeLedger> | null | undefined;
    if (!r || !isNonNegativeInteger(r.balance) || !isNonNegativeInteger(r.earned) || !isNonNegativeInteger(r.spent)) {
        return createKnowledgeLedger();
    }
    if (r.earned < r.spent) {
        return createKnowledgeLedger();
    }
    const entries = Array.isArray(r.entries) ? r.entries.filter(isValidEntry).map(copyEntry) : [];
    return { balance: r.earned - r.spent, earned: r.earned, spent: r.spent, entries };
}

function isValidEntry(value: unknown): value is KnowledgeEntry {
    const e = value as Partial<KnowledgeEntry> | null | undefined;
    if (!e || (e.kind !== 'earn' && e.kind !== 'spend')) return false;
    const categoryOk = e.kind === 'earn'
        ? KNOWLEDGE_SOURCES.includes(e.category as KnowledgeSource)
        : KNOWLEDGE_USES.includes(e.category as KnowledgeUse);
    if (!categoryOk) return false;
    if (!isNonNegativeInteger(e.amount) || !isNonNegativeInteger(e.balanceAfter)) return false;
    if (e.refId !== undefined && typeof e.refId !== 'string') return false;
    if (e.turn !== undefined && !isNonNegativeInteger(e.turn)) return false;
    return true;
}

function copyEntry(entry: KnowledgeEntry): KnowledgeEntry {
    return buildEntry(entry.kind, entry.category, entry.amount, entry.balanceAfter, {
        refId: entry.refId,
        turn: entry.turn,
    });
}
