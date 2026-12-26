/**
 * ExpertViewSlot1225.test.ts — 傳承頁的專家鈕不壓前輩格（12/25 實機：「專家：關」蓋住第一排字）
 *
 * 傳承頁只留專家鈕在動作欄，其餘側欄鈕都收起；專家鈕移到最下格（gift 格），其他分頁維持第 4 格。
 */
import { assert, TestSuite } from './TestRunner';
import { CHARACTER_DS3_SIDE_ACTION_INDEX, expertViewSlotIndex } from '../assets/scripts/ui/scenes/lobby/LobbyConstants';

export function createExpertViewSlotSuite(): TestSuite {
    const suite = new TestSuite('ExpertViewSlot1225');

    suite.test('非傳承分頁：專家鈕維持原本第 4 格', () => {
        assert.equals(CHARACTER_DS3_SIDE_ACTION_INDEX.expertView, expertViewSlotIndex(false));
        assert.equals(4, expertViewSlotIndex(false));
    });

    suite.test('傳承分頁：專家鈕移到最下格（gift 格），不再是第 4 格', () => {
        assert.equals(CHARACTER_DS3_SIDE_ACTION_INDEX.gift, expertViewSlotIndex(true));
        assert.equals(7, expertViewSlotIndex(true));
        assert.equals(false, expertViewSlotIndex(true) === expertViewSlotIndex(false));
    });

    return suite;
}
