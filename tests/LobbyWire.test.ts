// @spec-source → 大廳系統規格書 doc_spec_0002 E-5；PROG-2-11238
/**
 * LobbyWire.test.ts — 大廳武將自己開口的觸發時機、大廳面板點不開的白話提示、四語系新鍵。純邏輯，不依賴 cc。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { LobbyAvatarTalkController, type LobbyMindMood, type LobbyTalkSituation } from '../assets/scripts/ui/core/LobbyAvatarTalkController';
import { LobbyMountNoticeController } from '../assets/scripts/ui/core/LobbyMountNoticeController';

const ROOT = path.resolve(__dirname, '..');

interface Rig {
    ctrl: LobbyAvatarTalkController;
    spoken: Array<{ id: string; situation: LobbyTalkSituation }>;
    clock: { now: number };
    state: { can: boolean; roll: number; moods: Record<string, LobbyMindMood | undefined>; refuse: boolean };
}

function rig(ids: string[] = ['a', 'b']): Rig {
    const spoken: Rig['spoken'] = [];
    const clock = { now: 1_000_000 };
    const state = { can: true, roll: 0, moods: {} as Record<string, LobbyMindMood | undefined>, refuse: false };
    const ctrl = new LobbyAvatarTalkController({
        nowMs: () => clock.now,
        random: () => state.roll,
        onStageIds: () => ids,
        canTalk: () => state.can,
        mindMoodOf: (id) => state.moods[id],
        talk: (id, situation) => { if (state.refuse) return false; spoken.push({ id, situation }); return true; },
    });
    return { ctrl, spoken, clock, state };
}

export function createLobbyWireSuite(): TestSuite {
    const suite = new TestSuite('LobbyWire (PROG-2-11238 大廳台詞觸發、掛載失敗提示)');

    suite.test('心情低落說 tired、心情好說 happy、普通說 idle', () => {
        const r = rig();
        r.state.moods = { a: 'LOW', b: 'EAGER' };
        assert.equals('tired', r.ctrl.situationFor('a'));
        r.state.roll = 0.1; // happyShare 以內
        assert.equals('happy', r.ctrl.situationFor('b'));
        r.state.roll = 0.9; // happyShare 以外：好心情也只說 idle
        assert.equals('idle', r.ctrl.situationFor('b'));
        r.state.moods = {};
        assert.equals('idle', r.ctrl.situationFor('a'));
    });

    suite.test('tick：機率沒過、不能說話、全場間隔內都不說', () => {
        const r = rig();
        r.state.roll = 0.99; // 高於 chancePerTick
        assert.equals(null, r.ctrl.tick());
        r.state.roll = 0;
        r.state.can = false;
        assert.equals(null, r.ctrl.tick());
        r.state.can = true;
        const first = r.ctrl.tick();
        assert.isTrue(first !== null, '條件齊備時應說一句');
        r.clock.now += 30_000; // 未滿 60 秒
        assert.equals(null, r.ctrl.tick());
        assert.equals(1, r.spoken.length);
    });

    suite.test('tick：同一位 4 分鐘內不重複，換別位；全部都在冷卻就不說', () => {
        const r = rig(['a', 'b']);
        r.state.roll = 0;
        assert.equals('a', r.ctrl.tick()!.generalId);
        r.clock.now += 61_000;
        assert.equals('b', r.ctrl.tick()!.generalId);
        r.clock.now += 61_000;
        assert.equals(null, r.ctrl.tick(), 'a、b 都還在 4 分鐘冷卻內');
        r.clock.now += 240_000;
        assert.equals('a', r.ctrl.tick()!.generalId);
    });

    suite.test('tick：talk 沒說成（冷卻中、無頭像）不計入間隔', () => {
        const r = rig(['a']);
        r.state.roll = 0;
        r.state.refuse = true;
        assert.equals(null, r.ctrl.tick());
        r.state.refuse = false;
        assert.equals('a', r.ctrl.tick()!.generalId);
    });

    suite.test('onGift：說 gift_thanks，同一位 8 秒內不重複，且不受全場間隔限制', () => {
        const r = rig();
        r.state.roll = 0;
        r.ctrl.tick();
        assert.isTrue(r.ctrl.onGift('b'), '全場間隔內送禮仍要有回應');
        assert.equals('gift_thanks', r.spoken[r.spoken.length - 1].situation);
        assert.isFalse(r.ctrl.onGift('b'));
        r.clock.now += 9_000;
        assert.isTrue(r.ctrl.onGift('b'));
        assert.isFalse(r.ctrl.onGift(''));
    });

    suite.test('掛載提示：掛載中 loading、失敗 failed、其餘 notOpen，查不到鍵退回原文', () => {
        const n = new LobbyMountNoticeController();
        assert.equals('notOpen', n.kind());
        n.begin();
        assert.equals('loading', n.kind());
        n.markFailed('HonorWall');
        assert.equals('loading', n.kind(), '還沒掛完時先請玩家稍候');
        n.finish();
        assert.equals('failed', n.kind());
        assert.equals('HonorWall', n.failedIds.join(','));
        const dict: Record<string, string> = { 'ui.lobby.mount.failed': '沒準備好' };
        assert.equals('沒準備好', n.message((k) => dict[k] ?? k, '尚未開放'));
        n.begin();
        n.finish();
        assert.equals('尚未開放', n.message((k) => dict[k] ?? k, '尚未開放'), '重新掛載會清掉失敗紀錄；查不到鍵用原文');
    });

    suite.test('i18n：新鍵四語系都有，白話不含 AI／系統', () => {
        const keys = ['ui.lobbyranking.entry', 'ui.lobby.mount.loading', 'ui.lobby.mount.failed', 'ui.lobby.mount.notOpen'];
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${loc}.json`), 'utf8')) as Record<string, string>;
            for (const k of keys) {
                assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${loc} 缺 ${k}`);
                if (loc.startsWith('zh')) {
                    assert.notContains(dict[k], 'AI');
                    assert.notContains(dict[k], '系統');
                }
            }
        }
    });

    return suite;
}
