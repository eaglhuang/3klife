/** 共用陣容、虎符手牌與對手組（模擬用） */
import { TroopType } from '../../assets/scripts/core/config/Constants';
import type { TallySpec } from './battle-core';

const { Cavalry: C, Infantry: I, Shield: S, Archer: A, Pikeman: P } = TroopType;
export const TROOPS: Record<string, TroopType[]> = { 全步: [I], 全騎: [C], 全弓: [A], 全盾: [S], 全槍: [P], 混編: [I, A, S, C, P] };

const card = (id: string, type: TroopType, quality: string, star: number, infusion: number): TallySpec => ({ templateId: `tiger-tally-${id}`, type, quality, star, infusion });
/** 高階混編五張（SSR 三張＋UR 兩張）；full＝滿星滿灌注，否則 1 星 0 灌注 */
export function eliteHand(full: boolean): TallySpec[] {
    const [s, i] = full ? [5, 5] : [1, 0];
    return [
        card('shen-wei-fu', C, 'SSR', s, i), card('shield-line', S, 'UR', s, i), card('zhong-yi-fu', I, 'SSR', s, i),
        card('archer-volley', A, 'UR', s, i), card('dang-yang-fu', C, 'SSR', s, i),
    ];
}
/** 虎痴符（攻擊 ×2、防禦減半）為主的最高攻擊手牌 */
export function burstHand(full: boolean): TallySpec[] {
    const [s, i] = full ? [5, 5] : [1, 0];
    return [card('hu-chi-fu', I, 'SSR', s, i), card('shen-wei-fu', C, 'SSR', s, i), card('yuan-rong', A, 'SSR', s, i)];
}
