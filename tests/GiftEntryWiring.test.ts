/**
 * GiftEntryWiring.test.ts — 大廳與武將詳情的送禮入口都開共用送禮窗，不再用計時輪詢猜面板關了沒（PROG-2-12785）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const read = (file: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui', file), 'utf8').replace(/\r\n/g, '\n');

function body(source: string, head: string, indent: string): string {
    const from = source.indexOf(head);
    return from < 0 ? '' : source.slice(from, source.indexOf(`\n${indent}}\n`, from));
}

export function createGiftEntryWiringSuite(): TestSuite {
    const suite = new TestSuite('送禮入口接線');

    suite.test('武將詳情：開共用送禮窗、送完重畫，不藏畫面也不計時', () => {
        const source = read('general-detail/GeneralDetailPortraitWire.ts');
        const fn = body(source, 'function openGiftPanel(', '');
        assert.isTrue(fn.includes('openLifeGiftWindow(root') && fn.includes('screen.refresh()'));
        assert.isFalse(/schedule|setTimeout|active = false/.test(fn));
        assert.isTrue(body(source, 'export function closeGeneralDetailPortraitScreen(', '').includes('giftWindow?.close()'));
    });

    suite.test('大廳：同一個送禮窗，結算不在大廳重做一份', () => {
        const source = read('scenes/LobbyScene.ts');
        assert.isTrue(body(source, 'private _openGiftPanel(', '    ').includes('openLifeGiftWindow(host'));
        assert.isFalse(source.includes('GiftPickPanel') || source.includes('giftLifeWork('));
    });

    return suite;
}
