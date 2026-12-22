/**
 * OutingBoxEffects — 出巡盲盒其餘獎項的入帳效果（reward.claim 的宿主種類 handler）。
 *
 * 糧草、黃金走既有效果（grain handler、currency）；這裡接名聲、城市兵源、官職經驗、武將生平功業（EP）。
 * 每個 handler 回報「實際入帳量」（滿額截斷，0 也算成功），畫面顯示的就是這個數。
 * 武將卡、傳承卡、血統資源目前沒有存檔欄位可放，不在這裡（見 BOX_CLAIMABLE_TYPES）。
 */
import type { RewardEffectHandler } from '../api/localserver/RewardCommands';
import type { RewardEffectDef } from '../../shared/reward/RewardConfig';

/** 宿主介面（GameSession 的對應方法）；測試也用它 */
export interface OutingBoxHost {
    creditFame(amount: number): number;
    creditCityTroops(amount: number): number;
    creditOfficerExp(amount: number): number;
    creditGeneralEp(generalId: string, ep: number): number;
}

/** 名冊只有生平功業（EP），沿用任務結算的折法：每 40 點經驗折 1 點 EP */
export const GENERAL_EXP_PER_EP = 40;

function boxAmount(effect: RewardEffectDef): number {
    const n = typeof effect.amount === 'number' ? Math.trunc(effect.amount) : 0;
    if (n <= 0) throw new Error('盲盒獎勵缺少數量');
    return n;
}

export function registerOutingBoxEffects(register: (kind: string, handler: RewardEffectHandler) => void, host: OutingBoxHost): void {
    register('boxFame', (effect) => {
        const applied = host.creditFame(boxAmount(effect));
        return { applied: { ...effect, amount: applied }, trace: [`FAME+${applied}`], undo: async () => { host.creditFame(-applied); } };
    });
    register('boxTroops', (effect) => {
        const applied = host.creditCityTroops(boxAmount(effect));
        return { applied: { ...effect, amount: applied }, trace: [`TROOPS+${applied}`], undo: async () => { host.creditCityTroops(-applied); } };
    });
    register('boxOfficerExp', (effect) => {
        const applied = host.creditOfficerExp(boxAmount(effect));
        return { applied: { ...effect, amount: applied }, trace: [`OFFICER_EXP+${applied}`] };
    });
    register('boxGeneralExp', (effect, env) => {
        const generalId = env.source?.ref ?? '';
        if (!generalId) throw new Error('武將經驗缺少武將 id');
        const applied = host.creditGeneralEp(generalId, Math.floor(boxAmount(effect) / GENERAL_EXP_PER_EP));
        return { applied: { ...effect, amount: applied }, trace: [`GENERAL_EP+${applied}`] };
    });
}
