// @spec-source → 戰果頁新版型（PROG-2-12455）；資料對照見筆記夾「戰果頁資料對照-1217.md」
/**
 * BattleResultWire — 戰果頁新版的獨立開關與資料轉接（純 TS，不依賴 cc）。
 * 把 ResultPopupComposite 現在吃的資料（showResult 五個參數、setNextStep、setVictoryView、setHighlights、
 * setReplayAllowed）轉成 BattleResultInput。結算與入帳都不在這裡；缺的資料不編，沒有就不畫那一塊：
 * - 沒有星級條件 → 不畫「三顆星怎麼拿」與星星下面那句；沒有首功人物 id → 不畫首功卡；沒有主將台詞 → 不放說話卡。
 * - details（戰報全文）不放主頁，也不放戰報頁；戰報頁只放 setHighlights 給的重點列。
 * - 「再打一場」沿用現行行為：只有 setReplayAllowed(true) 才顯示。
 * 開關預設關；要接線的呼叫範例見筆記夾「戰果頁接線範例-1217.md」。
 */
import { rewardDestOf, type BattleResultInput, type ResultExpInput, type ResultOutcome, type ResultRewardInput, type ResultStatInput } from './BattleResultModel';
import { battleResultText, type BattleResultT } from './BattleResultText';
import type { UxLookup } from './UxText';

/** 新版戰果頁開關；預設關，戰場組接線時才打開 */
/** 第 12 版起開啟；composite 只在直屏改用新頁，橫屏仍走舊畫面（第12版修錯 4） */
export const BATTLE_RESULT_SWITCH = { enabled: true };

/** VictoryResultPresentation 裡轉接要用的欄位（結構相容，不 import 有 cc 的檔） */
export interface WireVictoryView {
    starsFilled: readonly boolean[];
    starGoals?: readonly { text: string; ok: boolean }[];
    starHint?: string | null;
    heroGeneralId: string | null;
    heroName: string | null;
    exp: readonly { generalId: string; name: string; levelText: string; gainText: string; barRatio: number; mvpText: string | null; levelUpText: string | null }[];
    loot: readonly { itemId: string; name: string; qtyText: string }[];
}

export interface WireShowResult { result: string; generalId?: string; retreated?: boolean; cause?: string }

export interface WireSources {
    show: WireShowResult;
    /** 結算窗上方那句勝負說明（showResult 組好的 desc；撤退、結束原因、援兵救場都已套用）；沒有傳就用預設句 */
    verdict?: string;
    /** 翻譯查詢（結構化主因與中性句用）；沒傳就用繁中預設 */
    lookup?: UxLookup;
    /** setNextStep 的已翻譯文字；null＝不顯示 */
    nextStep: string | null;
    /** setVictoryView；null＝沒有勝利資料 */
    victory: WireVictoryView | null;
    /** setHighlights 的戰功列；null 或空＝沒有 */
    highlights: readonly { key: string; value: string }[] | null;
    /** setReplayAllowed（年終守城不可重打） */
    replayAllowed: boolean;
    details?: readonly string[];
}

/** result 字串轉勝負；撤退判戰敗 */
export function wireOutcome(result: string, retreated = false): ResultOutcome {
    const win = result === 'player-win' || result === 'victory';
    const lose = result === 'enemy-win' || result === 'defeat';
    if (win) return 'win';
    if (lose || (retreated && !win && result !== 'draw' && result !== 'stalemate')) return 'lose';
    return 'draw';
}

export function wireExp(view: WireVictoryView): ResultExpInput[] {
    return view.exp.map((e) => ({
        id: e.generalId, name: e.name, level: 0, gain: 0, levelUp: !!e.levelUpText, mvp: !!e.mvpText, bar: e.barRatio,
        levelText: e.levelText, gainText: e.levelUpText ?? e.gainText, badgeText: e.mvpText ?? '',
    }));
}

/** 戰利品每格標明放到哪裡；身上的金、銀兩、府庫、糧倉寫成 +N，物品保留 ×N */
export function wireLoot(loot: WireVictoryView['loot']): ResultRewardInput[] {
    return loot.map((l) => {
        const dest = rewardDestOf(l.itemId);
        const qty = l.qtyText.replace(/^[×x]/i, '');
        return { id: l.itemId, label: l.name, value: dest === 'bag' ? l.qtyText : `+${qty}`, dest };
    });
}

/** setHighlights 的戰功列轉成戰報頁重點；沒有人物 id，所以不組首功卡 */
export function wireStats(rows: WireSources['highlights']): ResultStatInput[] {
    return (rows ?? []).filter((r) => r.value.trim().length > 0).map((r) => ({ key: r.key, value: r.value }));
}

/**
 * 一句主因（只講最主要的一個）：由戰況結束原因挑。資料不足回 null，呼叫端改用中性句。
 * 順序：時限到 > 主動撤退 > 主將倒下 > 城寨被破；打贏同理（敵將被擊破、攻城、奪營、守滿回合、極速決戰）。
 */
export function mainReasonOf(outcome: ResultOutcome, show: WireShowResult, t: BattleResultT): string | null {
    const cause = show.cause;
    if (outcome === 'win') {
        if (cause === 'general') return t('ui.bresult.reason.win.general');
        if (cause === 'fortress') return t('ui.bresult.reason.win.fortress');
        if (cause === 'camp') return t('ui.bresult.reason.win.camp');
        if (cause === 'time-up') return t('ui.bresult.reason.win.time_up');
        if (cause === 'auto') return t('ui.bresult.reason.win.auto');
        return null;
    }
    if (outcome !== 'lose') return null;
    if (cause === 'time-up') return t('ui.bresult.reason.lose.time_up');
    if (show.retreated === true) return t('ui.bresult.reason.lose.retreat');
    if (cause === 'general') return t('ui.bresult.reason.lose.general');
    if (cause === 'fortress') return t('ui.bresult.reason.lose.fortress');
    return null;
}

/** 查不到翻譯就用繁中 */
function tr(lookup: WireSources['lookup'], key: string, fallback: string): string {
    const found = lookup?.(key);
    return found && found !== key ? found : fallback;
}

export function battleResultInputOf(src: WireSources): BattleResultInput {
    const outcome = wireOutcome(src.show.result, src.show.retreated === true);
    const v = outcome === 'win' ? src.victory : null;
    const t = battleResultText(src.lookup);
    const verdict = (src.verdict ?? '').split('\n')[0].trim();
    // 結算窗已給的說明（援兵救場等）優先；沒有才用戰況結束原因的主因句；都沒有就空，由畫面換中性句
    const line = verdict || mainReasonOf(outcome, src.show, t) || '';
    return {
        outcome,
        stars: v ? v.starsFilled.filter(Boolean).length : 0,
        starHint: v?.starHint ?? '',
        heroId: v?.heroGeneralId ?? src.show.generalId ?? null,
        talk: null,
        exp: v ? wireExp(v) : [],
        rewards: v ? wireLoot(v.loot) : [],
        // 沒打贏：勝負說明放「這場輸在哪裡」，下一步建議放「怎麼贏」；沒有就不畫。「還是有收穫」沒有資料，不畫
        howToWin: outcome !== 'win' && src.nextStep ? [src.nextStep] : [],
        whereLost: outcome === 'win' ? [] : [line || t(outcome === 'lose' ? 'ui.bresult.fallback.lose' : 'ui.bresult.fallback.draw')],
        keep: [],
        report: { goals: v?.starGoals ?? [], highlight: null, stats: wireStats(src.highlights), why: line },
        replayAllowed: src.replayAllowed,
        details: src.details ?? [],
        detailsText: {
            button: tr(src.lookup, 'ui.bresult.btn.details', '明細'),
            title: tr(src.lookup, 'ui.bresult.details.title', '這場的明細'),
        },
    };
}
