/**
 * KillSpFlyPlan.test.ts — 擊殺時 SP 飛入的純邏輯（路徑取樣、池上限、減少動態／低畫質降級）
 */
import { assert, TestSuite } from './TestRunner';
import {
    DEFAULT_KILL_SP_FLY,
    KILL_SP_POOL_HARD_CAP,
    KillSpSlotPool,
    parseKillSpFlyConfig,
    killSpParticleCount,
    readReduceMotionPref,
    resolveKillSpMode,
    sampleKillSpPath,
} from '../assets/scripts/battle/shared/KillSpFlyPlan';

export function createKillSpFlyPlanSuite(): TestSuite {
    const suite = new TestSuite('KillSpFlyPlan');

    suite.test('弧線端點：t=0 在出發點、t=1 在 SP 條；中段往上抬', () => {
        const out = { x: 0, y: 0 };
        sampleKillSpPath(0, { x: 0, y: 0 }, { x: 300, y: 0 }, 90, out);
        assert.equals(0, out.x, 't=0 x');
        assert.equals(0, out.y, 't=0 y');
        sampleKillSpPath(1, { x: 0, y: 0 }, { x: 300, y: 0 }, 90, out);
        assert.equals(300, out.x, 't=1 x');
        assert.equals(0, out.y, 't=1 y');
        // 取樣為 easeIn（e = t²）：t=0.5 時 e=0.25，高度 = 2(1-e)e × arc = 0.375 × 90
        sampleKillSpPath(0.5, { x: 0, y: 0 }, { x: 300, y: 0 }, 90, out);
        assert.equals(33.75, out.y, 't=0.5 應依 easeIn 抬高');
        assert.isTrue(out.y > 0, '中段應高於起點與終點');
    });

    suite.test('弧線取樣夾在 [0,1]，超界不外推', () => {
        const out = { x: 0, y: 0 };
        sampleKillSpPath(-1, { x: 10, y: 10 }, { x: 110, y: 10 }, 0, out);
        assert.equals(10, out.x, 't<0 夾到起點');
        sampleKillSpPath(2, { x: 10, y: 10 }, { x: 110, y: 10 }, 0, out);
        assert.equals(110, out.x, 't>1 夾到終點');
    });

    suite.test('解析資料檔：null 回傳預設；錯誤欄位逐項回退', () => {
        const d = parseKillSpFlyConfig(null);
        assert.equals(DEFAULT_KILL_SP_FLY.flightSec, d.flightSec, 'null 走預設');
        const bad = parseKillSpFlyConfig({ flightSec: 'x', color: [1, 2], pulse: { scale: 99 } });
        assert.equals(DEFAULT_KILL_SP_FLY.flightSec, bad.flightSec, '非數字回退');
        assert.equals(DEFAULT_KILL_SP_FLY.color[0], bad.color[0], '長度錯誤的顏色回退');
        assert.equals(2, bad.pulse.scale, 'pulse.scale 夾到上限 2');
    });

    suite.test('解析：池上限不論資料寫多少都夾在硬上限 6', () => {
        const cfg = parseKillSpFlyConfig({ maxActive: 99 });
        assert.equals(KILL_SP_POOL_HARD_CAP, cfg.maxActive, 'maxActive 上限 6');
        const low = parseKillSpFlyConfig({ maxActive: 0 });
        assert.equals(1, low.maxActive, 'maxActive 下限 1');
    });

    suite.test('光點數落在 [minCount, maxCount]，且不超過 maxActive', () => {
        const cfg = parseKillSpFlyConfig({ minCount: 1, maxCount: 3 });
        assert.equals(1, killSpParticleCount(cfg, () => 0), 'rand=0 取下限');
        assert.equals(3, killSpParticleCount(cfg, () => 0.999), 'rand 接近 1 取上限');
        const capped = parseKillSpFlyConfig({ minCount: 1, maxCount: 3, maxActive: 2 });
        assert.equals(2, killSpParticleCount(capped, () => 0.999), '受 maxActive 限制');
    });

    suite.test('槽位池：滿 6 後 acquire 回傳 -1，release 後可重用', () => {
        const pool = new KillSpSlotPool(99);
        assert.equals(KILL_SP_POOL_HARD_CAP, pool.capacity, '容量夾到硬上限');
        const slots: number[] = [];
        for (let i = 0; i < 6; i++) slots.push(pool.acquire());
        assert.equals(6, pool.active, '已佔滿');
        assert.equals(-1, pool.acquire(), '第 7 次取不到');
        pool.release(slots[2]);
        assert.equals(5, pool.active, '歸還後計數減一');
        assert.equals(slots[2], pool.acquire(), '歸還的槽位可重用');
        pool.release(-1);
        pool.release(99);
        assert.equals(6, pool.active, '越界歸還不影響計數');
    });

    suite.test('降級：減少動態或低畫質只做脈動；關閉功能完全不做', () => {
        const cfg = parseKillSpFlyConfig(null);
        assert.equals('full', resolveKillSpMode(cfg, { reduceMotion: false, lowQuality: false }), '預設完整演出');
        assert.equals('pulseOnly', resolveKillSpMode(cfg, { reduceMotion: true, lowQuality: false }), '減少動態只脈動');
        assert.equals('pulseOnly', resolveKillSpMode(cfg, { reduceMotion: false, lowQuality: true }), '低畫質只脈動');
        assert.equals('off', resolveKillSpMode(parseKillSpFlyConfig({ enabled: false }), { reduceMotion: false, lowQuality: false }), '關閉即 off');
    });

    suite.test('減少動態偏好只認明確 true；缺漏或壞格式視為關閉', () => {
        assert.isTrue(readReduceMotionPref('{"hitStop":true,"reduceMotion":true}'), '明確 true');
        assert.isFalse(readReduceMotionPref('{"reduceMotion":"yes"}'), '非布林不算');
        assert.isFalse(readReduceMotionPref('{"hitStop":true}'), '缺欄位預設關');
        assert.isFalse(readReduceMotionPref(null), 'null 預設關');
        assert.isFalse(readReduceMotionPref('{壞掉'), '壞格式預設關');
    });

    return suite;
}
