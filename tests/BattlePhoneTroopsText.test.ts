/** 手機戰場血條格的兵：派完寫「援軍已派完」，其他照舊寫數字；窄螢幕放得下。 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { battlePhoneLayout } from '../assets/scripts/core/systems/BattlePhoneLayout';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Module = require('module');
const originalLoad = Module._load;
Module._load = function (request: string, parent: unknown, isMain: boolean) {
    if (request === 'cc/env') return { EDITOR: false, PREVIEW: false };
    return originalLoad.call(this, request, parent, isMain);
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { phoneTroopsText } = require('../assets/scripts/ui/components/BattlePhoneHud');

export function createBattlePhoneTroopsTextSuite(): TestSuite {
    const suite = new TestSuite('BattlePhoneTroopsText');
    const none = { top: 0, right: 0, bottom: 0, left: 0 };

    suite.test('還有兵：照舊顯示數字', () => {
        assert.isTrue(phoneTroopsText({ cur: 300, max: 1500 }).includes('300'));
        assert.isTrue(phoneTroopsText({ cur: 1, max: 1500 }).includes('1'));
    });

    suite.test('帶出來的兵派完：援軍已派完', () => {
        assert.equals('援軍已派完', phoneTroopsText({ cur: 0, max: 1500 }));
    });

    suite.test('一開始就 0 兵：仍顯示 0；沒有兵力資料：不顯示', () => {
        const zero = phoneTroopsText({ cur: 0, max: 0 });
        assert.isTrue(zero.includes('0') && zero !== '援軍已派完');
        assert.equals('', phoneTroopsText(undefined));
    });

    suite.test('直拿 390 與橫拿 844×390 的格子放得下五個中文字（14px）', () => {
        const need = 5 * 14;
        const port = battlePhoneLayout(390, 844, none)!;
        const land = battlePhoneLayout(844, 390, none)!;
        assert.isTrue(Math.min(72, port.bars.w * 0.2) >= need, `直拿 ${port.bars.w}`);
        assert.isTrue(Math.round((land.topBlocks!.own.w - 70) * 0.55) >= need, `橫拿 ${land.topBlocks!.own.w}`);
    });

    suite.test('直拿與橫拿兩處都用同一個文字函式，翻譯鍵有申請檔', () => {
        const hud = readFileSync(join(process.cwd(), 'assets/scripts/ui/components/BattlePhoneHud.ts'), 'utf8');
        assert.equals(2, hud.split('.string = phoneTroopsText(res?.troops);').length - 1);
        const request = readFileSync(join(process.cwd(), 'i18n-requests/battle-reserve-spent-1226e.json'), 'utf8');
        assert.isTrue(request.includes('battle.hud.reserve_spent'));
    });

    return suite;
}
