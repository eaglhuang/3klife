// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3.1、§7；PROG-2-11506（學識點明細畫面模型）
/**
 * AcademyKnowledgeLedgerView — 學識點明細畫面模型（純函式，不依賴 cc，不接畫面）。
 *
 * 輸入任意存檔值（經 readKnowledgeLedger 讀成統一帳本），輸出畫面可直接排版的資料：
 * - 餘額（balance）與本學年入帳（依來源分組：課程、祈禱溢出、外出、期中、夏訓）。
 * - 花費（依用途分組：買戰法、升學堂），以及最近 10 筆明細（新到舊）。
 * - 下一級學堂所需點數與是否足夠。
 *
 * 文字一律只給 i18n 鍵與參數，鍵用既有 ui.academy.ledger.*。缺的鍵列在 PENDING_I18N_KEYS，交 i18nwave 補。
 * 祈禱溢出在帳本是 course 來源、refId 為 goddess-prayer；本檔只在畫面模型拆成獨立一組，不改帳本。
 * 不修改傳入物件、不改帳本、引擎或畫面元件。
 */
import { FACILITY_MAX_LEVEL } from './AcademyFacilityLevel';
import {
    KNOWLEDGE_LABEL_KEYS,
    KNOWLEDGE_USES,
    facilityUpgradePrice,
    readKnowledgeLedger,
    type KnowledgeEntry,
    type KnowledgeSource,
    type KnowledgeUse,
} from './AcademyKnowledgeLedger';

/** 祈禱溢出在帳本中的 refId（AcademyGoddessPrayer 入帳時設定）。 */
export const GODDESS_PRAYER_REF_ID = 'goddess-prayer';

/** 最近明細筆數上限。 */
export const KNOWLEDGE_RECENT_LIMIT = 10;

/**
 * 目前缺少、需要交 i18nwave 補進四語系 ui.academy.ledger.* 的鍵。
 * 補齊後從這裡移除（測試會檢查：清單內的鍵不得已存在於 zh-TW.json）。
 */
export const PENDING_I18N_KEYS: readonly string[] = [
    'ui.academy.ledger.source.prayer',
    'ui.academy.ledger.section.income',
    'ui.academy.ledger.section.spend',
    'ui.academy.ledger.section.recent',
    'ui.academy.ledger.next.need',
    'ui.academy.ledger.next.enough',
    'ui.academy.ledger.next.short',
];

export const KNOWLEDGE_VIEW_KEYS = {
    title: 'ui.academy.ledger.title',
    balance: 'ui.academy.ledger.balance',
    incomeSection: 'ui.academy.ledger.section.income',
    spendSection: 'ui.academy.ledger.section.spend',
    recentSection: 'ui.academy.ledger.section.recent',
    prayer: 'ui.academy.ledger.source.prayer',
    nextNeed: 'ui.academy.ledger.next.need',
    nextEnough: 'ui.academy.ledger.next.enough',
    nextShort: 'ui.academy.ledger.next.short',
    kindEarn: 'ui.academy.ledger.kind.earn',
    kindSpend: 'ui.academy.ledger.kind.spend',
} as const;

/** 入帳分組：課程、祈禱溢出、外出、期中、夏訓。 */
export type KnowledgeIncomeGroup = KnowledgeSource | 'prayer';
/** 花費分組：買戰法、升學堂。 */
export type KnowledgeSpendGroup = KnowledgeUse;

export interface KnowledgeIncomeRow {
    readonly group: KnowledgeIncomeGroup;
    readonly labelKey: string;
    readonly amount: number;
}

export interface KnowledgeSpendRow {
    readonly group: KnowledgeSpendGroup;
    readonly labelKey: string;
    readonly amount: number;
    readonly count: number;
}

export interface KnowledgeRecentRow {
    readonly kind: 'earn' | 'spend';
    readonly kindKey: string;
    readonly categoryKey: string;
    readonly amount: number;
    readonly balanceAfter: number;
    readonly turn?: number;
    readonly refId?: string;
}

export interface KnowledgeNextFacility {
    /** 下一級等級（1～FACILITY_MAX_LEVEL）。 */
    readonly level: number;
    readonly price: number;
    readonly affordable: boolean;
    /** 還差的點數；足夠時為 0。 */
    readonly shortBy: number;
    /** 「下一級需要 {0} 點」的鍵，參數為 price。 */
    readonly needKey: string;
    /** 「足夠」或「還差」的鍵；足夠時參數為 0，不足時參數為 shortBy。 */
    readonly statusKey: string;
}

export interface AcademyKnowledgeLedgerView {
    readonly titleKey: string;
    readonly balanceKey: string;
    readonly incomeSectionKey: string;
    readonly spendSectionKey: string;
    readonly recentSectionKey: string;
    readonly balance: number;
    /** 本學年入帳合計（income 各組加總）。 */
    readonly yearEarned: number;
    readonly income: readonly KnowledgeIncomeRow[];
    /** 花費總計（全部明細）。 */
    readonly spentTotal: number;
    readonly spend: readonly KnowledgeSpendRow[];
    readonly recent: readonly KnowledgeRecentRow[];
    /** 學堂已達上限時為 null。 */
    readonly nextFacility: KnowledgeNextFacility | null;
}

export interface KnowledgeLedgerViewOptions {
    /**
     * 本學年的回合區間（含頭尾）。只有 turn 落在區間內的入帳明細算本學年；沒有 turn 的明細不計入。
     * 未傳入時，全部入帳明細都算本學年。學年長度由呼叫端決定，本檔不寫死。
     */
    readonly yearTurnRange?: { readonly fromTurn: number; readonly toTurn: number };
    /** 目前學堂等級（0～FACILITY_MAX_LEVEL，未傳入視為 0）。不合法或已達上限時 nextFacility 為 null。 */
    readonly facilityLevel?: number;
}

function isInYearRange(entry: KnowledgeEntry, range: { fromTurn: number; toTurn: number } | undefined): boolean {
    if (!range) return true;
    return entry.turn !== undefined && entry.turn >= range.fromTurn && entry.turn <= range.toTurn;
}

function incomeGroupOf(entry: KnowledgeEntry): KnowledgeIncomeGroup {
    return entry.category === 'course' && entry.refId === GODDESS_PRAYER_REF_ID
        ? 'prayer'
        : entry.category as KnowledgeSource;
}

function incomeLabelKey(group: KnowledgeIncomeGroup): string {
    return group === 'prayer' ? KNOWLEDGE_VIEW_KEYS.prayer : KNOWLEDGE_LABEL_KEYS.source[group];
}

function nextFacilityOf(balance: number, facilityLevel: number): KnowledgeNextFacility | null {
    if (!Number.isInteger(facilityLevel)) return null;
    if (facilityLevel < 0 || facilityLevel >= FACILITY_MAX_LEVEL) return null;
    const level = facilityLevel + 1;
    const price = facilityUpgradePrice(level);
    const affordable = balance >= price;
    const shortBy = affordable ? 0 : price - balance;
    return {
        level,
        price,
        affordable,
        shortBy,
        needKey: KNOWLEDGE_VIEW_KEYS.nextNeed,
        statusKey: affordable ? KNOWLEDGE_VIEW_KEYS.nextEnough : KNOWLEDGE_VIEW_KEYS.nextShort,
    };
}

/**
 * 建立學識點明細畫面模型。raw 可以是任意存檔值（未存過或格式錯誤時視為空帳本）。
 */
export function buildKnowledgeLedgerView(
    raw: unknown,
    options: KnowledgeLedgerViewOptions = {},
): AcademyKnowledgeLedgerView {
    const ledger = readKnowledgeLedger(raw);
    const range = options.yearTurnRange;

    const incomeTotals = new Map<KnowledgeIncomeGroup, number>();
    for (const group of ['course', 'prayer', 'outing', 'midterm', 'summer'] as KnowledgeIncomeGroup[]) {
        incomeTotals.set(group, 0);
    }
    const spendTotals = new Map<KnowledgeSpendGroup, { amount: number; count: number }>();
    for (const use of KNOWLEDGE_USES) spendTotals.set(use, { amount: 0, count: 0 });

    let spentTotal = 0;
    for (const entry of ledger.entries) {
        if (entry.kind === 'earn') {
            if (!isInYearRange(entry, range)) continue;
            const group = incomeGroupOf(entry);
            incomeTotals.set(group, (incomeTotals.get(group) ?? 0) + entry.amount);
        } else {
            const use = entry.category as KnowledgeUse;
            const bucket = spendTotals.get(use)!;
            bucket.amount += entry.amount;
            bucket.count += 1;
            spentTotal += entry.amount;
        }
    }

    const income: KnowledgeIncomeRow[] = (['course', 'prayer', 'outing', 'midterm', 'summer'] as KnowledgeIncomeGroup[]).map((group) => ({
        group,
        labelKey: incomeLabelKey(group),
        amount: incomeTotals.get(group) ?? 0,
    }));
    const yearEarned = income.reduce((sum, row) => sum + row.amount, 0);

    const spend: KnowledgeSpendRow[] = KNOWLEDGE_USES.map((use) => ({
        group: use,
        labelKey: KNOWLEDGE_LABEL_KEYS.use[use],
        amount: spendTotals.get(use)!.amount,
        count: spendTotals.get(use)!.count,
    }));

    const recent: KnowledgeRecentRow[] = ledger.entries
        .slice(-KNOWLEDGE_RECENT_LIMIT)
        .reverse()
        .map((entry) => ({
            kind: entry.kind,
            kindKey: entry.kind === 'earn' ? KNOWLEDGE_VIEW_KEYS.kindEarn : KNOWLEDGE_VIEW_KEYS.kindSpend,
            categoryKey: entry.kind === 'earn'
                ? incomeLabelKey(incomeGroupOf(entry))
                : KNOWLEDGE_LABEL_KEYS.use[entry.category as KnowledgeUse],
            amount: entry.amount,
            balanceAfter: entry.balanceAfter,
            ...(entry.turn !== undefined ? { turn: entry.turn } : {}),
            ...(entry.refId !== undefined ? { refId: entry.refId } : {}),
        }));

    return {
        titleKey: KNOWLEDGE_VIEW_KEYS.title,
        balanceKey: KNOWLEDGE_VIEW_KEYS.balance,
        incomeSectionKey: KNOWLEDGE_VIEW_KEYS.incomeSection,
        spendSectionKey: KNOWLEDGE_VIEW_KEYS.spendSection,
        recentSectionKey: KNOWLEDGE_VIEW_KEYS.recentSection,
        balance: ledger.balance,
        yearEarned,
        income,
        spentTotal,
        spend,
        recent,
        nextFacility: nextFacilityOf(ledger.balance, options.facilityLevel ?? 0),
    };
}

