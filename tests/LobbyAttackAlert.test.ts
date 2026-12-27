/**
 * LobbyAttackAlert.test.ts — 被攻打亮、點開熄、沒事不亮、換季不殘留
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { ackAttackAlert, attackNoticeLines, attackToastText, dismissAttackNotice, noteSeasonAttacks, unseenAttackCount } from '../assets/scripts/core/systems/LobbyAttackAlert';

const lines = (n: number): string[] => Array.from({ length: n }, (_, i) => `來犯${i}`);
const read = (p: string): string => fs.readFileSync(path.resolve(__dirname, '../assets/scripts', p), 'utf8');

export function createLobbyAttackAlertSuite(): TestSuite {
    const suite = new TestSuite('LobbyAttackAlert（大廳被攻打紅點）');

    suite.test('被攻打亮，別的存檔不亮', () => {
        noteSeasonAttacks('a', lines(2));
        assert.equals(2, unseenAttackCount('a'));
        assert.equals(0, unseenAttackCount('b'));
    });

    suite.test('點開大地圖就熄', () => {
        noteSeasonAttacks('a', lines(1));
        ackAttackAlert();
        assert.equals(0, unseenAttackCount('a'));
    });

    suite.test('沒事不亮；換到沒被打的一季不殘留', () => {
        noteSeasonAttacks('a', lines(0));
        assert.equals(0, unseenAttackCount('a'));
        noteSeasonAttacks('a', lines(3));
        noteSeasonAttacks('a', lines(0));
        assert.equals(0, unseenAttackCount('a'));
    });

    suite.test('快轉多季累加：前幾季被打、最後一季沒事也亮，點開才熄', () => {
        ackAttackAlert();
        for (const count of [2, 0, 1, 0]) noteSeasonAttacks('a', lines(count), true);
        assert.equals(3, attackNoticeLines('a').length);
        assert.equals(3, unseenAttackCount('a'));
        ackAttackAlert();
        assert.equals(0, unseenAttackCount('a'));
    });

    suite.test('提示條點了才收：不走 3 秒提示、點圖鈕不收提示條', () => {
        noteSeasonAttacks('a', lines(2));
        ackAttackAlert();
        assert.equals(2, attackNoticeLines('a').length);
        assert.equals(0, attackNoticeLines('b').length);
        dismissAttackNotice();
        assert.equals(0, attackNoticeLines('a').length);
        const lobby = read('ui/scenes/LobbyScene.ts');
        assert.isFalse(lobby.includes("SHOW_TOAST', { message: attackToastText"));
        const bar = read('ui/core/LobbyAttackNotice.ts');
        assert.isTrue(bar.includes('mountUiButton('));
        assert.isFalse(bar.includes('setTimeout') || bar.includes('tween'), '不自動消失');
    });

    suite.test('快轉不清掉未讀：開始快轉與快轉中平安的季都保留', () => {
        noteSeasonAttacks('a', lines(2));
        for (const count of [0, 1, 0]) noteSeasonAttacks('a', lines(count), true);
        assert.equals(3, unseenAttackCount('a'));
        assert.equals(3, attackNoticeLines('a').length);
        const lobby = read('ui/scenes/LobbyScene.ts');
        const start = lobby.indexOf('this._fastForwarding = true;');
        const head = lobby.slice(start, lobby.indexOf('try {', start));
        assert.isFalse(head.includes('ackAttackAlert') || head.includes('dismissAttackNotice'));
    });

    suite.test('翻譯鍵沒進主檔時用內建中文', () => {
        assert.equals('敵軍來犯！守住了', attackToastText((key) => key, '守住了'));
        assert.equals('Raid! x', attackToastText((_key, line) => `Raid! ${line}`, 'x'));
    });

    suite.test('接線：換季記數、「圖」鈕點下去先熄紅點、用現成紅點元件', () => {
        const lobby = read('ui/scenes/LobbyScene.ts');
        const binder = read('ui/core/LobbyHallScreenBinder.ts');
        assert.isTrue(lobby.includes('noteSeasonAttacks(services().session.clanUuid, attackLines, this._fastForwarding);'));
        assert.isTrue(binder.includes('ackAttackAlert();\n                this.refreshMapAlert();\n                this._worldMap.open();'));
        assert.isTrue(binder.includes('setDockBadge(this._mapIcon, this._attackCount());'));
    });

    return suite;
}
