/**
 * OutingRetreat — 出巡撤退的數值換算（純邏輯，不 import 'cc'）
 *
 * 規則：段末撤退，保留已得數值獎勵的 70%，四捨五入取整；不給盲盒；只在記憶體，不加存檔欄位。
 */
import type { StatDelta } from './OutingWriteback';

export const RETREAT_KEEP = 0.7;

/** 撤退保留量：×0.7 四捨五入 */
export function retreatScale(n: number): number {
    return Math.round(n * RETREAT_KEEP);
}

/**
 * 主動撤退（玩家自己按確定撤退）不扣民心：民心變動只留正的部分，零勝場也不扣。
 * 被迫返回（打輸回來、強制關遊戲的自動撤退）不走這裡，照原本寫回。
 */
export function voluntaryRetreatDelta(delta: StatDelta): StatDelta {
    const out: StatDelta = { ...delta };
    if (out.morale !== undefined) out.morale = Math.max(0, out.morale);
    return out;
}

/** 撤退的路上事件民心：向下取整（不足 1 就不給） */
export function retreatEventMorale(n: number): number {
    return Math.floor(n * RETREAT_KEEP);
}

/** 撤退後的寫回量：每個欄位各自 ×0.7 取整 */
export function retreatDelta(delta: StatDelta): StatDelta {
    const out: StatDelta = {};
    for (const k of Object.keys(delta) as Array<keyof StatDelta>) {
        const v = delta[k];
        if (v !== undefined) out[k] = retreatScale(v);
    }
    return out;
}
