/**
 * 伺服器抽 gems 池（PROG-2-12527；使用者 2026-12-20 選「收 gems 的轉蛋池改由伺服器抽」「拆成兩個池」）。
 * 純函式部分：驗參數、查配表包裡的獎池與價格、用伺服器種子與伺服器保底跑 rollPool。扣款與寫入由 PlayerAuthority 做。
 *
 * Unity 對照：抽卡按鈕按下去只送「我要抽哪池幾抽」，價格、機率、保底、亂數全在伺服器，結果回傳給客戶端播動畫。
 */
import { API_ERRORS, type ApiErrorDef } from '../../../assets/scripts/shared/api/ApiErrors';
import type { ServerConfigBundle } from '../../../assets/scripts/shared/api/ServerConfigBundle';
import { DeterministicRngSession } from '../../../assets/scripts/shared/foundation/DeterministicRng';
import { findPool, poolPriceOf, rotationFocusOf, withRotation, type RewardEffectDef, type RewardPoolDef } from '../../../assets/scripts/shared/reward/RewardConfig';
import { pityViewsOf, tallyViewsOf } from '../../../assets/scripts/shared/reward/RewardDisclosure';
import { rollPool } from '../../../assets/scripts/shared/reward/RewardRules';
import type { RewardPityView, RewardTallyView } from '../../../assets/scripts/shared/api/ApiCommands';

const ALLOWED_ARGS = ['poolId', 'count', 'grantKey', 'source', 'tenPull'];
const GEMS = 'gems';

export interface ServerRollPlan {
    poolId: string;
    count: number;
    grantKey: string;
    cost: number;
    items: Array<{ entryId: string; tier: string; effect: RewardEffectDef }>;
    pityAfter: Record<string, number>;
    pities: RewardPityView[];
    /** 本池的保底與累計計數（抽後），客戶端照它顯示並鏡像到本機（PROG-2-12541） */
    counters: Record<string, number>;
    tallies: RewardTallyView[];
}

/** 本池用到的計數 key：保底階梯、累計、已兌換 */
export function poolCounterKeys(pool: RewardPoolDef): string[] {
    return [...pool.pity.map((p) => p.counterKey), ...pool.tallies.flatMap((t) => [t.counterKey, t.spentKey])];
}

function pickCounters(pool: RewardPoolDef, all: Readonly<Record<string, number>>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const key of poolCounterKeys(pool)) out[key] = all[key] ?? 0;
    return out;
}

/** 找收 gems 的獎池；不收 gems 回 E105（B 級請本機處理） */
function gemsPool(bundle: ServerConfigBundle | null, poolId: string): { ok: true; pool: RewardPoolDef } | { ok: false; err: ApiErrorDef; message: string } {
    if (!bundle) return { ok: false, err: API_ERRORS.CONFIG_VERSION_EXPIRED, message: '伺服器沒有這個配表版本，請更新遊戲資料' };
    const pool = findPool(bundle.reward, poolId);
    if (!pool) return { ok: false, err: API_ERRORS.REWARD_POOL_NOT_FOUND, message: `找不到獎池 ${poolId}` };
    if (!pool.currency.includes(GEMS)) return { ok: false, err: API_ERRORS.COMMAND_UNKNOWN, message: `${poolId} 不收 gems，請在本機處理` };
    return { ok: true, pool };
}

export type ServerRollDecision = { ok: true; plan: ServerRollPlan } | { ok: false; err: ApiErrorDef; message: string };

export function planServerRoll(
    args: Record<string, unknown>,
    bundle: ServerConfigBundle | null,
    pity: Readonly<Record<string, number>>,
    seedHex: string,
    nowMs: number,
): ServerRollDecision {
    const fail = (err: ApiErrorDef, message: string): ServerRollDecision => ({ ok: false, err, message });
    const extra = Object.keys(args).filter(k => !ALLOWED_ARGS.includes(k));
    if (extra.length > 0) return fail(API_ERRORS.FORBIDDEN_FIELD, `reward.roll 不收 ${extra.join('、')}（價格與保底由伺服器決定）`);
    const poolId = typeof args.poolId === 'string' ? args.poolId : '';
    const grantKey = typeof args.grantKey === 'string' && args.grantKey.length > 0 && args.grantKey.length <= 200 ? args.grantKey : '';
    if (!poolId || !grantKey) return fail(API_ERRORS.INVALID_SCHEMA, 'reward.roll 需要 poolId 與 grantKey');
    const found = gemsPool(bundle, poolId);
    if (!found.ok) return fail(found.err, found.message);
    // 限定池（PROG-2-12541）：本期焦點由伺服器時間決定，客戶端不能指定；還沒到起算時刻＝未開放
    if (found.pool.rotation && rotationFocusOf(found.pool, nowMs) === null) return fail(API_ERRORS.REWARD_POOL_CLOSED, `${poolId} 目前未開放`);
    const pool = withRotation(found.pool, nowMs);
    const count = args.count === undefined ? 1 : args.count;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > pool.maxCount) {
        return fail(API_ERRORS.REWARD_INVALID_COUNT, `count 必須是 1～${pool.maxCount} 的整數`);
    }
    // 紅顏池十連用券抵掉幾抽後剩下的抽數；券還在客戶端，伺服器無法核對張數，但最低也只到十連的每抽價
    if (args.tenPull !== undefined && (args.tenPull !== true || count >= 10)) return fail(API_ERRORS.INVALID_SCHEMA, 'tenPull 只能是 true，且 count 要小於 10');
    const cost = poolPriceOf(pool, GEMS, count, args.tenPull === true);
    if (cost === null) return fail(API_ERRORS.COMMAND_UNKNOWN, `${poolId} 沒有 gems 價格，暫不開放伺服器抽`);
    const rolled = rollPool(pool, count, DeterministicRngSession.restore({ seedHex, stepIndex: 0 }), pity);
    return {
        ok: true,
        plan: {
            poolId, count, grantKey, cost,
            items: rolled.items.map(i => ({ entryId: i.entryId, tier: i.tier, effect: i.effect })),
            pityAfter: rolled.pity,
            pities: pityViewsOf(pool, rolled.pity),
            counters: pickCounters(pool, rolled.pity),
            tallies: tallyViewsOf(pool, rolled.pity),
        },
    };
}

const REDEEM_ARGS = ['poolId', 'grantKey', 'targetId', 'counterKey'];

export interface ServerRedeemPlan {
    poolId: string;
    grantKey: string;
    targetId: string;
    tally: RewardTallyView;
    counters: Record<string, number>;
}

export type ServerRedeemDecision = { ok: true; plan: ServerRedeemPlan } | { ok: false; err: ApiErrorDef; message: string };

/**
 * gems 池的天命兌換（PROG-2-12541；使用者 2026-12-20 裁定「寶石兌換改由伺服器扣款與驗證」）：
 * 資格＝floor(累計 / 門檻) − 已兌換，用伺服器自己的計數；目標必須是本池的 SSR 武將。只扣資格，武將由客戶端入冊。
 */
export function planServerRedeem(args: Record<string, unknown>, bundle: ServerConfigBundle | null, pity: Readonly<Record<string, number>>): ServerRedeemDecision {
    const fail = (err: ApiErrorDef, message: string): ServerRedeemDecision => ({ ok: false, err, message });
    const extra = Object.keys(args).filter(k => !REDEEM_ARGS.includes(k));
    if (extra.length > 0) return fail(API_ERRORS.FORBIDDEN_FIELD, `reward.pity.redeem 不收 ${extra.join('、')}`);
    const poolId = typeof args.poolId === 'string' ? args.poolId : '';
    const grantKey = typeof args.grantKey === 'string' && args.grantKey.length > 0 && args.grantKey.length <= 200 ? args.grantKey : '';
    const targetId = typeof args.targetId === 'string' ? args.targetId : '';
    if (!poolId || !grantKey || !targetId) return fail(API_ERRORS.INVALID_SCHEMA, 'reward.pity.redeem 需要 poolId、grantKey 與 targetId');
    const found = gemsPool(bundle, poolId);
    if (!found.ok) return fail(found.err, found.message);
    const pool = found.pool;
    const wanted = typeof args.counterKey === 'string' ? args.counterKey : null;
    const tally = pool.tallies.find((t) => wanted === null || t.counterKey === wanted);
    if (!tally) return fail(API_ERRORS.REWARD_POOL_NOT_FOUND, `獎池 ${poolId} 沒有累計計數`);
    const target = pool.entries.find((e) => e.tier === 'SSR' && String(e.effect.generalId ?? '') === targetId);
    if (!target) return fail(API_ERRORS.REWARD_POOL_NOT_FOUND, `${targetId} 不是 ${poolId} 的 SSR`);
    const before = tallyViewsOf(pool, pity).find((t) => t.counterKey === tally.counterKey)!;
    if (before.credits < 1) return fail(API_ERRORS.REWARD_NO_TICKET, `兌換資格不足，還差 ${before.creditEvery - (before.count % before.creditEvery)} 抽`);
    const after = { ...pity, [tally.spentKey]: before.spent + 1 };
    return {
        ok: true,
        plan: { poolId, grantKey, targetId, tally: tallyViewsOf(pool, after).find((t) => t.counterKey === tally.counterKey)!, counters: pickCounters(pool, after) },
    };
}

const IMPORT_ARGS = ['poolId', 'counters'];

export type LegacyImportDecision = { ok: true; plan: { poolId: string; write: Record<string, number> } } | { ok: false; err: ApiErrorDef; message: string };

/**
 * 舊保底搬到伺服器（PROG-2-12542；使用者 2026-12-20 裁定舊紅顏保底不歸零）：只收標 acceptsLegacyPity 的 gems 池，伺服器每池只收一次。
 * 防灌水：保底截在硬保底前一抽、累計截在兌換門檻前一抽（不會直接多出兌換資格），已兌換次數不收；伺服器已有的值不覆蓋；
 * 伺服器已在這池抽過（alreadyRolled）就什麼都不寫。
 */
export function planLegacyPityImport(
    args: Record<string, unknown>,
    bundle: ServerConfigBundle | null,
    serverPity: Readonly<Record<string, number>>,
    alreadyRolled: boolean,
): LegacyImportDecision {
    const fail = (err: ApiErrorDef, message: string): LegacyImportDecision => ({ ok: false, err, message });
    const extra = Object.keys(args).filter(k => !IMPORT_ARGS.includes(k));
    if (extra.length > 0) return fail(API_ERRORS.FORBIDDEN_FIELD, `reward.importLegacyPity 不收 ${extra.join('、')}`);
    const poolId = typeof args.poolId === 'string' ? args.poolId : '';
    const counters = args.counters;
    if (!poolId || !counters || typeof counters !== 'object' || Array.isArray(counters)) return fail(API_ERRORS.INVALID_SCHEMA, '需要 poolId 與 counters 物件');
    const found = gemsPool(bundle, poolId);
    if (!found.ok) return fail(found.err, found.message);
    const pool = found.pool;
    if (!pool.acceptsLegacyPity) return fail(API_ERRORS.COMMAND_UNKNOWN, `${poolId} 不接受舊保底`);
    const write: Record<string, number> = {};
    if (alreadyRolled) return { ok: true, plan: { poolId, write } };
    const given = counters as Record<string, unknown>;
    const take = (key: string, cap: number) => {
        const v = given[key];
        if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return;
        if ((serverPity[key] ?? 0) > 0) return;
        write[key] = Math.min(Math.floor(v), cap);
    };
    for (const ladder of pool.pity) take(ladder.counterKey, ladder.hardCount - 1);
    for (const tally of pool.tallies) take(tally.counterKey, tally.creditEvery - 1);
    return { ok: true, plan: { poolId, write } };
}
