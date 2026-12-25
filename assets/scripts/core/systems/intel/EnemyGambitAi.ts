// @spec-source → 戰場規格初稿 1226 第五節 ⑥「敵方用計與選計」；底子 doc_spec_0039
/**
 * EnemyGambitAi — 電腦控制的一方怎麼用場景戰法（純邏輯，還沒接進戰鬥）。
 *
 * 決定三件事：要不要出手、用哪一計、被識破以外的應對（破解或將計就計）。
 * 能不能用、成不成功仍走 IntelWar／SchemePicker 的同一套規則，AI 沒有任何特權。
 *
 * AI 只看天氣、地形、兵種、雙方主將智力、自己的情報，以及「以前交手看過」的對手軍師。
 * 它不讀對手當下的軍師資料（不偷看）；自己的軍師也不算，否則從「出不出手」就能猜出有沒有軍師。
 */
import tuningJson from '../../../../resources/data/intel-enemy-ai-tuning.json';
import { loadIntelWarTuning, type IntelWarTuning, type SchemeId } from './IntelWarConfig';
import { resolveIntelWar, type CounterResponse, type IntelWarCommand, type IntelWarInput, type IntelWarOutcome, type SchemeUsage } from './IntelWar';
import { counterRate, requireStat, schemeSuccessRate, schemeThreshold, type WorldIntellect } from './IntelWarRates';
import { createIntelWarRoll } from './IntelWarRng';
import { assertField, assertUsage, listSchemes, otherSide, pickScheme, type BattlefieldView, type SideId } from './SchemePicker';
import type { StrategistWarning } from './StrategistWarning';

export interface EnemyStyle {
    readonly minValue: number;
    readonly nearBestRatio: number;
    readonly holdRate: number;
    readonly turnMinRate: number;
}

export interface EnemyAiTuning {
    readonly version: number;
    readonly defaultStyle: string;
    readonly styles: Readonly<Record<string, EnemyStyle>>;
}

/** 以前交手看到的對手軍師；strategistInt 為 null＝看過而且確定沒有軍師 */
export interface ObservedOpponent {
    readonly strategistInt: number | null;
}

/** AI 看得到的全部資料 */
export interface EnemyAiView {
    readonly seed: number;
    readonly side: SideId;
    readonly world: WorldIntellect;
    readonly field: BattlefieldView;
    readonly ownCommanderInt: number;
    readonly opponentCommanderInt: number;
    readonly ownIntel: number;
    readonly usage: SchemeUsage;
    /** 沒交手看過就不給 */
    readonly observedOpponent?: ObservedOpponent;
}

/** 估對手用計智力：看過就照看到的；沒看過假設對方軍師是世界中位數。一律和主將取高 */
export function assumedOpponentInt(view: EnemyAiView): number {
    const commander = requireStat('智力', view.opponentCommanderInt);
    const seen = view.observedOpponent;
    const strategist = seen === undefined ? view.world.median : seen.strategistInt;
    return strategist === null ? commander : Math.max(commander, requireStat('智力', strategist));
}

export interface EnemyGambitPlan {
    readonly scheme: SchemeId | 'none';
    readonly response: CounterResponse;
}

export function validateEnemyAiTuning(raw: unknown): EnemyAiTuning {
    const fail = (what: string): never => { throw new Error(`[intel-enemy-ai-tuning] ${what}`); };
    const root = raw as EnemyAiTuning;
    if (!root || !Number.isInteger(root.version) || !root.styles || typeof root.styles !== 'object') return fail('缺 version 或 styles');
    if (!Object.prototype.hasOwnProperty.call(root.styles, root.defaultStyle)) return fail('defaultStyle 不在 styles 裡');
    for (const id of Object.keys(root.styles)) {
        const s = root.styles[id];
        for (const [key, max] of [['minValue', 10], ['nearBestRatio', 1], ['holdRate', 1], ['turnMinRate', 1]] as const) {
            const v = s?.[key];
            if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) return fail(`styles.${id}.${key} 應為 0～${max} 的數字`);
        }
    }
    return root;
}

let cached: EnemyAiTuning | null = null;

export function loadEnemyAiTuning(): EnemyAiTuning {
    if (!cached) cached = validateEnemyAiTuning(tuningJson);
    return cached;
}

function styleOf(id: string | undefined, ai: EnemyAiTuning): EnemyStyle {
    const key = id ?? ai.defaultStyle;
    if (!Object.prototype.hasOwnProperty.call(ai.styles, key)) throw new Error(`[IntelWar] 不認得的性格：${key}`);
    return ai.styles[key];
}

/**
 * 從完整戰場資料取出 AI 看得到的部分；雙方當下的軍師在這裡就丟掉了。
 * observed 必須來自以前的交手紀錄，不可從這一場的 input 抄。
 */
export function enemyAiViewOf(input: IntelWarInput, side: SideId, observed?: ObservedOpponent): EnemyAiView {
    return {
        ...(observed ? { observedOpponent: { strategistInt: observed.strategistInt } } : {}),
        seed: input.seed,
        side,
        world: input.world,
        field: input.field,
        ownCommanderInt: input[side].commanderInt,
        opponentCommanderInt: input[otherSide(side)].commanderInt,
        ownIntel: input[side].intel,
        usage: input.usage?.[side] ?? { used: 0, spent: [] },
    };
}

/** 以前交手的紀錄；沒看過要明寫 'unseen'，不能省略 */
export type OpponentRecord = ObservedOpponent | 'unseen';

function observedOf(record: OpponentRecord): ObservedOpponent | undefined {
    if (record === 'unseen') return undefined;
    if (typeof record !== 'object' || record === null) throw new Error(`[IntelWar] observed 要給紀錄或 'unseen'：${String(record)}`);
    return record;
}

/** 決定這一輪怎麼做；同樣的資料一定得到同樣的決定 */
export function planEnemyGambit(
    view: EnemyAiView, styleId?: string, tuning: IntelWarTuning = loadIntelWarTuning(), ai: EnemyAiTuning = loadEnemyAiTuning(),
): EnemyGambitPlan {
    const style = styleOf(styleId, ai);
    assertField(view.field);
    assertUsage(view.usage.used, view.usage.spent);
    requireStat('智力', view.ownCommanderInt);
    requireStat('智力', view.opponentCommanderInt);
    requireStat('情報', view.ownIntel);
    requireStat('世界智力基本值', view.world.base);
    requireStat('世界智力中位數', view.world.median);
    const opponentInt = assumedOpponentInt(view);
    const rollOf = createIntelWarRoll(view.seed);
    const label = `${view.side}.${view.usage.used}.ai`;
    const response: CounterResponse = counterRate(view.ownCommanderInt, opponentInt, tuning) >= style.turnMinRate ? 'turn' : 'break';

    // 每一計的價值＝效果倍率×估計成功率
    const valued = listSchemes(view.side, view.field, view.ownIntel, view.usage.used, view.usage.spent, tuning).map((c) => {
        const threshold = schemeThreshold(opponentInt, view.world, tuning, tuning.schemes[c.scheme].thresholdOffset);
        return { scheme: c.scheme, strength: c.strength * schemeSuccessRate(view.ownCommanderInt, threshold, tuning) };
    }).filter((c) => c.strength >= style.minValue);
    if (valued.length === 0 || rollOf(`${label}.hold`) < style.holdRate) return { scheme: 'none', response };

    const scheme = pickScheme(valued, rollOf(`${label}.pick`), { ...tuning, pick: { nearBestRatio: style.nearBestRatio, minScore: 0 } });
    return { scheme: scheme ?? 'none', response };
}

/** 電腦控制 side、另一方用 opponent 指令，跑完一輪情報戰 */
export function resolveAgainstEnemyAi(
    input: IntelWarInput, side: SideId, opponent: IntelWarCommand, observed: OpponentRecord, styleId?: string,
    tuning: IntelWarTuning = loadIntelWarTuning(), ai: EnemyAiTuning = loadEnemyAiTuning(),
): { readonly commands: Readonly<Record<SideId, IntelWarCommand>>; readonly outcome: IntelWarOutcome } {
    const plan = planEnemyGambit(enemyAiViewOf(input, side, observedOf(observed)), styleId, tuning, ai);
    const commands = { [side]: plan, [otherSide(side)]: opponent } as Record<SideId, IntelWarCommand>;
    return { commands, outcome: resolveIntelWar(input, commands, tuning) };
}

/**
 * 對上這個 AI 時的開場提醒：講的就是 AI 這一輪真的要用的計。
 * （StrategistWarning 是照 'auto' 挑計猜的，和 AI 的決定可能不同，對上 AI 要用這個。）
 */
export function enemyAiWarning(
    input: IntelWarInput, side: SideId, observed: OpponentRecord, styleId?: string,
    tuning: IntelWarTuning = loadIntelWarTuning(), ai: EnemyAiTuning = loadEnemyAiTuning(),
): StrategistWarning {
    const viewer = otherSide(side);
    const intel = requireStat('情報', input[viewer].intel);
    const plan = planEnemyGambit(enemyAiViewOf(input, side, observedOf(observed)), styleId, tuning, ai);
    if (intel < tuning.warning.vagueIntel) return { code: 'intelwar.warn.unclear' };
    if (plan.scheme === 'none') return { code: 'intelwar.warn.noSign' };
    if (intel < tuning.warning.exactIntel) return { code: 'intelwar.warn.maybeScheme' };
    return { code: 'intelwar.warn.likelyScheme', scheme: plan.scheme };
}
