/**
 * ExpertViewSlot1225.test.ts — 專家鈕整個拿掉（使用者裁定，1227-a）：畫面上沒有任何開啟專家視圖的入口
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

export function createExpertViewSlotSuite(): TestSuite {
    const suite = new TestSuite('ExpertViewSlot1225');
    const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '../assets/scripts', rel), 'utf8');

    suite.test('大廳不再建立專家鈕，也沒有地方開啟專家視圖', () => {
        const scene = read('ui/scenes/LobbyScene.ts');
        for (const gone of ['EXPERT_VIEW', 'setExpertView', '_toggleExpertView', '專家：']) assert.notContains(scene, gone);
        const constants = read('ui/scenes/lobby/LobbyConstants.ts');
        for (const gone of ['EXPERT_VIEW', 'btnExpertView', 'expertViewSlotIndex']) assert.notContains(constants, gone);
    });

    return suite;
}
