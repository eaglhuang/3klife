// PROG-2-9973：部署卡選中後顯示的虎符部隊名走 battle.tally_unit.* 譯文（en 載入真實 en.json 驗證）
import * as fs from 'fs';
import * as path from 'path';
import { tallyUnitDisplayName, TALLY_UNIT_NAME_KEYS } from '../assets/scripts/battle/shared/BattleLogLabel';
import { TestSuite, assert } from './TestRunner';

function loadEnglish(): Record<string, string> {
    const file = path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'en.json');
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
}

export function createTallyUnitDisplayNameSuite(): TestSuite {
    const suite = new TestSuite('TallyUnitDisplayName');

    suite.test('四個目錄部隊名都有對應的 battle.tally_unit 鍵', () => {
        for (const name of ['虎豹騎', '陷陣營', '大戟士', '連弩手']) {
            assert.isTrue(!!TALLY_UNIT_NAME_KEYS[name], `缺鍵：${name}`);
        }
    });

    suite.test('en 語系下部隊名顯示英文譯名，不露出繁中', () => {
        const en = loadEnglish();
        const tr = (key: string, zh: string): string => en[key] ?? zh;
        const expected: Record<string, string> = {
            '虎豹騎': 'Tiger-Leopard Cavalry',
            '陷陣營': 'Breakthrough Corps',
            '大戟士': 'Great Halberdiers',
            '連弩手': 'Repeating Crossbowmen',
        };
        for (const [zh, english] of Object.entries(expected)) {
            const shown = tallyUnitDisplayName(zh, tr);
            assert.isTrue(shown === english, `${zh} 應顯示 ${english}，實際 ${shown}`);
            assert.isTrue(!/[\u4e00-\u9fff]/.test(shown), `${zh} 仍含中文：${shown}`);
        }
    });

    suite.test('沒有譯名鍵的名字原樣回傳（武將名等）', () => {
        const tr = (_key: string, zh: string): string => `T:${zh}`;
        assert.isTrue(tallyUnitDisplayName('呂布', tr) === '呂布');
    });

    return suite;
}
