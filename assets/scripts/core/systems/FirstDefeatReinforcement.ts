// @spec-source → 新手首敗援兵做法書（first-defeat-reinforcement.md）；使用者裁決 A：劇情結算改判，援兵不上場；PROG-2-10408
/**
 * FirstDefeatReinforcement — 新手第一年「首次將敗」的援兵劇情（純邏輯，不依賴 cc）
 *
 * 將敗定義：我方主將生命低於上限 20%（嚴格小於；剛好 20% 不算）。
 * 觸發條件（全部成立）：結果為敵方獲勝、非玩家主動撤退、非極速決戰、遊戲第一年、
 * 存檔旗標 first_defeat_reinforcement_used 未寫入、非教學戰、非預覽、非年終守城（守方是玩家）。
 *
 * 援兵只做演出與結算改判（不上場、不改五路對撞）。失敗原因提示依本場實況挑 1～3 條，
 * 優先序：兵種相剋 → 地形 → 陣型 → 補給；沒有對應條目就少顯示，不硬補。
 *
 * 旗標由劇情框架（story.trigger 的 flag 效果）寫入，不由戰場或 UI 直寫存檔。
 */
import {
    AMI_TUTOR_CONFIG,
    counterPressure,
    emptyLaneCount,
    type AmiDefeatInput,
} from './AmiDefeatTutor';

/** 劇情框架旗標鍵（storyMeta.flags） */
export const FIRST_DEFEAT_FLAG_KEY = 'first_defeat_reinforcement_used';
/** 劇本 id（shared story-config.json） */
export const FIRST_DEFEAT_STORY_ID = 'STORY_FIRST_DEFEAT_REINFORCEMENT';
/** 演出 cue 名（劇本節點引用，宿主註冊的 handler 依此播放） */
export const FIRST_DEFEAT_CUE = 'first-defeat-reinforcement';
/** 將敗門檻：主將現有生命 / 上限 嚴格小於此比例即為將敗 */
export const GENERAL_DOWN_HP_RATIO = 0.2;
/** 只限遊戲第一年（GameClock.currentYear 從 1 起算） */
export const FIRST_DEFEAT_YEAR = 1;
/** 失敗原因提示上限 */
export const FAILURE_HINT_MAX = 3;
/** 演出總長（秒），約 12 秒 */
export const FIRST_DEFEAT_PRESENT_SEC = 12;

/** 失敗原因提示種類（依優先序排列） */
export const FAILURE_HINT_ORDER = ['counter', 'terrain', 'formation', 'supply'] as const;
export type FailureHintId = typeof FAILURE_HINT_ORDER[number];

/** 沒有任何實際原因時顯示的通用白話文案鍵（PROG-2-10408 補完；四語系都要有） */
export const FAILURE_HINT_FALLBACK_KEY = 'ui.reinforce.hint.fallback';

/** 失敗原因提示的 i18n 鍵（四語系都要有） */
export const FAILURE_HINT_KEY: Readonly<Record<FailureHintId, string>> = Object.freeze({
    counter: 'ui.reinforce.hint.counter',
    terrain: 'ui.reinforce.hint.terrain',
    formation: 'ui.reinforce.hint.formation',
    supply: 'ui.reinforce.hint.supply',
});

/** 是否將敗：生命上限必須為正數，比例嚴格小於 20% */
export function isGeneralDown(currentHp: number, maxHp: number): boolean {
    if (!(maxHp > 0) || !Number.isFinite(currentHp)) return false;
    return currentHp / maxHp < GENERAL_DOWN_HP_RATIO;
}

export interface FirstDefeatTriggerContext {
    /** 戰果：只有 enemy-win 會觸發 */
    readonly result: string;
    /** 玩家主動撤退不算將敗 */
    readonly retreated?: boolean;
    /** 極速決戰（cause auto）不走劇情 */
    readonly cause?: string;
    /** 遊戲年份（GameClock.currentYear） */
    readonly year: number;
    /** 存檔旗標是否已寫入 */
    readonly flagUsed: boolean;
    readonly isTutorial: boolean;
    readonly isPreview: boolean;
    /** 年終守城且守方是玩家 */
    readonly isDefense: boolean;
    readonly playerGeneralHp: number;
    readonly playerGeneralMaxHp: number;
}

/** 判定是否觸發首敗援兵；純函式，所有條件由呼叫端提供事實 */
export function shouldTriggerFirstDefeatReinforcement(ctx: FirstDefeatTriggerContext): boolean {
    if (ctx.result !== 'enemy-win') return false;
    if (ctx.retreated === true) return false;
    if (ctx.cause === 'auto') return false;
    if (ctx.year !== FIRST_DEFEAT_YEAR) return false;
    if (ctx.flagUsed) return false;
    if (ctx.isTutorial || ctx.isPreview || ctx.isDefense) return false;
    return isGeneralDown(ctx.playerGeneralHp, ctx.playerGeneralMaxHp);
}

/** 戰場實況事實（地形與補給由宿主依戰場狀態提供；取不到時給 false，該條不顯示） */
export interface FailureHintExtraFacts {
    readonly terrainWeak: boolean;
    readonly supplyShort: boolean;
}

/**
 * 暫不顯示的失敗原因（PROG-2-11829，總 PM 裁決選項 B）：地形、糧草的事實來源未齊全。
 * 兩條的 i18n 與判斷都保留；等糧草資料齊全後把這裡清空即可恢復。
 */
export const FAILURE_HINT_DISABLED: ReadonlySet<FailureHintId> = new Set<FailureHintId>(['terrain', 'supply']);

/** 由戰報既有資料組出四種失敗原因是否成立（被 FAILURE_HINT_DISABLED 列入的一律不成立） */
export function failureHintFlagsOf(input: AmiDefeatInput, extra: FailureHintExtraFacts): Record<FailureHintId, boolean> {
    const t = AMI_TUTOR_CONFIG.thresholds;
    const pressure = input.playerDeploys.length >= t.counterMinDeploys ? counterPressure(input) : null;
    return {
        counter: pressure !== null && pressure.share >= t.counterNetShare,
        terrain: extra.terrainWeak && !FAILURE_HINT_DISABLED.has('terrain'),
        formation: emptyLaneCount(input) >= t.formationEmptyLanes,
        supply: extra.supplyShort && !FAILURE_HINT_DISABLED.has('supply'),
    };
}

/** 依優先序挑出最多 FAILURE_HINT_MAX 條提示；沒有成立的就回空陣列 */
export function pickFailureHints(flags: Readonly<Record<FailureHintId, boolean>>): FailureHintId[] {
    const out: FailureHintId[] = [];
    for (const id of FAILURE_HINT_ORDER) {
        if (out.length >= FAILURE_HINT_MAX) break;
        if (flags[id]) out.push(id);
    }
    return out;
}

/** 把挑出的失敗原因轉成要顯示的 i18n 鍵：有 1～3 條就照原行為；一條都沒有才給通用文案 */
export function failureHintKeysOf(ids: readonly FailureHintId[]): string[] {
    if (ids.length === 0) return [FAILURE_HINT_FALLBACK_KEY];
    return ids.slice(0, FAILURE_HINT_MAX).map((id) => FAILURE_HINT_KEY[id]);
}

export interface ReinforcementCandidate {
    readonly id: string;
    readonly name: string;
    /** 與我方同陣營 */
    readonly sameFaction: boolean;
    /** 大廳待命中（未出征） */
    readonly inStandby: boolean;
}

/** 援兵取大廳待命的同陣營武將；呼叫端需先依名冊順序排好。沒有就回 null（演出改用通用援軍文案） */
export function pickReinforcement(candidates: readonly ReinforcementCandidate[]): ReinforcementCandidate | null {
    for (const c of candidates) {
        if (c.sameFaction && c.inStandby) return c;
    }
    return null;
}

/** 由名冊與出征卡組組出援兵候選：名冊順序保留，不在卡組中的即為大廳待命（與我方同陣營） */
export function reinforcementCandidatesOf(
    roster: readonly { readonly id: string; readonly name: string }[],
    deck: readonly string[],
): ReinforcementCandidate[] {
    const deployed = new Set(deck);
    return roster.map((g) => ({ id: g.id, name: g.name, sameFaction: true, inStandby: !deployed.has(g.id) }));
}
