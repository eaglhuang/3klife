/**
 * BattleRematchParams.test.ts — 戰場「再戰一次」雙方武將解析（PROG-2-10490）
 *
 * 鎖住：再戰必須沿用首次開戰的入口參數武將（例如魏延出征），不可退回關卡預設（張飛）；
 * 入口缺欄位才用關卡；兩者都沒有才用通用預設；空字串視同沒有。
 *
 * Unity 對照：Scene 重新載入時沿用同一份 LaunchParams 的單元測試，不開場景也能驗。
 */
import { assert, TestSuite } from './TestRunner';
import {
    REMATCH_FALLBACK_ENEMY_GENERAL_ID,
    REMATCH_FALLBACK_PLAYER_GENERAL_ID,
    resolveRematchGeneralIds,
} from '../assets/scripts/shared/BattleRematchParams';
import { buildBattleHandLoadout, buildTallyCards } from '../assets/scripts/battle/views/BattleSceneLoader';
import { bindHeldTallyInstances } from '../assets/scripts/core/config/TallyCardCatalog';

export function createBattleRematchParamsSuite(): TestSuite {
    const suite = new TestSuite('BattleRematchParams (再戰沿用首次開戰武將 PROG-2-10490)');

    suite.test('入口參數有武將時，再戰沿用入口（魏延出征不會變回關卡張飛）', () => {
        const ids = resolveRematchGeneralIds(
            { playerGeneralId: 'wei-yan', enemyGeneralId: 'xiahou-dun' },
            { playerGeneralId: 'zhang-fei', enemyGeneralId: 'lu-bu' },
        );
        assert.equals(ids.playerGeneralId, 'wei-yan');
        assert.equals(ids.enemyGeneralId, 'xiahou-dun');
    });

    suite.test('入口缺欄位時才用關卡資料', () => {
        const ids = resolveRematchGeneralIds(
            { playerGeneralId: undefined, enemyGeneralId: null },
            { playerGeneralId: 'zhang-liao', enemyGeneralId: 'lu-bu' },
        );
        assert.equals(ids.playerGeneralId, 'zhang-liao');
        assert.equals(ids.enemyGeneralId, 'lu-bu');
    });

    suite.test('空字串視同沒有，往下退', () => {
        const ids = resolveRematchGeneralIds({ playerGeneralId: '', enemyGeneralId: '' }, { playerGeneralId: 'guan-yu' });
        assert.equals(ids.playerGeneralId, 'guan-yu');
        assert.equals(ids.enemyGeneralId, REMATCH_FALLBACK_ENEMY_GENERAL_ID);
    });

    suite.test('入口與關卡都沒有時用通用預設', () => {
        const none = resolveRematchGeneralIds(null, undefined);
        assert.equals(none.playerGeneralId, REMATCH_FALLBACK_PLAYER_GENERAL_ID);
        assert.equals(none.enemyGeneralId, REMATCH_FALLBACK_ENEMY_GENERAL_ID);
    });

    suite.test('再戰與首次開戰解析結果一致（同一份入口參數兩次解析相同）', () => {
        const params = { playerGeneralId: 'wei-yan', enemyGeneralId: 'zhang-fei' };
        const encounter = { playerGeneralId: 'zhang-fei', enemyGeneralId: 'lu-bu' };
        const first = resolveRematchGeneralIds(params, encounter);
        const again = resolveRematchGeneralIds(params, encounter);
        assert.equals(again.playerGeneralId, first.playerGeneralId);
        assert.equals(again.enemyGeneralId, first.enemyGeneralId);
    });

    suite.test('開戰與再戰共用手牌出戰名單：第一張手牌綁到持有實例，名單含主將與來源武將', () => {
        const first = buildTallyCards(undefined)[0];
        const held = { 'uid-1': { uid: 'uid-1', troopType: first.unitType, templateId: 'tpl-a', stars: 3, quality: 'S' } } as const;
        const loadout = buildBattleHandLoadout(undefined, 'wei-yan', held as any);
        assert.equals(loadout.cards[0].instanceUid, 'uid-1');
        assert.equals(loadout.sortieLineupIds[0], 'wei-yan');
        assert.equals(loadout.sortieLineupIds.includes('tpl-a'), true);
    });

    suite.test('再戰重綁手牌：同一批持有實例綁兩次得到相同 uid、同一手牌內 uid 不重複', () => {
        const cards = buildTallyCards(undefined);
        const t1 = cards[0].unitType;
        const held: any = {
            'uid-a': { uid: 'uid-a', troopType: t1, templateId: 'tpl-a', stars: 1, quality: 'N' },
            'uid-b': { uid: 'uid-b', troopType: t1, templateId: 'tpl-b', stars: 1, quality: 'N' },
        };
        const first = bindHeldTallyInstances(cards, held).map((c) => c.instanceUid ?? null);
        const again = bindHeldTallyInstances(cards, held).map((c) => c.instanceUid ?? null);
        assert.equals(JSON.stringify(again), JSON.stringify(first));
        const bound = first.filter((u): u is string => u !== null);
        assert.equals(new Set(bound).size, bound.length);
    });

    return suite;
}
