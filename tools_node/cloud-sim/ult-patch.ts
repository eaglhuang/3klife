/** 總PM 2026-12-26 的 6 招改法：只在模擬記憶體覆寫，跑完還原；不改遊戲檔 */
import { OUGI_LITERAL_EFFECTS, OUGI_LITERAL_PARAMS } from '../../assets/scripts/battle/runtime/OugiLiteralEffects';
import { ENEMY_MASS_DEBUFF_PARAMS } from '../../assets/scripts/battle/shared/EnemyMassDebuff';
import { Faction } from '../../assets/scripts/core/config/Constants';

export const patchHits: Record<string, number> = {};
const hit = (k: string): void => { patchHits[k] = (patchHits[k] ?? 0) + 1; };

function set(obj: any, key: string, value: unknown): () => void {
    const old = obj[key]; obj[key] = value;
    return () => { obj[key] = old; };
}
/** 下一回合結束時同一招再打一次 */
function again(id: string): () => void {
    const orig = (OUGI_LITERAL_EFFECTS as any)[id];
    return set(OUGI_LITERAL_EFFECTS, id, (i: any) => {
        const r = orig(i);
        if (r.applied) {
            const caster = i.context.getCasterGeneral(i.faction);
            const next = { ...i, context: { ...i.context, getCasterGeneral: () => caster } };
            i.state.ougi.followUps.push({ turnsLeft: 1, delay: i.faction === Faction.Enemy ? 1 : 0, run: () => { if (orig(next).applied) hit(id); } });
        }
        return r;
    });
}
export const PATCHES: Record<string, () => () => void> = {
    'ult-zhang-fei-1': () => { const p = ENEMY_MASS_DEBUFF_PARAMS as any; return set(p, 'ult-zhang-fei-1', { ...p['ult-zhang-fei-1'], durationTurns: 5, damageTakenMultiplier: 1.6 }); },
    'ult-guan-yu-1': () => set(OUGI_LITERAL_PARAMS.hitCap, 'ult-guan-yu-1', 0.75),
    'ult-lu-bu-4': () => again('ult-lu-bu-4'),
    'ult-guo-jia-4': () => again('ult-guo-jia-4'),
    'ult-zhao-yun-4': () => { const a = set(OUGI_LITERAL_PARAMS, 'guardRatio', 0.65); const b = set(OUGI_LITERAL_PARAMS, 'guardReturnFoes', 4); return () => { a(); b(); }; },
    'ult-sima-yi-4': () => { const p = ENEMY_MASS_DEBUFF_PARAMS as any; return set(p, 'ult-sima-yi-4', { ...p['ult-sima-yi-4'], durationTurns: 2, damageTakenMultiplier: 1.3 }); },
};
