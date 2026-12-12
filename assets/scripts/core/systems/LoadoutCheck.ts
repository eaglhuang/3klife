// @spec-source → 關卡設計系統.md (doc_spec_0049)；PROG-2-1429 依建檔紀錄補標出處
/**
 * LoadoutCheck — 推薦戰法三態檢核（WBS v7 LVL-04，PROG-2-0598）
 *
 * 規格（關卡設計系統 D-2／D-3）：
 * - 關卡指定「必備」與「高建議」戰法。
 * - 三態：已具備 / 缺少 / 高風險；不得只用二元鎖定。
 * - 任何一態都可挑戰，不鎖死進場。
 *
 * 本檔的三態解讀：
 * - 已具備：必備與高建議都涵蓋。
 * - 缺少：必備都涵蓋，只缺高建議。
 * - 高風險：缺任一必備。
 *
 * 關卡填的是對策標籤（例如破城、反隱）；武將戰法槽經 tactic-counter-tags.json 轉成標籤後再比對（PROG-2-1763）。
 */
import { toSpecTacticId } from './SortieDeploy';

export type LoadoutCheckState = 'ready' | 'missing' | 'high-risk';

export interface LoadoutCheckResult {
    state: LoadoutCheckState;
    /** 缺口 key（只列名稱，不給最佳答案） */
    gaps: string[];
    /** 規格要求：任何一態都可挑戰 */
    canChallenge: true;
}

export function checkRecommendedLoadout(
    loadout: readonly string[],
    required: readonly string[],
    highlyRecommended: readonly string[],
): LoadoutCheckResult {
    const owned = new Set(loadout);
    const missingRequired = required.filter((key) => !owned.has(key));
    const missingRecommended = highlyRecommended.filter((key) => !owned.has(key));

    if (missingRequired.length > 0) {
        return { state: 'high-risk', gaps: [...missingRequired, ...missingRecommended], canChallenge: true };
    }
    if (missingRecommended.length > 0) {
        return { state: 'missing', gaps: missingRecommended, canChallenge: true };
    }
    return { state: 'ready', gaps: [], canChallenge: true };
}

/** 戰法 → 對策標籤表（tactic-counter-tags.json 的 tags；鍵為規格 TAC_* id） */
export type TacticCounterTagTable = Readonly<Record<string, readonly string[]>>;

/** 戰法槽（戰法庫 id 或規格 id 皆可）→ 去重後的對策標籤 */
export function loadoutTagsOf(tacticIds: readonly string[], table: TacticCounterTagTable): string[] {
    const tags = new Set<string>();
    for (const id of tacticIds) for (const tag of table[toSpecTacticId(id)] ?? []) tags.add(tag);
    return Array.from(tags);
}

/** 戰場日誌一行：三態文案；高風險仍標示可挑戰（規格 D-3） */
/** 文字翻譯：key、繁中預設、{0}{1}… 佔位符；預設不查語系，只代入佔位符 */
export type LoadoutLabelTranslate = (key: string, zh: string, ...args: (string | number)[]) => string;

const identityLabel: LoadoutLabelTranslate = (_key, zh, ...args) => zh.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));

/** 對策標籤名稱（破城、反隱…）走 i18n battle.counter.<code>；查不到的標籤照原字顯示 */
const COUNTER_TAG_CODE: Readonly<Record<string, string>> = {
    破城: 'siege', 反隱: 'anti_stealth', 突破: 'breakthrough', 避水陣: 'anti_water', 夜戰: 'night',
    水攻: 'water', 火攻: 'fire', 遠攻: 'ranged', 守城: 'defend', 鼓舞: 'rally', 抗混亂: 'anti_chaos',
    牽制: 'pin', 直取敵首: 'snipe',
};

export function counterTagLabel(tag: string, tr: LoadoutLabelTranslate = identityLabel): string {
    const code = COUNTER_TAG_CODE[tag];
    return code ? tr(`battle.counter.${code}`, tag) : tag;
}

export function loadoutCheckLogLine(result: LoadoutCheckResult, tr: LoadoutLabelTranslate = identityLabel): string {
    const gaps = result.gaps.map((g) => counterTagLabel(g, tr)).join(tr('battle.counter.sep', '、'));
    if (result.state === 'high-risk') return tr('battle.loadout.high_risk', '推薦戰法檢核：高風險，仍可挑戰（缺少{0}）', gaps);
    if (result.state === 'missing') return tr('battle.loadout.missing', '推薦戰法檢核：缺少{0}', gaps);
    return tr('battle.loadout.ready', '推薦戰法檢核：已具備');
}
