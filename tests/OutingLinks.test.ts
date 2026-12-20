/**
 * OutingLinks.test.ts — 出巡與生活圈／學府連動（PROG-2-12587）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';
import {
    academyBoost, buildDiary, contrastEgg, friendAssist, returnBubble, rivalAppears, skillExpReward, unlockedSpecialCards,
} from '../assets/scripts/core/outing/OutingLinks';

function loadPool(): OutingCardPool {
    const p = path.join(__dirname, '..', 'assets', 'resources', 'data', 'outing-cards.json');
    return OutingCardPool.fromJson(JSON.parse(fs.readFileSync(p, 'utf8')));
}

export function createOutingLinksSuite(): TestSuite {
    const suite = new TestSuite('OutingLinks (出巡連動)');

    suite.test('技能達標解鎖特殊卡', () => {
        const unlocks = [{ skill: 'cooking', level: 3, cardId: 'X1' }, { skill: 'fishing', level: 5, cardId: 'X2' }];
        assert.equals('X1', unlockedSpecialCards({ cooking: 3, fishing: 4 }, unlocks).join(','));
        assert.equals(0, unlockedSpecialCards({}, unlocks).length);
    });

    suite.test('好友助陣約 20%（15%～25%）、無好友不會有、同種子固定', () => {
        let n = 0;
        for (let i = 0; i < 3000; i++) if (friendAssist(`s${i}`, ['甲', '乙']) !== null) n++;
        assert.isTrue(n / 3000 > 0.15 && n / 3000 < 0.25);
        assert.isTrue(friendAssist('s', []) === null);
        assert.equals(String(friendAssist('s7', ['甲', '乙'])), String(friendAssist('s7', ['甲', '乙'])));
    });

    suite.test('學府因子：每級 +2%、上限 +10%、負數當 0', () => {
        assert.equals(4, Math.round(academyBoost(2) * 100));
        assert.equals(10, Math.round(academyBoost(9) * 100));
        assert.equals(0, academyBoost(-3));
    });

    suite.test('宿敵出現約 25%（20%～30%）、無宿敵不會有', () => {
        let n = 0;
        for (let i = 0; i < 3000; i++) if (rivalAppears(`s${i}`, ['敵']) !== null) n++;
        assert.isTrue(n / 3000 > 0.2 && n / 3000 < 0.3);
        assert.isTrue(rivalAppears('s', []) === null);
    });

    suite.test('反差彩蛋：張飛豪勇局有機會觸發，且卡為 contrast；無對味卡為 null', () => {
        const pool = loadPool();
        let hit = 0;
        for (let i = 0; i < 400; i++) {
            const c = contrastEgg(pool, `s${i}`, 'M', '張飛', []);
            if (c) { hit++; assert.equals('contrast', c.role as string); }
        }
        assert.isTrue(hit > 0);
        assert.isTrue(contrastEgg(pool, 's', 'M', '無名氏', []) === null);
    });

    suite.test('日記 4 格、每格 ≤30 字；冒泡 ≤30 字；技能經驗依距離', () => {
        const log = [
            { stageIndex: 0, cardId: 'H01', optionKey: 'A', success: true, rate: 0.6, boosted: false },
            { stageIndex: 1, cardId: 'H02', optionKey: 'A', success: false, rate: 0.5, boosted: false },
        ];
        const d = buildDiary('張飛', '徐州', log);
        assert.equals(4, d.length);
        assert.isTrue(d.every(p => p.text.length <= 30 && p.text.length > 0));
        assert.isTrue(returnBubble('張飛', '徐州', true).length <= 30);
        assert.equals(2, skillExpReward('near'));
        assert.equals(5, skillExpReward('far'));
    });

    return suite;
}
