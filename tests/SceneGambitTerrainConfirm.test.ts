/**
 * SceneGambitTerrainConfirm.test.ts — 任務戰法會取代本關地利時，出征前先問玩家
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { BattleTactic } from '../assets/scripts/shared/CommonEnums';
import { gambitHeldTexts, gambitReplacesTerrain, gambitReplaceTexts } from '../assets/scripts/ui/core/HallSceneGambitText';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

/** 用假的 session 跑大廳的場景戰法判定；回傳帶出的戰法、問了幾次、判定幾次 */
async function depart(terrain: BattleTactic | undefined, pending: { tactic: BattleTactic; disarmed?: boolean } | null, answer: boolean, blocked = false, hold = false) {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const { services } = require('../assets/scripts/core/managers/ServiceLoader');
    const session = services().session as any;
    let asked = 0;
    let resolved = 0;
    let held = 0;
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
            _currentEncounter: () => ({ id: 'x', battleTactic: terrain, holdSceneGambit: hold }),
            _noticeGambitHeld: async () => { held++; },
            _askGambitReplacesTerrain: async () => { asked++; return answer; },
        });
        return { tactic, asked, resolved, held };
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

    suite.test('不發動任務戰法的關卡：同戰法、不同戰法、智力不足都不問不判定（不消耗），只說明一次；沒帶或沒勾選不說', async () => {
        for (const tactic of [BattleTactic.AmbushAttack, BattleTactic.FireAttack]) {
            for (const blocked of [false, true]) {
                const r = await depart(BattleTactic.AmbushAttack, { tactic }, true, blocked, true);
                assert.equals('undefined,0,0,1', `${r.tactic},${r.asked},${r.resolved},${r.held}`);
            }
        }
        for (const pending of [null, { tactic: BattleTactic.FireAttack, disarmed: true }]) {
            const r = await depart(BattleTactic.AmbushAttack, pending, true, false, true);
            assert.equals('0,0,0', `${r.asked},${r.resolved},${r.held}`);
        }
    });

    suite.test('編制頁：不發動的關卡，勾選列改顯示先留著且不能切換；一般關卡照舊', () => {
        const { SortieSetupController } = require('../assets/scripts/ui/core/SortieSetupController');
        const row = (hold: boolean) => SortieSetupController.prototype.menuItems.call({
            _deps: { session: { pendingSceneGambit: { tactic: BattleTactic.FireAttack }, leadGeneralId: 'lead' }, holdSceneGambit: () => hold },
            commander: () => ({ id: 'lead' }),
            _bestUndo: null,
            _t: (key: string) => key,
            _tr: (_key: string, zh: string) => zh,
        }).find((item: { id: string }) => item.id === 'sceneGambit');
        const held = row(true);
        assert.equals('任務戰法：這一關先留著,false', `${held.label},${held.enabled}`);
        assert.isTrue(held.reason.includes('下一關再用'));
        const normal = row(false);
        assert.equals('任務戰法加成【火攻】：已勾選,true', `${normal.label},${normal.enabled}`);
    });

    suite.test('關卡資料：只有博望坡不發動任務戰法', () => {
        const data = JSON.parse(fs.readFileSync('assets/resources/data/encounters.json', 'utf8')) as { encounters: { id: string; holdSceneGambit?: boolean }[] };
        assert.equals('theme-ambush-bowang', data.encounters.filter((e) => e.holdSceneGambit).map((e) => e.id).join());
        assert.equals('這一關照原本的戰場打，任務戰法【火攻】沒有用掉，下一關再用。', gambitHeldTexts((k) => k, BattleTactic.FireAttack).body);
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
