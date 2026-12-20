/**
 * 伺服器抽 gems 池（PROG-2-12527；使用者 2026-12-20 選「收 gems 的轉蛋池改由伺服器抽」「拆成兩個池」）。
 * 純函式部分：驗參數、查配表包裡的獎池與價格、用伺服器種子與伺服器保底跑 rollPool。扣款與寫入由 PlayerAuthority 做。
 *
 * Unity 對照：抽卡按鈕按下去只送「我要抽哪池幾抽」，價格、機率、保底、亂數全在伺服器，結果回傳給客戶端播動畫。
 */
import { API_ERRORS, type ApiErrorDef } from '../../../assets/scripts/shared/api/ApiErrors';
import type { ServerConfigBundle } from '../../../assets/scripts/shared/api/ServerConfigBundle';
import { DeterministicRngSession } from '../../../assets/scripts/shared/foundation/DeterministicRng';
import { findPool, poolPriceOf, type RewardEffectDef } from '../../../assets/scripts/shared/reward/RewardConfig';
import { pityViewsOf } from '../../../assets/scripts/shared/reward/RewardDisclosure';
import { rollPool } from '../../../assets/scripts/shared/reward/RewardRules';
import type { RewardPityView } from '../../../assets/scripts/shared/api/ApiCommands';

const ALLOWED_ARGS = ['poolId', 'count', 'grantKey', 'source'];
const GEMS = 'gems';

export interface ServerRollPlan {
    poolId: string;
    count: number;
    grantKey: string;
    cost: number;
    items: Array<{ entryId: string; tier: string; effect: RewardEffectDef }>;
    pityAfter: Record<string, number>;
    pities: RewardPityView[];
}

export type ServerRollDecision = { ok: true; plan: ServerRollPlan } | { ok: false; err: ApiErrorDef; message: string };

export function planServerRoll(
    args: Record<string, unknown>,
    bundle: ServerConfigBundle | null,
    pity: Readonly<Record<string, number>>,
    seedHex: string,
): ServerRollDecision {
    const fail = (err: ApiErrorDef, message: string): ServerRollDecision => ({ ok: false, err, message });
    const extra = Object.keys(args).filter(k => !ALLOWED_ARGS.includes(k));
    if (extra.length > 0) return fail(API_ERRORS.FORBIDDEN_FIELD, `reward.roll 不收 ${extra.join('、')}（價格與保底由伺服器決定）`);
    const poolId = typeof args.poolId === 'string' ? args.poolId : '';
    const grantKey = typeof args.grantKey === 'string' && args.grantKey.length > 0 && args.grantKey.length <= 200 ? args.grantKey : '';
    if (!poolId || !grantKey) return fail(API_ERRORS.INVALID_SCHEMA, 'reward.roll 需要 poolId 與 grantKey');
    if (!bundle) return fail(API_ERRORS.CONFIG_VERSION_EXPIRED, '伺服器沒有這個配表版本，請更新遊戲資料');
    const pool = findPool(bundle.reward, poolId);
    if (!pool) return fail(API_ERRORS.REWARD_POOL_NOT_FOUND, `找不到獎池 ${poolId}`);
    if (!pool.currency.includes(GEMS)) return fail(API_ERRORS.COMMAND_UNKNOWN, `${poolId} 不收 gems，請在本機抽`);
    const count = args.count === undefined ? 1 : args.count;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > pool.maxCount) {
        return fail(API_ERRORS.REWARD_INVALID_COUNT, `count 必須是 1～${pool.maxCount} 的整數`);
    }
    const cost = poolPriceOf(pool, GEMS, count);
    if (cost === null) return fail(API_ERRORS.COMMAND_UNKNOWN, `${poolId} 沒有 gems 價格，暫不開放伺服器抽`);
    const rolled = rollPool(pool, count, DeterministicRngSession.restore({ seedHex, stepIndex: 0 }), pity);
    return {
        ok: true,
        plan: {
            poolId, count, grantKey, cost,
            items: rolled.items.map(i => ({ entryId: i.entryId, tier: i.tier, effect: i.effect })),
            pityAfter: rolled.pity,
            pities: pityViewsOf(pool, rolled.pity),
        },
    };
}
