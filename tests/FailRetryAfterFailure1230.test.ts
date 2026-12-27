/**
 * 1230 手機網路不穩：讀失敗一次不可永遠壞。
 * - 戰技定義（loadBattleSkillMetadata）第一次失敗 → 清掉記錄，第二次會重讀並成功。
 * - 轉蛋池（GachaFlowCoordinator._ensurePools）第一次失敗 → 不記成已載入，第二次會重讀並成功。
 */
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { loadBattleSkillMetadata } from '../assets/scripts/battle/views/BattleSceneLoader';

export function createFailRetryAfterFailure1230Suite(): TestSuite {
    const suite = new TestSuite('FailRetryAfterFailure1230 (讀失敗後下次重讀)');

    suite.test('戰技定義：第一次讀失敗 → 第二次重讀並成功', async () => {
        const res = services().resource as any;
        const orig = res.loadJson;
        let calls = 0;
        let failNext = true;
        res.loadJson = async (path: string) => {
            calls++;
            if (failNext) { failNext = false; throw new Error('network'); }
            if (path === 'data/numerical-config') return { NumericalConfig: { Ult_Base_Power: {} } };
            return { data: [] };
        };
        try {
            let firstFailed = false;
            await loadBattleSkillMetadata().catch(() => { firstFailed = true; });
            assert.isTrue(firstFailed, '第一次應該失敗');
            await loadBattleSkillMetadata();
            assert.isTrue(calls >= 6, `第二次應重讀（共 ${calls} 次請求）`);
        } finally {
            res.loadJson = orig;
        }
    });

    suite.test('轉蛋池：第一次讀失敗 → 不記成已載入，第二次開頁重讀並成功', async () => {
        let calls = 0;
        const pool = { id: 'p1' } as any;
        const loadPools = async () => {
            calls++;
            if (calls === 1) throw new Error('network');
            return [pool];
        };
        // 用 require：不把整支 UI 檔拉進測試型別檢查（該檔有既有的 GeneralConfig.courtesyName 型別差）
        const { GachaFlowCoordinator } = require('../assets/scripts/ui/core/GachaFlowCoordinator');
        const c = new GachaFlowCoordinator({ loadPools, gachaService: {} } as any);
        const ensure = (c as any)._ensurePools.bind(c);
        await ensure();
        assert.equals(1, calls, '第一次應讀一次');
        assert.equals(0, ((c as any)._pools ?? []).length, '失敗時池應為空');
        await ensure();
        assert.equals(2, calls, '第二次應重讀');
        assert.equals(pool, ((c as any)._pools ?? [])[0], '第二次成功應取得池');
        await ensure();
        assert.equals(2, calls, '成功後不再重讀');
    });

    return suite;
}
