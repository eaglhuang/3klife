// 諸侯個性（純邏輯，不依賴 cc）：讀 lord-personality.json 的七軸，換算成台詞語氣與互動效果的強弱。
// 係數全在 lord-interaction-tuning.json；這裡只做計算。
import personalityData from '../../../resources/data/world-stage/lord-personality.json';
import tuningData from '../../../resources/data/world-stage/lord-interaction-tuning.json';
import type { InteractionEffect, LordInteractionEvent, LordProfile, LordTraits } from './LordInteractionController';

export type AxisMap = Readonly<Record<string, number>>;

export interface EffectRule {
    readonly kind: string;
    /** 有填時只套用到該 stat（例如 relation、gold）；沒填則所有 stat。 */
    readonly stat?: string;
    readonly axis: string;
    readonly factor: number;
    readonly when: 'positive' | 'negative' | 'any';
}

export interface EffectTuning {
    readonly minMultiplier: number;
    readonly maxMultiplier: number;
    readonly effectRules: readonly EffectRule[];
}

interface PersonalityEntry {
    readonly rulerName?: string;
    readonly personality?: Record<string, number>;
}

interface PersonalityFile {
    readonly nations?: Record<string, PersonalityEntry>;
    readonly extraLords?: Record<string, PersonalityEntry>;
}

const NEUTRAL_AXIS = 50;
const DEFAULT_FILE = personalityData as PersonalityFile;
export const DEFAULT_EFFECT_TUNING = tuningData as EffectTuning;

/** 諸侯的七軸（NATION id 或 extraLords 的 id）；查不到回 null（之後一律當中性 50）。 */
export function axesOfLord(lordId: string, file: PersonalityFile = DEFAULT_FILE): AxisMap | null {
    const entry = file.nations?.[lordId] ?? file.extraLords?.[lordId];
    return entry?.personality ? { ...entry.personality } : null;
}

/** 諸侯的稱呼（rulerName）；查不到回 null。 */
export function rulerNameOf(lordId: string, file: PersonalityFile = DEFAULT_FILE): string | null {
    const entry = file.nations?.[lordId] ?? file.extraLords?.[lordId];
    return entry?.rulerName ?? null;
}

/** 語氣用的三軸（攻擊、詭計、重信）；缺軸用中性值。 */
export function traitsOfAxes(axes: AxisMap | null): LordTraits {
    const get = (key: string): number => axes?.[key] ?? NEUTRAL_AXIS;
    return { aggression: get('aggression'), cunning: get('cunning'), honor: get('honor') };
}

/**
 * 諸侯 Q 頭資源路徑（resources 下、不含副檔名；PR #3587）。key 為 NATION id，檔名為武將 id（底線）：
 * gongsunzan（NATION id 無底線）→ gong_sun_zan_qhead。沒有列的諸侯沒有 Q 頭，面板走姓氏備援。
 */
export const LORD_PORTRAIT_PATHS: Readonly<Record<string, string>> = {
    liubiao: 'sprites/generals/qhead/liu_biao_qhead',
    gongsunzan: 'sprites/generals/qhead/gong_sun_zan_qhead',
    taoqian: 'sprites/generals/qhead/tao_qian_qhead',
    kongrong: 'sprites/generals/qhead/kong_rong_qhead',
    sunjian: 'sprites/generals/qhead/sun_jian_qhead',
    dongzhuo: 'sprites/generals/qhead/dong_zhuo_qhead',
};

/** 諸侯 Q 頭路徑；沒有就回 undefined（備援用姓氏色塊）。 */
export function portraitPathOfLord(nationId: string): string | undefined {
    return LORD_PORTRAIT_PATHS[nationId];
}

/** 面板用的諸侯資料：名字、色塊（頭像載不到時的備援）、Q 頭路徑（有的話）、個性三軸。 */
export function lordProfileOf(nationId: string, displayName: string, factionColor = '#8a6d3b'): LordProfile {
    const portraitPath = portraitPathOfLord(nationId);
    return {
        factionId: nationId,
        surname: displayName.charAt(0),
        displayName,
        factionColor,
        ...(portraitPath ? { portraitPath } : {}),
        traits: traitsOfAxes(axesOfLord(nationId)),
    };
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/** 某個效果（種類、stat、正負向）在諸侯個性下的倍率；沒有適用規則時為 1。 */
export function effectMultiplier(
    kind: string,
    effect: Pick<InteractionEffect, 'stat' | 'delta'>,
    axes: AxisMap | null,
    tuning: EffectTuning = DEFAULT_EFFECT_TUNING,
): number {
    const when = effect.delta > 0 ? 'positive' : 'negative';
    let multiplier = 1;
    for (const rule of tuning.effectRules) {
        if (rule.kind !== '*' && rule.kind !== kind) continue;
        if (rule.stat !== undefined && rule.stat !== effect.stat) continue;
        if (rule.when !== 'any' && rule.when !== when) continue;
        const value = axes?.[rule.axis] ?? NEUTRAL_AXIS;
        multiplier *= 1 + (rule.factor * (value - NEUTRAL_AXIS)) / NEUTRAL_AXIS;
    }
    return clamp(multiplier, tuning.minMultiplier, tuning.maxMultiplier);
}

/** 依個性放大或縮小一個效果；非零效果不會被縮成 0（至少保留 ±1）。 */
export function scaleEffect(
    kind: string,
    effect: InteractionEffect,
    axes: AxisMap | null,
    tuning: EffectTuning = DEFAULT_EFFECT_TUNING,
): InteractionEffect {
    if (effect.delta === 0) return effect;
    const scaled = Math.round(effect.delta * effectMultiplier(kind, effect, axes, tuning));
    const magnitude = Math.max(1, Math.abs(scaled));
    return { ...effect, delta: Math.sign(effect.delta) * magnitude };
}

/** 整件事件的效果（事件本身與每個選項）依發動諸侯的個性換算。 */
export function scaleLordEvent(
    event: LordInteractionEvent,
    axes: AxisMap | null,
    tuning: EffectTuning = DEFAULT_EFFECT_TUNING,
): LordInteractionEvent {
    const scale = (effect: InteractionEffect): InteractionEffect => scaleEffect(event.kind, effect, axes, tuning);
    return {
        ...event,
        effects: event.effects?.map(scale),
        playerChoices: event.playerChoices?.map((choice) => ({ ...choice, effects: choice.effects.map(scale) })),
    };
}
