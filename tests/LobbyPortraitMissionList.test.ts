import assert from 'node:assert/strict';
import {
    buildPortraitMissionSections,
    difficultyTagColor,
    portraitMissionBadgeCount,
    type PortraitMissionRowInput,
} from '../assets/scripts/ui/core/LobbyPortraitMissionListData';
import { stripTrailingJoke, year1PortraitLines } from '../assets/scripts/ui/core/Year1GoalsController';
import { TestSuite } from './TestRunner';

const row = (id: string, diff = '簡單'): PortraitMissionRowInput => ({ taskId: id, title: id, difficultyText: diff, subText: '量級：★' });

export function createLobbyPortraitMissionListSuite(): TestSuite {
    const suite = new TestSuite('LobbyPortraitMissionList');
    suite.test('兩段各最多 4 件，合計 8 件、順序為軍務在前', () => {
        const mil = ['a', 'b', 'c', 'd', 'e'].map((x) => row(x));
        const dom = ['f', 'g'].map((x) => row(x));
        const s = buildPortraitMissionSections(mil, dom);
        assert.deepEqual(s.map((x) => x.id), ['military', 'domestic']);
        assert.equal(s[0].rows.length, 4);
        assert.equal(s[1].rows.length, 2);
        assert.equal(portraitMissionBadgeCount(s), 6);
    });
    suite.test('沒有未接取任務時件數為 0（任務鈕不顯示紅點）', () => {
        assert.equal(portraitMissionBadgeCount(buildPortraitMissionSections([], [])), 0);
    });
    suite.test('同一個難度字同一個顏色，不同難度不同色', () => {
        assert.equal(difficultyTagColor('簡單'), difficultyTagColor('簡單'));
        const names = ['簡單', '普通', '精英', '進階', '地獄'];
        assert.equal(new Set(names.map(difficultyTagColor)).size, names.length);
        assert.equal(difficultyTagColor('不認識'), difficultyTagColor('也不認識'));
    });
    suite.test('首年目標直式兩行：括號玩笑話不放、第一行帶下一步前綴', () => {
        const lines = year1PortraitLines(
            { progressText: '首年目標 0/6', hintText: '下一步：打贏第一場戰鬥（別怕，對面比你還緊張！）', nextActionText: '打贏第一場戰鬥（別怕，對面比你還緊張！）' },
            (p) => `下一步・${p}`,
        );
        assert.equal(lines.first, '下一步・首年目標 0/6');
        assert.equal(lines.second, '打贏第一場戰鬥');
    });
    suite.test('stripTrailingJoke：沒有括號不動、只去結尾括號、半形也算', () => {
        assert.equal(stripTrailingJoke('招募第一位武將'), '招募第一位武將');
        assert.equal(stripTrailingJoke('招募第一位武將(一個人太累)'), '招募第一位武將');
        assert.equal(stripTrailingJoke('（甲）乙（丙）'), '（甲）乙');
    });
    return suite;
}
