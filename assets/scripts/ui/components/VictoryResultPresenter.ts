// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §2 版面、§4 獎勵四區、§7 i18n、實作卡 PROG-2-11486
/**
 * VictoryResultPresenter — 勝利結算畫面的「資料 → 顯示文字」純函式（不依賴 cc，可單元測試）。
 *
 * 輸入：computeVictoryRewards 的結果（PROG-2-11473）、名稱查詢、翻譯函式、可選的城池／勢力／將階資訊。
 * 輸出：VictoryResultPresentation，給 VictoryResultComposite 直接寫進版面節點；畫面不再做數值運算。
 *
 * 規則（規格）：
 * - 經驗列最多 4 位，依本場經驗由高到低取前 4，其餘折成「另有 N 位」。
 * - 戰利品最多 maxVisibleSlots 格，超過的合併到「全部」格（lootOverflow 由純函式算出）。
 * - 聲望列沒有可顯示內容時整列隱藏（回傳 null）。
 */
import type { BattleVictoryResultConfig, VictoryExpResult, VictoryRewards } from '../../core/systems/BattleVictoryRewards';
import { CAREER_EP_MAX } from '../../core/systems/CareerEp';
import { captionWidth } from './BattleButtonTheme';

/** 翻譯函式（與 services().i18n.t 同形）；缺鍵時呼叫端自行處理 */
export type VictoryTranslate = (key: string, params?: Record<string, string | number>) => string;

/** 名稱查詢：武將名、道具名（糧草、黃金也走道具名） */
export interface VictoryNameResolver {
    general(generalId: string): string;
    item(itemId: string): string;
}

/** 畫面端才知道的附加資訊（純函式不推算）；沒有就不傳 */
export interface VictoryPresentationContext {
    /** 將階晉升後的稱號（已翻譯）；有才顯示「將階晉升」 */
    rankUpTitle?: string;
    /** 奪下城池的名稱（已翻譯）；有才顯示「○○ 歸入我方」 */
    cityName?: string;
    /** 被擊敗勢力名稱（已翻譯）與實力變化量 */
    faction?: { name: string; delta: number };
    /** 武將 id → 生平功業 EP（名冊唯一會存檔的成長值）；有傳時經驗列改顯示功業，不顯示沒有存檔的戰鬥等級 */
    careerEp?: Readonly<Record<string, { before: number; after: number }>>;
    /** 被倉庫上限截掉的貨幣 id，數量後面加「（已滿）」 */
    capped?: ReadonlySet<string>;
}

export const VICTORY_EXP_VISIBLE_MAX = 4;

/** 道具／資源顯示名的 i18n 鍵（糧草、黃金用 food／gold，其餘用道具 id） */
export function itemNameKey(itemId: string): string {
    return `item.name.${itemId}`;
}

/**
 * 道具顯示名：先查 i18n（四語），缺鍵才退回道具資料表的原名（zh-TW），再不行顯示 id。
 * 翻譯函式缺鍵時回傳鍵本身或空字串，兩者都視為缺鍵。
 */
export function resolveItemDisplayName(itemId: string, t: VictoryTranslate, fallbackName?: string | null): string {
    const key = itemNameKey(itemId);
    const text = t(key);
    if (text && text !== key) return text;
    return fallbackName || itemId;
}

export interface VictoryExpCellView {
    generalId: string;
    name: string;
    levelText: string;
    gainText: string;
    /** 經驗條填充比例 0..1（已達最高等級為 1） */
    barRatio: number;
    mvpText: string | null;
    levelUpText: string | null;
    nearText: string | null;
}

export interface VictoryLootCellView {
    itemId: string;
    name: string;
    /** 圖示位：目前沒有道具圖檔，先用名稱首字；日後有圖示再由畫面端換圖 */
    iconText: string;
    qtyText: string;
    rarity: string;
    glow: string;
}

export interface VictoryResultPresentation {
    /** 3 星顯示「大勝」，其餘「勝利」 */
    title: string;
    /** 三顆星是否亮起（索引 0～2 對應第 1～3 星） */
    starsFilled: readonly [boolean, boolean, boolean];
    starsA11y: string;
    /** 三顆星各自的條件與這場有沒有做到 */
    starGoals: { text: string; ok: boolean }[];
    /** 沒滿三星時的一句話：還差哪些條件；滿星為 null */
    starHint: string | null;
    heroGeneralId: string | null;
    heroName: string | null;
    exp: VictoryExpCellView[];
    expMoreText: string | null;
    loot: VictoryLootCellView[];
    /** 「全部」格文字（超過可見格數時才顯示） */
    lootAllText: string | null;
    lootEmptyText: string | null;
    prestige: {
        fameText: string | null;
        rankUpText: string | null;
        cityText: string | null;
        factionText: string | null;
        worldText: string | null;
    };
}

function expBarRatio(exp: VictoryExpResult): number {
    if (exp.expToNext === null || exp.expToNext <= 0) return 1;
    return Math.min(1, Math.max(0, exp.expAfter / exp.expToNext));
}

/** 經驗列：依本場經驗由高到低，最多 4 位；原順序為同分的先後次序 */
function buildExpCells(
    rewards: VictoryRewards,
    names: VictoryNameResolver,
    t: VictoryTranslate,
    careerEp: VictoryPresentationContext['careerEp'],
): { cells: VictoryExpCellView[]; more: number } {
    const ranked = rewards.exp
        .map((exp, index) => ({ exp, index }))
        .sort((a, b) => (b.exp.gained - a.exp.gained) || (a.index - b.index))
        .map((entry) => entry.exp);
    const shown = ranked.slice(0, VICTORY_EXP_VISIBLE_MAX);
    const cells = shown.map((exp): VictoryExpCellView => careerEp?.[exp.generalId] ? {
        generalId: exp.generalId,
        name: names.general(exp.generalId),
        levelText: t('ui.result.victory.exp.career', { n: careerEp[exp.generalId].after }),
        gainText: t('ui.result.victory.exp.career_gain', { n: careerEp[exp.generalId].after - careerEp[exp.generalId].before }),
        barRatio: Math.min(1, Math.max(0, careerEp[exp.generalId].after / CAREER_EP_MAX)),
        mvpText: exp.mvp ? t('ui.result.victory.exp.mvp') : null,
        levelUpText: null,
        nearText: null,
    } : {
        generalId: exp.generalId,
        name: names.general(exp.generalId),
        levelText: t('ui.result.victory.exp.level', { n: exp.levelAfter }),
        gainText: t('ui.result.victory.exp.gain', { exp: exp.gained }),
        barRatio: expBarRatio(exp),
        mvpText: exp.mvp ? t('ui.result.victory.exp.mvp') : null,
        levelUpText: exp.levelUp
            ? t('ui.result.victory.exp.levelup', { from: exp.levelBefore, to: exp.levelAfter })
            : null,
        nearText: exp.nearLevelUp && exp.expNeeded !== null
            ? t('ui.result.victory.exp.near', { need: exp.expNeeded })
            : null,
    });
    return { cells, more: Math.max(0, ranked.length - shown.length) };
}

function buildPrestige(
    rewards: VictoryRewards,
    t: VictoryTranslate,
    context: VictoryPresentationContext,
): VictoryResultPresentation['prestige'] {
    const { fame, worldInfluence } = rewards.prestige;
    return {
        fameText: fame > 0 ? t('ui.result.victory.prestige.fame', { n: fame }) : null,
        rankUpText: context.rankUpTitle
            ? t('ui.result.victory.prestige.rankup', { title: context.rankUpTitle })
            : null,
        cityText: context.cityName
            ? t('ui.result.victory.prestige.city', { city: context.cityName })
            : null,
        factionText: context.faction
            ? t('ui.result.victory.prestige.faction', {
                faction: context.faction.name,
                delta: context.faction.delta >= 0 ? `+${context.faction.delta}` : `${context.faction.delta}`,
            })
            : null,
        worldText: worldInfluence > 0 ? t('ui.result.victory.prestige.world', { n: worldInfluence }) : null,
    };
}

/**
 * 組出勝利結算畫面要顯示的全部文字與狀態。
 * @param rewards    computeVictoryRewards 的結果
 * @param config     battle-victory-result.json（取戰利品可見格數）
 * @param names      武將名、道具名查詢
 * @param t          翻譯函式
 * @param heroGeneralId 主將（左欄立繪）；沒有就傳 null
 * @param context    可選的將階、城池、勢力資訊
 */
export function buildVictoryResultPresentation(
    rewards: VictoryRewards,
    config: BattleVictoryResultConfig,
    names: VictoryNameResolver,
    t: VictoryTranslate,
    heroGeneralId: string | null = null,
    context: VictoryPresentationContext = {},
): VictoryResultPresentation {
    const stars = rewards.stars;
    const { cells: exp, more: expMore } = buildExpCells(rewards, names, t, context.careerEp);
    const visibleLoot = rewards.loot.slice(0, config.loot.maxVisibleSlots);
    const overflow = rewards.lootOverflow;
    const starGoals = rewards.starChecks.map((c) => {
        const cond = config.stars.conditions.find((x) => x.star === c.star);
        return { text: t(`ui.result.victory.star.cond.${cond?.id ?? c.id}`), ok: c.met };
    });
    const missing = starGoals.filter((g) => !g.ok).map((g) => g.text).join('、');

    return {
        title: stars >= 3 ? t('ui.result.victory.title') : t('ui.result.victory.title.win'),
        starsFilled: [stars >= 1, stars >= 2, stars >= 3],
        starsA11y: t('ui.result.victory.a11y.stars', { n: stars }),
        starGoals,
        starHint: stars >= 3 || !missing ? null : `${t('ui.bresult.report.goals')}：${missing}`,
        heroGeneralId,
        heroName: heroGeneralId ? names.general(heroGeneralId) : null,
        exp,
        expMoreText: expMore > 0 ? t('ui.result.victory.exp.more', { n: expMore }) : null,
        loot: visibleLoot.map((drop) => {
            const name = names.item(drop.id);
            return {
                itemId: drop.id,
                name,
                iconText: Array.from(name)[0] ?? '',
                qtyText: `×${drop.qty}${context.capped?.has(drop.id) ? t('ui.result.victory.loot.capped') : ''}`,
                rarity: drop.rarity,
                glow: drop.glow,
            };
        }),
        lootAllText: overflow > 0 ? t('ui.result.victory.loot.all') : null,
        lootEmptyText: rewards.loot.length === 0 ? t('ui.result.victory.loot.empty') : null,
        prestige: buildPrestige(rewards, t, context),
    };
}

/** 結算窗要用哪一套版面：勝利且已備好勝利資料 → 獎勵置中版；其餘（敗北、平手、撤退、無資料）走舊版 */
export type ResultLayoutRoute = 'victory' | 'classic';

export function resolveResultLayout(resultType: 'victory' | 'defeat' | 'stalemate', hasVictoryView: boolean): ResultLayoutRoute {
    return resultType === 'victory' && hasVictoryView ? 'victory' : 'classic';
}

/** 戰報重點一列（同結算窗的 ResultDetailRow：欄名可為空字串，表示整行是敘述句） */
export interface VictoryReportRow {
    key: string;
    value: string;
}

/**
 * 勝利結算「戰報（首功、勝因）」的文字（Issue #4849，PROG-2-12601）：每列一行「欄名：內容」；
 * 沒有任何內容回 null，畫面據此藏起折疊鈕，不會出現按了沒反應。
 */
export function victoryReportText(rows: readonly VictoryReportRow[] | null | undefined): string | null {
    const lines = (rows ?? [])
        .filter((row) => row.value.trim() !== '')
        .map((row) => (row.key ? `${row.key}：${row.value}` : row.value));
    return lines.length > 0 ? lines.join('\n') : null;
}

/** 結算鈕文字排版結果：lines 最多兩行；font 若小於原字級表示已縮字；fits=false 表示縮到下限仍超寬 */
export interface ResultButtonTextFit { lines: string[]; font: number; fits: boolean }

const BUTTON_GLYPH_PREFIX = '▸';
/** 行首不可出現的收尾標點（右括號、頓號、逗號…） */
const NO_LINE_START_BUTTON = '）)、，,。.」』!?！？';
/** 行尾不可出現的開頭括號 */
const NO_LINE_END_BUTTON = '（(「『';

function isLatinChar(ch: string): boolean {
    return /[A-Za-z0-9'’-]/.test(ch);
}

/** 兩行切法：可切的位置是字與字之間，但不切進拉丁字中間，「▸」不單獨成行、不與下一個詞分開 */
function bestTwoLineSplit(text: string, boxWidth: number, font: number): { lines: string[]; widest: number } | null {
    const chars = Array.from(text);
    let best: { lines: string[]; widest: number } | null = null;
    for (let i = 1; i < chars.length; i++) {
        if (isLatinChar(chars[i - 1]) && isLatinChar(chars[i])) continue;
        const left = chars.slice(0, i).join('').trimEnd();
        const right = chars.slice(i).join('').trimStart();
        if (!left || !right) continue;
        if (left === BUTTON_GLYPH_PREFIX || left.endsWith(BUTTON_GLYPH_PREFIX)) continue;
        if (NO_LINE_START_BUTTON.includes(right[0]) || NO_LINE_END_BUTTON.includes(left.slice(-1))) continue;
        const widest = Math.max(captionWidth(left, font), captionWidth(right, font));
        if (!best || widest < best.widest) best = { lines: [left, right], widest };
    }
    return best;
}

/**
 * 結算鈕文字（戰報、再來一場、返回首頁…）：一行放得下就一行；放不下平均分兩行（切在兩行最寬最小的位置）。
 * 兩行仍超寬才縮字級，縮到 minFont 為止；仍放不下就 fits=false，由呼叫端照實回報。
 */
export function fitResultButtonText(text: string, boxWidth: number, font: number, minFont: number): ResultButtonTextFit {
    if (captionWidth(text, font) <= boxWidth) return { lines: [text], font, fits: true };
    for (let f = font; f >= Math.max(1, Math.min(font, minFont)); f -= 1) {
        const split = bestTwoLineSplit(text, boxWidth, f);
        if (split && split.widest <= boxWidth) return { lines: split.lines, font: f, fits: true };
    }
    const floor = Math.max(1, Math.min(font, minFont));
    const split = bestTwoLineSplit(text, boxWidth, floor);
    return { lines: split ? split.lines : [text], font: floor, fits: false };
}

/**
 * 戰報浮層位置：浮在折疊列上方、不進結算卡的版面流（卡片各列已佔滿，塞進流裡會把按鈕擠出去）。
 * 高度 = 行數 × 行高 + 上下留白，至少一行、不超過上限；centerY 讓底邊貼齊折疊列上緣（座標同折疊列的父節點）。
 */
export function planVictoryReportPanel(input: {
    lines: number;
    lineHeight: number;
    padding: number;
    foldTopY: number;
    maxHeight: number;
}): { height: number; centerY: number } {
    const lines = Math.max(1, Math.floor(input.lines));
    const height = Math.min(input.maxHeight, lines * input.lineHeight + input.padding * 2);
    return { height, centerY: input.foldTopY + height / 2 };
}
