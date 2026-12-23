/**
 * AcademyFinalAllocApply.ts — 期末加點套到武將（PROG-2-12508）
 *
 * 結業寫回後，把期末加點與奧義套到武將身上；只用既有欄位，不改存檔格式：
 * - 五維：平面欄位 str/lea/int/pol/cha ＋ 詳情來源（syncGrownStatsToDetailSources）
 * - 期末點：從武將的學識點帳本扣（academyKnowledgeLedger，refId=academy-final-alloc）
 * - 奧義：固有技能升級不在這裡改技能持有，回傳 innateUpgradeSkillId 交給呼叫端走 skill.upgrade；
 *         專屬奧義的送法（送第幾招、升級）由注入的 ExclusiveUltimateGrantFn 決定（戰場組規則）
 * - 重入保護：同一次結業只送一次專屬奧義，標記寫在學識點帳本（ACADEMY_OUGI_GRANT_REF，0 點明細），跨重開遊戲也有效
 */
import type { GeneralConfig, GeneralUltimateSlotConfig } from '../../models/GeneralUnit';
import { syncGrownStatsToDetailSources } from './AcademyGraduation';
import type { AcademyGrade } from './AcademyGraduation';
import { createKnowledgeLedger, earnKnowledge, readSnapshotKnowledgeLedger, spendKnowledge, type AcademyKnowledgeLedger, type KnowledgeEntry } from './AcademyKnowledgeLedger';
import {
    FINAL_ALLOC_STAT_KEYS,
    applyFinalAlloc,
    createFinalAllocState,
    ougiGrantAllowed,
    resolveAcademyOugi,
    usedPointsOf,
    type AcademyFinalAllocState,
    type AcademyOugiResult,
} from './AcademyFinalAllocation';
import type { AcademyStateSnapshot, AcademyStats } from './AcademyTypes';

export const FINAL_ALLOC_LEDGER_REF = 'academy-final-alloc';
/** 專屬奧義已送過的標記（學識點帳本的 0 點明細，refId＝本字串＋結業季別）；同一次結業有它就不再送，重入與跨重開都擋得住 */
export const ACADEMY_OUGI_GRANT_REF = 'academy-final-alloc-ougi';

/** 奧義全開、而且升哪一招都沒有實際作用時，改送的學識點（總PM 12/22 裁定） */
export const ACADEMY_OUGI_POINTS = 30;

/** 專屬奧義的送法結果：kind none 且 ultimateId 有值是已滿級；ultimateId 為 null 是沒有專屬奧義；points 是改送學識點 */
export type ExclusiveUltimateGrantKind = 'unlock' | 'level' | 'points' | 'none';

export interface ExclusiveUltimateGrantOutcome {
    readonly slots: GeneralUltimateSlotConfig[];
    readonly kind: ExclusiveUltimateGrantKind;
    readonly ultimateId: string | null;
    readonly level: number;
}

/** 戰場組的規則函式（grantNextExclusiveUltimate）以此型別注入；不改輸入 slots */
export type ExclusiveUltimateGrantFn = (
    slots: readonly GeneralUltimateSlotConfig[],
    rebirthCount: number | undefined,
) => ExclusiveUltimateGrantOutcome;

/** 正式接線前的預設：什麼都不送（不解鎖、不升級） */
export const noExclusiveUltimateGrant: ExclusiveUltimateGrantFn = (slots) => ({
    slots: slots.map((s) => ({ ...s })),
    kind: 'none',
    ultimateId: null,
    level: 0,
});

export interface AcademyExclusiveGrantResult {
    readonly kind: ExclusiveUltimateGrantKind;
    readonly ultimateId: string | null;
    readonly level: number;
    /** 同一次結業已送過（重入或跨重開），這次不再送 */
    readonly alreadyGranted: boolean;
}

const NOTHING_GRANTED: AcademyExclusiveGrantResult = { kind: 'none', ultimateId: null, level: 0, alreadyGranted: false };

/** 這一次結業的標記：帶結業季別，日後再結業一次不會被上一次的標記擋住 */
export function ougiGrantRefOf(general: Readonly<GeneralConfig>): string {
    const season = (general as { graduatedSeason?: unknown }).graduatedSeason;
    return typeof season === 'number' ? `${ACADEMY_OUGI_GRANT_REF}:${season}` : ACADEMY_OUGI_GRANT_REF;
}

/** 這一次結業是否已送過專屬奧義 */
export function hasOugiGrantMarker(general: Readonly<GeneralConfig>): boolean {
    const ref = ougiGrantRefOf(general);
    return (general.academyKnowledgeLedger?.entries ?? []).some((e) => e.refId === ref);
}

/**
 * 預演：算出這次會送哪一招／升到幾級，不改武將。加點視窗與結算文字用同一個函式，兩邊一致。
 */
export function previewExclusiveGrant(
    general: Readonly<GeneralConfig>,
    grant: ExclusiveUltimateGrantFn = noExclusiveUltimateGrant,
): AcademyExclusiveGrantResult {
    if (hasOugiGrantMarker(general)) return { kind: 'none', ultimateId: null, level: 0, alreadyGranted: true };
    const out = grant((general.ultimateSlots ?? []).map((s) => ({ ...s })), general.rebirthCount);
    return { kind: out.kind, ultimateId: out.ultimateId, level: out.level, alreadyGranted: false };
}

/** 記下這一次結業已送過奧義（學識點帳本的 0 點明細）；不改輸入 */
export function withOugiGrantMarker(general: Readonly<GeneralConfig>): GeneralConfig {
    const ledger = general.academyKnowledgeLedger ?? createKnowledgeLedger();
    const marker: KnowledgeEntry = { kind: 'spend', category: 'tactic', amount: 0, balanceAfter: ledger.balance, refId: ougiGrantRefOf(general) };
    return { ...general, academyKnowledgeLedger: { ...ledger, entries: [...ledger.entries, marker] } } as GeneralConfig;
}

/**
 * 升哪一招都沒用時先把學識點入帳，玩家在同一個加點視窗就能用；不改輸入。
 * 入帳明細本身帶結業標記，之後不會再送第二次。明細來源沿用既有的 midterm，不新增存檔值。
 */
export function withOugiPoints(general: Readonly<GeneralConfig>, grade: AcademyGrade, grant: ExclusiveUltimateGrantFn): GeneralConfig {
    if (!ougiGrantAllowed(grade) || previewExclusiveGrant(general, grant).kind !== 'points') return general as GeneralConfig;
    const res = earnKnowledge(general.academyKnowledgeLedger ?? createKnowledgeLedger(), 'midterm', ACADEMY_OUGI_POINTS, { refId: ougiGrantRefOf(general) });
    return res.ok ? ({ ...general, academyKnowledgeLedger: res.ledger } as GeneralConfig) : (general as GeneralConfig);
}

/** 真的送專屬奧義（改 next）：有標記就不送；送了就寫標記到學識點帳本 */
function applyExclusiveGrant(next: GeneralConfig, grant: ExclusiveUltimateGrantFn): AcademyExclusiveGrantResult {
    if (hasOugiGrantMarker(next)) return { kind: 'none', ultimateId: null, level: 0, alreadyGranted: true };
    const out = grant((next.ultimateSlots ?? []).map((s) => ({ ...s })), next.rebirthCount);
    // points 由 withOugiPoints 在加點視窗開啟前入帳，這裡不重複給
    if (out.kind === 'none' || out.kind === 'points') return { kind: out.kind, ultimateId: out.ultimateId, level: out.level, alreadyGranted: false };
    next.ultimateSlots = out.slots.map((s) => ({ ...s }));
    next.academyKnowledgeLedger = withOugiGrantMarker(next).academyKnowledgeLedger;
    return { kind: out.kind, ultimateId: out.ultimateId, level: out.level, alreadyGranted: false };
}

/** 武將目前五維（平面欄位） */
export function generalStatsOf(general: Readonly<GeneralConfig>): AcademyStats {
    const rec = general as unknown as Record<string, unknown>;
    const out = {} as AcademyStats;
    for (const k of FINAL_ALLOC_STAT_KEYS) {
        const v = rec[k];
        out[k] = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    }
    return out;
}

/** 固有技能與專屬奧義 id */
export function ougiSkillIdsOf(general: Readonly<GeneralConfig>): { innateSkillId: string | null; exclusiveSkillId: string | null } {
    const exclusive = (general.ultimateSlots ?? []).find((s) => s.isExclusive && !!s.ultimateId);
    return { innateSkillId: general.skillId || null, exclusiveSkillId: exclusive?.ultimateId ?? null };
}

/** 期末點＝武將學識點帳本餘額（舊技能點已在遷移時併入學識點） */
export function finalAllocStateFor(general: Readonly<GeneralConfig>): AcademyFinalAllocState {
    return createFinalAllocState({ skillPoints: 0, knowledgePoints: general.academyKnowledgeLedger?.balance ?? 0 });
}

export function resolveOugiFor(general: Readonly<GeneralConfig>, grade: AcademyGrade): AcademyOugiResult {
    return resolveAcademyOugi({ grade, ...ougiSkillIdsOf(general) });
}

export interface AcademyFinalAllocApplyResult {
    readonly general: GeneralConfig;
    readonly ougi: AcademyOugiResult;
    /** 專屬奧義這次有沒有真的寫上（重入為 false） */
    readonly ougiApplied: boolean;
    /** 專屬奧義的送法結果（沒走專屬分支為 null）；結算文字用 */
    readonly exclusiveGrant: AcademyExclusiveGrantResult | null;
    /** 要交給 skill.upgrade 升級的固有技能；沒有為 null */
    readonly innateUpgradeSkillId: string | null;
    readonly spent: number;
}

export function applyFinalAllocToGeneral(
    general: Readonly<GeneralConfig>,
    state: AcademyFinalAllocState,
    grade: AcademyGrade,
    grant: ExclusiveUltimateGrantFn = noExclusiveUltimateGrant,
): AcademyFinalAllocApplyResult {
    const next = JSON.parse(JSON.stringify(general)) as GeneralConfig;
    const spent = usedPointsOf(state);
    let ledger: AcademyKnowledgeLedger = next.academyKnowledgeLedger ?? createKnowledgeLedger();
    let applied = state;
    if (spent > 0) {
        const res = spendKnowledge(ledger, 'tactic', spent, { refId: FINAL_ALLOC_LEDGER_REF });
        if (!res.ok) {
            // 帳本不夠（被別處花掉）就整筆不加
            applied = { totalPoints: 0, alloc: { str: 0, lea: 0, int: 0, pol: 0, cha: 0 } };
        } else {
            ledger = res.ledger;
            next.academyKnowledgeLedger = ledger;
        }
    }
    const stats = applyFinalAlloc(generalStatsOf(next), applied);
    const rec = next as unknown as Record<string, number>;
    for (const k of FINAL_ALLOC_STAT_KEYS) rec[k] = stats[k];
    syncGrownStatsToDetailSources(next, stats);

    const ougi = resolveOugiFor(next, grade);
    let ougiApplied = false;
    let innateUpgradeSkillId: string | null = null;
    let exclusiveGrant: AcademyExclusiveGrantResult | null = null;
    if (ougi.unlocked && ougi.skillId) {
        if (ougi.kind === 'innate_upgrade') {
            innateUpgradeSkillId = ougi.skillId;
        } else {
            exclusiveGrant = applyExclusiveGrant(next, grant);
            ougiApplied = exclusiveGrant.kind === 'unlock' || exclusiveGrant.kind === 'level';
        }
    }
    return { general: next, ougi, ougiApplied, exclusiveGrant, innateUpgradeSkillId, spent: usedPointsOf(applied) };
}

/**
 * 固有技能升不了（經驗門檻等）時的備案（PM 12/19 裁決）：改給專屬奧義（送法同上，經同一個注入函式）。
 * 沒有專屬奧義、或已送過，回 applied=false，呼叫端記警告並在結算窗顯示原因。
 */
export function applyOugiFallback(
    general: Readonly<GeneralConfig>,
    grant: ExclusiveUltimateGrantFn = noExclusiveUltimateGrant,
): { general: GeneralConfig; applied: boolean; skillId: string | null; exclusiveGrant: AcademyExclusiveGrantResult } {
    const { exclusiveSkillId } = ougiSkillIdsOf(general);
    if (!exclusiveSkillId) return { general: general as GeneralConfig, applied: false, skillId: null, exclusiveGrant: NOTHING_GRANTED };
    const next = JSON.parse(JSON.stringify(general)) as GeneralConfig;
    const r = applyExclusiveGrant(next, grant);
    const applied = r.kind === 'unlock' || r.kind === 'level';
    return { general: applied ? next : (general as GeneralConfig), applied, skillId: r.ultimateId, exclusiveGrant: r };
}

/**
 * 結算／加點畫面的奧義文字（i18n 鍵＋參數）：獲得新奧義、奧義升到 N 級、已滿級、沒有專屬奧義。
 * 已送過回 null（不另外顯示）。nameOf 由呼叫端查奧義名稱。
 */
export function ougiGrantTextOf(
    r: AcademyExclusiveGrantResult,
    nameOf: (id: string) => string,
): { key: string; params: Record<string, string | number> } | null {
    if (r.alreadyGranted) return null;
    if (r.kind === 'unlock' && r.ultimateId) return { key: 'ui.academy.finalalloc.ougi.new', params: { name: nameOf(r.ultimateId) } };
    if (r.kind === 'level' && r.ultimateId) return { key: 'ui.academy.finalalloc.ougi.level_up', params: { name: nameOf(r.ultimateId), level: r.level } };
    if (r.kind === 'points') return { key: 'ui.academy.finalalloc.ougi.points', params: { points: ACADEMY_OUGI_POINTS } };
    if (r.ultimateId) return { key: 'ui.academy.finalalloc.ougi.max_level', params: { name: nameOf(r.ultimateId) } };
    return { key: 'ui.academy.finalalloc.ougi.no_exclusive', params: {} };
}

/** 語系檔還沒收錄時的繁中後備字（與 i18n-requests 相同） */
export const ACADEMY_OUGI_TEXT_FALLBACK: Readonly<Record<string, string>> = {
    'ui.academy.finalalloc.ougi.new': '獲得新奧義：{name}',
    'ui.academy.finalalloc.ougi.level_up': '奧義 {name} 升到 {level} 級',
    'ui.academy.finalalloc.ougi.max_level': '奧義 {name} 已滿級',
    'ui.academy.finalalloc.ougi.no_exclusive': '這位學生沒有可送的專屬奧義',
    'ui.academy.finalalloc.ougi.points': '奧義已練到頂，獲得學識點 {points}',
};

/** 奧義送出結果的完整一句話；已送過回空字串 */
export function ougiGrantLine(r: AcademyExclusiveGrantResult, nameOf: (id: string) => string, lookup: (key: string) => string): string {
    const t = ougiGrantTextOf(r, nameOf);
    if (!t) return '';
    const got = lookup(t.key);
    const template = got && got !== t.key ? got : ACADEMY_OUGI_TEXT_FALLBACK[t.key];
    return template.replace(/\{(\w+)\}/g, (m, k: string) => String(t.params[k] ?? m));
}

/** 上面 ougiGrantTextOf 會用到的全部 i18n 鍵（新字串走 i18n-requests/PROG-2-12508-ougi.json） */
export const ACADEMY_OUGI_TEXT_I18N_KEYS: readonly string[] = [
    'ui.academy.finalalloc.ougi.new',
    'ui.academy.finalalloc.ougi.level_up',
    'ui.academy.finalalloc.ougi.max_level',
    'ui.academy.finalalloc.ougi.no_exclusive',
    'ui.academy.finalalloc.ougi.points',
];

/**
 * 期末加點用的武將：結業寫回後武將身上還沒有學識點帳本（帳本要等結業商店買完才寫入），
 * 這裡先把結算後快照的帳本帶進來，期末點才看得到剩餘學識點（PROG-2-12520）。
 * 武將已有帳本就不動（買過戰法的剩餘點數以名冊為準）；回傳新物件，不改原武將。
 */
export function withKnowledgeLedgerFromSnapshot(general: Readonly<GeneralConfig>, snapshot: Readonly<AcademyStateSnapshot> | null | undefined): GeneralConfig {
    if (general.academyKnowledgeLedger || !snapshot) return general as GeneralConfig;
    return { ...general, academyKnowledgeLedger: readSnapshotKnowledgeLedger(snapshot) } as GeneralConfig;
}

/** 要不要開期末加點視窗：有點數（任何評級）或解鎖奧義就開；C 級有點數也要開 */
export function shouldOpenFinalAlloc(state: AcademyFinalAllocState, ougi: AcademyOugiResult): boolean {
    return state.totalPoints > 0 || ougi.unlocked;
}

/**
 * 加點視窗奧義列的技能名：先查學府技能表，再查戰場技能名語系鍵（battle.skill_name.<id>，固有技能在這裡），
 * 都查不到才退回 id（語系查不到時回傳原鍵，視為沒有）。
 */
export function finalAllocSkillName(id: string, nameOf: (id: string) => string | undefined, lookup: (key: string) => string): string {
    const own = nameOf(id);
    if (own) return own;
    const key = `battle.skill_name.${id}`;
    const text = lookup(key);
    return text && text !== key ? text : id;
}
