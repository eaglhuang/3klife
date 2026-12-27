/**
 * LobbyAttackAlert.test.ts — 被攻打亮、點開熄、沒事不亮、換季不殘留
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { ackAttackAlert, attackToastText, noteSeasonAttacks, unseenAttackCount } from '../assets/scripts/core/systems/LobbyAttackAlert';

const read = (p: string): string => fs.readFileSync(path.resolve(__dirname, '../assets/scripts', p), 'utf8');

export function createLobbyAttackAlertSuite(): TestSuite {
    const suite = new TestSuite('LobbyAttackAlert（大廳被攻打紅點）');

    suite.test('被攻打亮，別的存檔不亮', () => {
        noteSeasonAttacks('a', 2);
        assert.equals(2, unseenAttackCount('a'));
        assert.equals(0, unseenAttackCount('b'));
    });

    suite.test('點開大地圖就熄', () => {
        noteSeasonAttacks('a', 1);
        ackAttackAlert();
        assert.equals(0, unseenAttackCount('a'));
    });

    suite.test('沒事不亮；換到沒被打的一季不殘留', () => {
        noteSeasonAttacks('a', 0);
        assert.equals(0, unseenAttackCount('a'));
        noteSeasonAttacks('a', 3);
        noteSeasonAttacks('a', 0);
        assert.equals(0, unseenAttackCount('a'));
    });

    suite.test('快轉多季累加：前幾季被打、最後一季沒事也亮，點開才熄', () => {
        ackAttackAlert();
        for (const count of [2, 0, 1, 0]) noteSeasonAttacks('a', count, true);
        assert.equals(3, unseenAttackCount('a'));
        ackAttackAlert();
        assert.equals(0, unseenAttackCount('a'));
    });

    suite.test('翻譯鍵沒進主檔時用內建中文', () => {
        assert.equals('敵軍來犯！守住了', attackToastText((key) => key, '守住了'));
        assert.equals('Raid! x', attackToastText((_key, line) => `Raid! ${line}`, 'x'));
    });

    suite.test('接線：換季記數、「圖」鈕點下去先熄紅點、用現成紅點元件', () => {
        const lobby = read('ui/scenes/LobbyScene.ts');
        const binder = read('ui/core/LobbyHallScreenBinder.ts');
        assert.isTrue(lobby.includes('noteSeasonAttacks(services().session.clanUuid, payload?.rivalBattles?.length ?? 0, this._fastForwarding);'));
        assert.isTrue(lobby.includes('this._fastForwarding = true;\n        // 紅點數字＝這次快轉期間的總來犯場數\n        ackAttackAlert();'));
        assert.isTrue(binder.includes('ackAttackAlert();\n                this.refreshMapAlert();\n                this._worldMap.open();'));
        assert.isTrue(binder.includes('setDockBadge(this._mapIcon, this._attackCount());'));
    });

    return suite;
}
