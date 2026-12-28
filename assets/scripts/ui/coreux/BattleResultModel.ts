// @spec-source → 戰果頁新版型（PROG-2-12455），設計圖 core-ux6 橫式／直式 18～20
/**
 * BattleResultModel — 戰果頁的資料與規則（純 TS，不依賴 cc）。
 * 不改結算與入帳：輸入是結算已經算好的結果，這裡只決定「畫什麼字、獎勵標去哪」。
 * - 獎勵每一格都要標明放到哪裡（身上的金、銀兩、府庫、糧倉、背包）。
 * - 戰報第一行由勝負決定，傳進來的說明若與勝負矛盾就換成預設句。
 * Unity 對照：Presenter／ViewModel。
 */
import type { BattleResultT } from './BattleResultText';

export type ResultOutcome = 'win' | 'lose' | 'draw';
export type RewardDest = 'wallet' | 'silver' | 'treasury' | 'granary' | 'bag';

export interface ResultExpInput {
    id: string; name: string; level: number; gain: number; levelUp: boolean; mvp: boolean; bar: number;
    /** 結算已翻好的字（有就直接用，不再自己組） */
    levelText?: string; gainText?: string; badgeText?: string;
}
export interface ResultRewardInput { id: string; label: string; value: string; dest: RewardDest }
export interface ResultKeepInput { label: string; value: string }
export interface ResultStatInput { key: string; value: string }
export interface ResultGoalInput { text: string; ok: boolean }
export interface ResultHighlightInput { id: string; tag: string; line: string }

export interface BattleResultInput {
    outcome: ResultOutcome;
    stars: number;
    /** 星星下面一句：拿三星還差什麼；空字串不畫 */
    starHint?: string;
    heroId: string | null;
    /** 主將或在場武將說的一句話 */
    talk: { name: string; line: string } | null;
    exp: readonly ResultExpInput[];
    rewards: readonly ResultRewardInput[];
    /** 沒打贏：怎麼贏、這場輸在哪裡（各自幾行）、還是有收穫 */
    howToWin: readonly string[];
    whereLost: readonly string[];
    keep: readonly ResultKeepInput[];
    report: {
        goals: readonly ResultGoalInput[];
        highlight: ResultHighlightInput | null;
        stats: readonly ResultStatInput[];
        /** 「為什麼贏／輸」那句；與勝負矛盾時換預設句 */
        why: string;
    };
    replayAllowed: boolean;
    /** 結算算好的明細行（俘虜處置、獎懲、虎符、裝備、繳獲、教官券…）；沒有就不出「明細」鈕 */
    details?: readonly string[];
    /** 「明細」鈕與明細頁標題（由 BattleResultWire 翻好） */
    detailsText?: { button: string; title: string };
}

export type ResultMode = 'main' | 'report' | 'details';

export interface ResultExpView { id: string; name: string; level: string; gain: string; badge: string; bar: number }
export interface ResultRewardView { id: string; label: string; value: string; dest: string; destKind: RewardDest }

export interface BattleResultView {
    outcome: ResultOutcome;
    mode: ResultMode;
    title: string;
    stars: boolean[];
    starHint: string;
    heroId: string | null;
    talk: { name: string; line: string } | null;
    expHead: string;
    exp: ResultExpView[];
    expMore: string | null;
    rewardsHead: string;
    rewards: ResultRewardView[];
    rewardsNone: string;
    howHead: string;
    howToWin: string[];
    whereHead: string;
    whereLost: string[];
    keepHead: string;
    keep: ResultKeepInput[];
    reportSub: string;
    goalsHead: string;
    goals: { text: string; ok: boolean; mark: string }[];
    keyHead: string;
    highlight: ResultHighlightInput | null;
    stats: ResultStatInput[];
    whyLabel: string;
    why: string;
    /** 打贏主頁的首功武將卡：有首功武將才有；勝因句由戰況模板（report.why）產生 */
    firstHead: string | null;
    cause: string | null;
    /** 勝因卡：有首功走首功卡；打贏沒有首功也要有一句勝因（cardHead 是卡頭、cardLine 是那一句） */
    cardHead: string | null;
    cardLine: string | null;
    replayAllowed: boolean;
    details: string[];
    detailsText: { button: string; title: string };
}

/** 勝敗與這些字詞互相矛盾時，說明不能照用 */
const WIN_WORDS = /大勝|獲勝|打贏|贏了|取得勝利|全勝/;
const LOSE_WORDS = /潰敗|戰敗|敗北|打輸|輸了|沒打贏|撤退|不支/;

/** 說明句是否與勝負矛盾（贏卻寫潰敗、輸卻寫大勝）；平手兩邊都不能出現 */
export function lineContradicts(outcome: ResultOutcome, line: string): boolean {
    if (outcome === 'win') return LOSE_WORDS.test(line);
    if (outcome === 'lose') return WIN_WORDS.test(line);
    return WIN_WORDS.test(line) || LOSE_WORDS.test(line);
}

/** 戰報「為什麼贏／輸」那句：空的或矛盾就換預設句 */
export function safeWhyLine(outcome: ResultOutcome, line: string, t: BattleResultT): string {
    const text = line.trim();
    if (text && !lineContradicts(outcome, text)) return text;
    return t(outcome === 'win' ? 'ui.bresult.fallback.win' : outcome === 'lose' ? 'ui.bresult.fallback.lose' : 'ui.bresult.fallback.draw');
}

/** 道具 id → 獎勵放到哪裡；認不出來的一律放背包 */
export function rewardDestOf(itemId: string): RewardDest {
    const id = itemId.toLowerCase();
    if (id === 'gold') return 'wallet';
    if (id === 'silver' || id === 'silver_tael') return 'silver';
    if (id === 'treasury' || id === 'treasury_gold') return 'treasury';
    if (id === 'food' || id === 'grain') return 'granary';
    return 'bag';
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

export function battleResultView(input: BattleResultInput, mode: ResultMode, t: BattleResultT, expRows = 4): BattleResultView {
    const { outcome } = input;
    const stars = Math.max(0, Math.min(3, Math.floor(input.stars)));
    const win3 = outcome === 'win' && stars >= 3;
    const shown = input.exp.slice(0, Math.max(0, expRows));
    const rest = input.exp.length - shown.length;
    // 首功武將：有 mvp 才顯示；勝因句走戰況模板（safeWhyLine 會擋住與勝負矛盾的句子）
    const mvp = outcome === 'win' ? input.exp.find((e) => e.mvp) : undefined;
    const firstHead = mvp ? t('ui.bresult.cause.head', mvp.name) : null;
    const cause = firstHead ? t('ui.bresult.cause.line', safeWhyLine(outcome, input.report.why, t)) : null;
    const why = safeWhyLine(outcome, input.report.why, t);
    // 打贏沒有首功也要有一句勝因；沒打贏的主因走「這場輸在哪裡」，不放在勝因卡
    const cardHead = firstHead ?? (outcome === 'win' ? t('ui.bresult.reason.head') : null);
    const cardLine = cause ?? (outcome === 'win' ? why : null);
    return {
        firstHead, cause, cardHead, cardLine,
        outcome, mode,
        title: t(outcome === 'win' ? (win3 ? 'ui.bresult.title.win3' : 'ui.bresult.title.win.exclaim') : outcome === 'lose' ? 'ui.bresult.title.lose' : 'ui.bresult.title.draw'),
        stars: outcome === 'win' ? [stars >= 1, stars >= 2, stars >= 3] : [],
        starHint: outcome === 'win' ? input.starHint ?? '' : '',
        heroId: input.heroId,
        // 主將說的話若與勝負矛盾（輸了卻說打完了）就不放
        talk: input.talk && !lineContradicts(outcome, input.talk.line) ? input.talk : null,
        expHead: t('ui.bresult.exp.head'),
        exp: shown.map((e) => ({
            id: e.id, name: e.name, level: e.levelText ?? t('ui.bresult.exp.level', String(e.level)),
            gain: e.gainText ?? (e.levelUp ? t('ui.bresult.exp.up') : t('ui.bresult.exp.gain', String(e.gain))),
            badge: e.badgeText ?? (e.mvp ? t('ui.bresult.exp.mvp') : ''), bar: clamp01(e.bar),
        })),
        expMore: rest > 0 ? t('ui.bresult.exp.more', String(rest)) : null,
        rewardsHead: t('ui.bresult.rewards.head'),
        rewards: input.rewards.map((r) => ({ id: r.id, label: r.label, value: r.value, dest: t(`ui.bresult.dest.${r.dest}`), destKind: r.dest })),
        rewardsNone: t('ui.bresult.rewards.none'),
        howHead: t('ui.bresult.lose.how'), howToWin: [...input.howToWin],
        whereHead: t('ui.bresult.lose.where'), whereLost: [...input.whereLost],
        keepHead: t('ui.bresult.lose.keep'), keep: [...input.keep],
        reportSub: outcome === 'win' ? (win3 ? t('ui.bresult.report.sub.win3') : t('ui.bresult.report.sub.win', String(stars))) : t(outcome === 'lose' ? 'ui.bresult.report.sub.lose' : 'ui.bresult.report.sub.draw'),
        goalsHead: t('ui.bresult.report.goals'),
        goals: input.report.goals.map((g) => ({ text: g.text, ok: g.ok, mark: t(g.ok ? 'ui.bresult.report.ok' : 'ui.bresult.report.no') })),
        keyHead: t('ui.bresult.report.key'),
        highlight: input.report.highlight,
        stats: [...input.report.stats],
        whyLabel: t(outcome === 'win' ? 'ui.bresult.report.why.win' : outcome === 'lose' ? 'ui.bresult.report.why.lose' : 'ui.bresult.report.why.draw'),
        why: safeWhyLine(outcome, input.report.why, t),
        replayAllowed: input.replayAllowed,
        details: (input.details ?? []).map((line) => line.trim()).filter((line) => line.length > 0),
        detailsText: input.detailsText ?? { button: '明細', title: '這場的明細' },
    };
}
