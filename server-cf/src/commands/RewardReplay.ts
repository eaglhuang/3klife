/**
 * 抽獎重演器（PROG-2-12525）：伺服器用同一份配表包、同一顆種子、伺服器自己累計的抽前保底，
 * 重算 reward.roll 的可重演產出（rewardRollOutput），再把伺服器算出的保底寫回環境。
 * 重演不了（沒有種子、配表版本查不到、獎池不存在、參數不對）丟例外 → 記不一致（serverHash＝invalid），保底不動。
 *
 * Unity 對照：伺服器拿同一張號碼牌（seed）、同一份機率表（configVer）、自己記的保底數，再抽一次比對。
 */
import type { CommandRecord } from '../../../assets/scripts/shared/api/ServerProtocol';
import { DeterministicRngSession } from '../../../assets/scripts/shared/foundation/DeterministicRng';
import { findPool } from '../../../assets/scripts/shared/reward/RewardConfig';
import { rewardRollOutput, rewardRollSeedHex, rollPool } from '../../../assets/scripts/shared/reward/RewardRules';
import type { Replayer, ReplayContext } from './ReplayRunner';

export const REWARD_ROLL_REPLAYER: Replayer = {
    // rollPool 一次十抽以內，實測遠低於 0.2 毫秒；保守估
    cpuMs: 0.2,
    replay(record: CommandRecord, seed: string | number | undefined, ctx: ReplayContext): unknown {
        if (typeof seed !== 'number' || !Number.isInteger(seed)) throw new Error('reward.roll 沒有可用的種子');
        const bundle = ctx.config(record.configVer);
        if (!bundle) throw new Error(`配表版本 ${record.configVer} 查不到`);
        const args = record.args as { poolId?: unknown; count?: unknown } | null;
        const poolId = typeof args?.poolId === 'string' ? args.poolId : '';
        const pool = findPool(bundle.reward, poolId);
        if (!pool) throw new Error(`獎池 ${poolId} 不在配表`);
        const count = args?.count === undefined ? 1 : args.count;
        if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > pool.maxCount) throw new Error('count 不合法');
        const rolled = rollPool(pool, count, DeterministicRngSession.restore({ seedHex: rewardRollSeedHex(seed), stepIndex: 0 }), ctx.pity);
        Object.assign(ctx.pity, rolled.pity);
        return rewardRollOutput(pool, count, rolled);
    },
};
