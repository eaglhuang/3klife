/**
 * AcademySupportPageModel.test.ts — 支援卡編組頁：點選放入／取消、滿 5 位提示換哪張、席次與確定鈕文字。
 */
import { assert, TestSuite } from './TestRunner';
import { supportPageView, supportSlots, toggleSupportPick } from '../assets/scripts/ui/coreux/AcademySupportPageModel';
import type { AcademySupportCard } from '../assets/scripts/ui/coreux/AcademyGradLayout';

const CARDS: AcademySupportCard[] = [
    { id: 'mentor-a', name: '甲', rarity: 'SSR', teach: '專長：奇策' },
    { id: 'mentor-b', name: '乙', rarity: 'SR', teach: '專長：槍法' },
    { id: 'mentor-c', name: '丙', rarity: 'R', teach: '專長：騎射' },
    { id: 'mentor-d', name: '丁', rarity: 'SR', teach: '專長：禮樂' },
    { id: 'mentor-e', name: '戊', rarity: 'R', teach: '專長：兵法' },
    { id: 'mentor-f', name: '己', rarity: 'SSR', teach: '專長：醫術' },
];
const nameOf = (id: string) => CARDS.find((c) => c.id === id)?.name ?? id;

export function createAcademySupportPageModelSuite(): TestSuite {
    const suite = new TestSuite('AcademySupportPageModel (支援卡編組點選規則)');

    suite.test('點一張未放入的卡：放到最後；再點同一張：取消', () => {
        const added = toggleSupportPick([], 'mentor-a', nameOf);
        assert.equals(added.picked.join('|'), 'mentor-a');
        assert.isFalse(added.hint !== undefined, '未滿不提示');
        const removed = toggleSupportPick(added.picked, 'mentor-a', nameOf);
        assert.equals(removed.picked.length, 0);
    });

    suite.test('滿 5 位再點新卡：不放入，提示先點掉第一位（換哪張）', () => {
        const full = ['mentor-a', 'mentor-b', 'mentor-c', 'mentor-d', 'mentor-e'];
        const res = toggleSupportPick(full, 'mentor-f', nameOf);
        assert.equals(res.picked.length, 5);
        assert.isFalse(res.picked.includes('mentor-f'));
        assert.equals(res.hint, '師門已滿 5 位：先點 甲 取消，再選 己');
    });

    suite.test('不改輸入', () => {
        const before = ['mentor-a'];
        toggleSupportPick(before, 'mentor-b', nameOf);
        assert.equals(before.length, 1);
    });

    suite.test('席次：前 5 席是自有，第 6 席是借用「另計」；空席顯示空位', () => {
        const slots = supportSlots({ cards: CARDS, picked: ['mentor-b', 'mentor-a'] });
        assert.equals(slots.length, 6);
        assert.equals(slots[0].name, '乙');
        assert.equals(slots[1].name, '甲');
        assert.equals(slots[2].name, '空位');
        assert.equals(slots[2].id, null);
        assert.equals(slots[5].emptyLabel, '借用（另計）');
        assert.equals(slots[5].seat, 6);
    });

    suite.test('候選卡帶已選標記；確定鈕寫已選數量', () => {
        const view = supportPageView({ cards: CARDS, picked: ['mentor-c'] });
        assert.isTrue(view.candidates[2].picked === true);
        assert.isFalse(view.candidates[0].picked === true);
        assert.equals(view.confirmLabel, '確定編組（已選 1 / 5）');
        assert.isTrue(view.confirmEnabled);
    });

    suite.test('沒有可選卡：候選列為空，不丟錯', () => {
        const view = supportPageView({ cards: [], picked: [] });
        assert.equals(view.candidates.length, 0);
        assert.equals(view.confirmLabel, '確定編組（已選 0 / 5）');
    });

    return suite;
}
