import { assert, TestSuite } from './TestRunner';
import { tacticDisplayName } from '../assets/scripts/core/systems/skill/TacticDisplayName';
import { chronicleDetailText } from '../assets/scripts/ui/core/AcademyChronicleText';

const identity = (key: string): string => key;

export function createTacticDisplayNameSuite(): TestSuite {
    const suite = new TestSuite('TacticDisplayName');

    suite.test('查不到名字顯示「無名戰法」，語系有譯文就用譯文', () => {
        for (const id of ['TACTIC_GENERIC_GUARD', 'TAC_NOPE', 'tactic-nope']) assert.equals('無名戰法', tacticDisplayName(id, identity));
        assert.equals('Unnamed tactic', tacticDisplayName('TAC_NOPE', (k) => (k === 'ui.tactic.unnamed' ? 'Unnamed tactic' : k)));
    });

    suite.test('舊規格 id 反查戰法庫、舊存檔中文名照舊', () => {
        assert.equals('庫內名', tacticDisplayName('TAC_WATER_ATTACK', identity, (id) => (id.startsWith('tactic-') ? '庫內名' : undefined)));
        assert.equals('火計', tacticDisplayName('火計', identity));
    });

    suite.test('紀事走同一個取名函式', () => {
        const text = chronicleDetailText({ title: 't', description: '習得 TAC_NOPE、tactic-nope', turn: 1 }, identity);
        assert.equals('習得 無名戰法、無名戰法', text);
    });

    return suite;
}
