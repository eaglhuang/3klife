/**
 * SceneGambitTerrainConfirm.test.ts — 任務戰法會取代本關地利時，出征前先問玩家
 */
import { assert, TestSuite } from './TestRunner';
import { BattleTactic } from '../assets/scripts/shared/CommonEnums';
import { gambitReplacesTerrain, gambitReplaceTexts } from '../assets/scripts/ui/core/HallSceneGambitText';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

/** 用假的 session 跑大廳的場景戰法判定；回傳帶出的戰法、問了幾次、判定幾次 */
async function depart(terrain: BattleTactic | undefined, pending: { tactic: BattleTactic; disarmed?: boolean } | null, answer: boolean, blocked = false) {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const { services } = require('../assets/scripts/core/managers/ServiceLoader');
    const session = services().session as any;
    let asked = 0;
    let resolved = 0;
    const fakes: Record<string, unknown> = {
        clearedStageIds: ['encounter-001', 'encounter-002', 'encounter-003'],
        pendingSceneGambit: pending,
        resolveLeadGeneralId: () => 'lead',
        sceneGambitBlocked: () => blocked,
        resolvePendingSceneGambit: async () => {
            resolved++;
            return pending && !pending.disarmed ? { kind: 'triggered', tactic: pending.tactic } : null;
        },
    };
    for (const [key, value] of Object.entries(fakes)) Object.defineProperty(session, key, { configurable: true, value });
    try {
        const tactic = await LobbyScene.prototype._resolveSceneGambit.call({
            _currentEncounter: () => ({ id: 'x', battleTactic: terrain }),
            _askGambitReplacesTerrain: async () => { asked++; return answer; },
        });
        return { tactic, asked, resolved };
    } finally {
        for (const key of Object.keys(fakes)) delete session[key];
    }
}

export function createSceneGambitTerrainConfirmSuite(): TestSuite {
    const suite = new TestSuite('任務戰法取代地利前先確認');

    suite.test('只在本關 tactic 非 normal、任務戰法不同且有勾選時要問', () => {
        const fire = { tactic: BattleTactic.FireAttack };
        assert.isTrue(gambitReplacesTerrain(BattleTactic.AmbushAttack, fire));
        assert.isFalse(gambitReplacesTerrain(BattleTactic.FireAttack, fire));
        assert.isFalse(gambitReplacesTerrain(BattleTactic.Normal, fire));
        assert.isFalse(gambitReplacesTerrain(undefined, fire));
        assert.isFalse(gambitReplacesTerrain(BattleTactic.AmbushAttack, null));
        assert.isFalse(gambitReplacesTerrain(BattleTactic.AmbushAttack, { ...fire, disarmed: true }));
    });

    suite.test('博望坡帶火攻：選帶才判定並帶出；選保留地利就不判定（不消耗）', async () => {
        const fire = { tactic: BattleTactic.FireAttack };
        const use = await depart(BattleTactic.AmbushAttack, fire, true);
        assert.equals(`${BattleTactic.FireAttack},1,1`, `${use.tactic},${use.asked},${use.resolved}`);
        const keep = await depart(BattleTactic.AmbushAttack, fire, false);
        assert.equals('undefined,1,0', `${keep.tactic},${keep.asked},${keep.resolved}`);
    });

    suite.test('一般關卡不問，照原本判定', async () => {
        const r = await depart(BattleTactic.Normal, { tactic: BattleTactic.FireAttack }, false);
        assert.equals(`${BattleTactic.FireAttack},0,1`, `${r.tactic},${r.asked},${r.resolved}`);
    });

    suite.test('智力／情報確定不足：不跳窗，照原本流程提示留待下一場', async () => {
        const r = await depart(BattleTactic.AmbushAttack, { tactic: BattleTactic.FireAttack }, true, true);
        assert.equals('0,1', `${r.asked},${r.resolved}`);
    });

    suite.test('sceneGambitBlocked 與實際判定一致，且只讀', async () => {
        const { GameSession } = require('../assets/scripts/core/managers/GameSession');
        const session = new GameSession(1) as any;
        assert.isFalse(session.sceneGambitBlocked('nobody'), '沒有待發動');
        session._pendingSceneGambit = { taskId: 't', tactic: BattleTactic.FireAttack };
        assert.isTrue(session.sceneGambitBlocked('nobody'));
        const outcome = await session.resolvePendingSceneGambit('nobody', () => 0);
        assert.equals('blocked', outcome.kind);
        assert.isTrue(session.pendingSceneGambit !== null);
    });

    suite.test('沒有翻譯時用繁中預設，戰法名代入', () => {
        const texts = gambitReplaceTexts((key) => key, BattleTactic.AmbushAttack, BattleTactic.FireAttack);
        assert.isTrue(!texts.body.includes('{') && texts.body.includes('會取代它'));
        assert.equals('保留本關地利', texts.keep);
    });

    return suite;
}
