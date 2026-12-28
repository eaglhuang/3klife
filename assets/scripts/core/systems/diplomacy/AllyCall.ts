/**
 * AllyCall — 盟友邀你出兵、對方又和你有邦交時的三選一（純邏輯，預覽版示範）。
 * 不開戰、不寫存檔；邦交增減只記在記憶體。
 */
import { clampRelation } from '../RivalAiDiplomacy';

export type AllyCallChoice = 'march' | 'refuse' | 'mediate';
export const ALLY_CALL_CHOICES: readonly AllyCallChoice[] = ['march', 'refuse', 'mediate'];

export interface AllyCallData {
    pacts: readonly { ally: string; enemy: string }[];
    choices: Record<AllyCallChoice, { ally: number; enemy: number }>;
}
export interface AllyCallNation { id: string; relation: number; fallen?: boolean }
export interface AllyCall {
    allyId: string;
    enemyId: string;
    allyRelation: number;
    enemyRelation: number;
    /** 目前邦交不符合條件，只是拿固定表第一組來示範 */
    sample: boolean;
}

export function allyCallEnabled(isPreview: boolean, search: string | null | undefined): boolean {
    return isPreview === true && /(?:^|[?&])allyDilemma=1(?:&|$)/.test(search ?? '');
}

/** 挑一組：盟約表裡雙方都還在、而且你和兩邊都友好（邦交大於 0）；沒有就退回示範 */
export function pickAllyCall(nations: readonly AllyCallNation[], data: AllyCallData): AllyCall | null {
    const alive = new Map(nations.filter((n) => !n.fallen).map((n) => [n.id, n.relation] as const));
    const usable = data.pacts.filter((p) => alive.has(p.ally) && alive.has(p.enemy));
    const real = usable.find((p) => (alive.get(p.ally) as number) > 0 && (alive.get(p.enemy) as number) > 0);
    const hit = real ?? usable[0];
    if (!hit) return null;
    return { allyId: hit.ally, enemyId: hit.enemy, allyRelation: alive.get(hit.ally) as number, enemyRelation: alive.get(hit.enemy) as number, sample: !real };
}

export function allyCallOutcome(call: AllyCall, choice: AllyCallChoice, data: AllyCallData): { ally: number; enemy: number } {
    const d = data.choices[choice];
    return { ally: clampRelation(call.allyRelation + d.ally), enemy: clampRelation(call.enemyRelation + d.enemy) };
}
