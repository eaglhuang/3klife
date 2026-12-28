/**
 * 情報呼應：只標說得準的敵意／交好、只看下一季；預設關；標記不讓外交頁版面出錯。
 */
import { assert, TestSuite } from './TestRunner';
import { intelEchoes } from '../assets/scripts/core/systems/IntelEcho';
import type { IntelDirection, IntelMemo } from '../assets/scripts/core/systems/IntelService';
import { createRivalWorld, NATION_DEFS } from '../assets/scripts/core/systems/RivalNations';
import { diplomacyBoard } from '../assets/scripts/ui/coreux/DiplomacyLayout';
import { intelEchoFlagged } from '../assets/scripts/ui/coreux/IntelPurchaseModel';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const memo = (nationId: string, direction: IntelDirection, reliable = true, season = 5): [string, IntelMemo] =>
    [`${season}|${nationId}`, { tierId: 'spy', own: [], lines: [], report: { nationId, season, tierId: 'spy', reliable, direction } }];

export function createIntelEchoSuite(): TestSuite {
    const suite = new TestSuite('IntelEcho（情報呼應）');

    suite.test('只標說得準的敵意與交好；過季、說不準、只知有動靜都不標', () => {
        const map = new Map([memo('wu', 'hostile'), memo('shu', 'friendly'), memo('a', 'moving'), memo('b', 'hostile', false), memo('c', 'hostile', true, 4), memo('d', 'quiet')]);
        assert.equals('{"wu":"hostile","shu":"friendly"}', JSON.stringify(intelEchoes(map, 5)));
        assert.equals(0, Object.keys(intelEchoes(map, 6)).length);
    });

    suite.test('預設關', () => {
        assert.isFalse(intelEchoFlagged(false, '?intelEcho=1'));
        assert.isFalse(intelEchoFlagged(true, '?intelForecast=1'));
        assert.isTrue(intelEchoFlagged(true, '?intelEcho=1'));
    });

    suite.test('外交頁：有標記時各尺寸版面檢查', () => {
        const nations = createRivalWorld().nations;
        const marks = Object.fromEntries(nations.map((n) => [n.id, '有敵意']));
        const state = { nations, leader: (id: string) => ({ id: NATION_DEFS.find((d) => d.id === id)!.leaderId, name: '孫權' }), selected: 'wu', scroll: 0, gold: 3200, season: 4, wanted: null, note: '', marks };
        const bad: string[] = [];
        for (const size of UX_TEST_SIZES) {
            const board = diplomacyBoard(size.w, size.h, state, rivalText(), size.insets);
            assert.isTrue(board.items.some((d) => d.k === 'text' && d.text === '有敵意'));
            bad.push(...checkUxScreen(size, board.frame, board.items));
        }
        assert.equals('', bad.join('\n'));
    });
    return suite;
}
