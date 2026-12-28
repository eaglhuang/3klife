/**
 * LordFixRules — 諸侯來訪選項寫回的修正候選（待裁，預設關）。
 * write：有寫入口的都真的寫入；hide：維持現行寫入範圍（金錢、糧草、邦交）。兩者都不重套換季時已生效的效果，
 * 寫不進去的也不顯示飄字。
 */
import { PREVIEW } from 'cc/env';
import type { InteractionEffect, FloatLine } from './LordInteractionController';
import type { PlayerResourcePort } from './LordInteractionResources';

export type LordFixMode = 'write' | 'hide';

/** 預覽建置且網址帶 ?lordFix=write 或 ?lordFix=hide */
export function lordFixMode(preview: boolean = PREVIEW, search?: string): LordFixMode | undefined {
    if (!preview) return undefined;
    const query = search ?? (globalThis as { location?: { search?: string } }).location?.search ?? '';
    const m = /[?&]lordFix=(write|hide)(&|$)/.exec(query);
    return m ? (m[1] as LordFixMode) : undefined;
}

interface LordExtraPort {
    creditCityTroops(delta: number): unknown;
    creditFame(delta: number): unknown;
    adjustCityMorale(delta: number): unknown;
}

/** 玩家兵力、名望、民心的寫入口：只有 write 模式才接上；預設與 hide 不給，維持現行不寫入 */
export function lordExtraWrites(mode: LordFixMode | undefined, session: LordExtraPort): Pick<PlayerResourcePort, 'adjustTroops' | 'adjustFame' | 'adjustMorale'> {
    if (mode !== 'write') return {};
    return {
        adjustTroops: (delta) => { session.creditCityTroops(delta); },
        adjustFame: (delta) => { session.creditFame(delta); },
        adjustMorale: (delta) => { session.adjustCityMorale(delta); },
    };
}

const PLAYER_STATS: Readonly<Record<LordFixMode, readonly string[]>> = { write: ['gold', 'food', 'troops', 'fame', 'morale'], hide: ['gold', 'food'] };
/** 諸侯沒有民心欄位；peerRelation（諸侯彼此交情）沒有存放處 */
const NATION_STATS: Readonly<Record<LordFixMode, readonly string[]>> = { write: ['relation', 'troops', 'gold', 'food', 'fame'], hide: ['relation'] };
/** 換季時引擎（applyWorldEffects）已套到諸侯身上的種類 */
const APPLIED_AT_SEASON: readonly string[] = ['relation', 'troops', 'gold', 'food', 'fame'];

export interface LordEffectPlan {
    /** 按下選項時要寫入的 */
    apply: InteractionEffect[];
    /** 換季時已生效、只告知不再寫入的 */
    already: InteractionEffect[];
}

/** 事件本身對玩家的效果換季時沒套過（引擎略過 player），仍要在按選項時套用 */
export function planLordEffects(mode: LordFixMode, eventEffects: readonly InteractionEffect[], choiceEffects: readonly InteractionEffect[]): LordEffectPlan {
    const writable = (e: InteractionEffect): boolean => e.delta !== 0 && (e.factionId === 'player' ? PLAYER_STATS : NATION_STATS)[mode].includes(e.stat);
    return {
        apply: [...eventEffects.filter((e) => e.factionId === 'player'), ...choiceEffects].filter(writable),
        already: eventEffects.filter((e) => e.factionId !== 'player' && e.delta !== 0 && APPLIED_AT_SEASON.includes(e.stat)),
    };
}

export type LordTr = (key: string, zhTW: string, ...args: string[]) => string;

const STAT_TEXT: Readonly<Record<string, string>> = { gold: '金錢', food: '糧草', troops: '兵力', fame: '名望', morale: '民心', wood: '木材', prestige: '名望' };

export function describeLordEffects(effects: readonly InteractionEffect[], nameOf: (id: string) => string, tr: LordTr): FloatLine[] {
    return effects.map((e) => {
        const amount = `${e.delta > 0 ? '+' : '−'}${Math.abs(e.delta)}`;
        const label = e.stat === 'relation' ? tr('ui.lord.stat.relation', '與{0}關係', nameOf(e.factionId))
            : tr(`ui.lord.stat.${e.stat}`, STAT_TEXT[e.stat] ?? e.stat);
        const text = e.factionId === 'player' || e.stat === 'relation' ? `${label} ${amount}` : `${nameOf(e.factionId)}${label} ${amount}`;
        return { text, positive: e.delta > 0 };
    });
}

export function lordEffectLines(plan: LordEffectPlan, nameOf: (id: string) => string, tr: LordTr): FloatLine[] {
    return [
        ...describeLordEffects(plan.apply, nameOf, tr),
        ...describeLordEffects(plan.already, nameOf, tr).map((l) => ({ ...l, text: tr('ui.lord.already', '換季時已生效：{0}', l.text) })),
    ];
}
