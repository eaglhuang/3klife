// R57-ULT：戰報武將名在「無譯名且無原名」時不得回傳 id，改走 ui.general.ux.id_unknown 譯文
import * as fs from 'fs';
import * as path from 'path';
import { battleGeneralDisplayName } from '../assets/scripts/battle/shared/BattleLogLabel';
import { TestSuite, assert } from './TestRunner';

function loadEnglish(): Record<string, string> {
    const file = path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'en.json');
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
}

export function createBattleGeneralNameFallbackSuite(): TestSuite {
    const suite = new TestSuite('BattleGeneralNameFallback');

    suite.test('無原名且無譯名（cheng-yu）不回傳 id，也不回傳鍵名', () => {
        const en = loadEnglish();
        const tr = (key: string, zh: string): string => en[key] ?? zh;
        // 呼叫端（GeneralArt.rawName）查不到原名時會把 id 當 rawName 傳入
        const shown = battleGeneralDisplayName('cheng-yu', 'cheng-yu', tr);
        assert.isTrue(shown !== 'cheng-yu', `不應回傳 id：${shown}`);
        assert.isTrue(shown !== 'chengyu', `不應回傳去連字號 id：${shown}`);
        assert.isTrue(shown !== 'life.find.name.chengyu', `不應回傳鍵名：${shown}`);
        assert.isTrue(shown === en['ui.general.ux.id_unknown'], `應為 id_unknown 譯文，實際 ${shown}`);
        const empty = battleGeneralDisplayName('cheng-yu', '', tr);
        assert.isTrue(empty === en['ui.general.ux.id_unknown'], `空原名應為 id_unknown 譯文，實際 ${empty}`);
    });

    suite.test('rawName 缺（undefined）時同樣走 id_unknown', () => {
        const tr = (_key: string, zh: string): string => zh;
        const shown = battleGeneralDisplayName('cheng-yu', undefined as unknown as string, tr);
        assert.isTrue(shown !== 'cheng-yu' && shown !== 'chengyu', `不應回傳 id：${shown}`);
        assert.isTrue(shown === '未知', `預設字串應為未知，實際 ${shown}`);
    });

    suite.test('有原名且無譯名時仍原樣回傳原名', () => {
        const tr = (key: string, zh: string): string => (key === 'life.find.name.chengyu' ? key : zh);
        assert.isTrue(battleGeneralDisplayName('cheng-yu', '程昱', tr) === '程昱');
    });

    suite.test('有譯名時回傳譯文', () => {
        const tr = (key: string, zh: string): string => (key === 'life.find.name.chengpu' ? 'Cheng Pu' : zh);
        assert.isTrue(battleGeneralDisplayName('cheng-pu', '程普', tr) === 'Cheng Pu');
    });

    return suite;
}
