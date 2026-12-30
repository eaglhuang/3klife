/**
 * StreetCharPopupModel.test.ts — 街上點武將彈窗的純邏輯（生活台詞挑選、彈窗動作清單）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { CHAR_POPUP_ACTIONS, pickSoloLine, venueActionFor } from '../assets/scripts/ui/life/StreetCharPopupModel';
import type { SoloLine, VenueAction } from '../assets/scripts/ui/life/StreetCharPopupModel';

const LINES: SoloLine[] = [
    { id: 'a', key: 'k.a', zh: '甲' },
    { id: 'b', key: 'k.b', zh: '乙' },
    { id: 'c', key: 'k.c', zh: '丙' },
];

export function createStreetCharPopupSuite(): TestSuite {
    const suite = new TestSuite('StreetCharPopupModel 街上點武將彈窗');

    suite.test('空台詞表回傳 null', () => {
        assert.equals(null, pickSoloLine([], 1, null));
    });

    suite.test('只有一句時不管 lastId 都用那一句', () => {
        assert.equals('a', pickSoloLine([LINES[0]], 5, 'a')?.id as string);
    });

    suite.test('排除上一句，避免連續重複', () => {
        for (let seed = 0; seed < 30; seed++) {
            assert.equals(true, pickSoloLine(LINES, seed, 'a')?.id !== 'a');
        }
    });

    suite.test('同 seed 結果固定（可重現）', () => {
        assert.equals(pickSoloLine(LINES, 4, null)?.id as string, pickSoloLine(LINES, 4, null)?.id as string);
    });

    suite.test('負 seed 不會取到負索引', () => {
        assert.equals(true, pickSoloLine(LINES, -7, null) !== null);
    });

    suite.test('彈窗動作清單為打招呼、看看他在做什麼、依店面可做的事', () => {
        assert.equals('greet,look,do', CHAR_POPUP_ACTIONS.join(','));
    });

    const mk = (id: string): VenueAction => ({ key: `k.${id}`, zh: id, replies: [{ id: `${id}.r1`, key: `k.${id}.r1`, zh: id }] });
    const ACTS: Record<string, VenueAction> = { default: mk('default'), mkt_tavern: mk('tavern') };

    suite.test('依店面取可做的事：有專屬用專屬，沒列到用 default', () => {
        assert.equals('k.tavern', venueActionFor(ACTS, 'mkt_tavern')?.key as string);
        assert.equals('k.default', venueActionFor(ACTS, 'mkt_inn')?.key as string);
    });

    suite.test('沒有資料或沒有 default 時回 null（按鈕不顯示）', () => {
        assert.equals(null, venueActionFor(undefined, 'mkt_inn'));
        assert.equals(null, venueActionFor({ mkt_tavern: mk('tavern') }, 'mkt_inn'));
    });

    suite.test('資料檔每個場景的可做的事都有按鈕字與至少兩句回應', () => {
        const j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/street-char-popup.json'), 'utf8'));
        assert.equals(true, !!j.venueActions.default);
        for (const [v, a] of Object.entries(j.venueActions as Record<string, VenueAction>)) {
            assert.equals(true, a.zh.length > 0 && a.key === `life.street.act.${v}.label`);
            assert.equals(true, a.replies.length >= 2);
        }
    });

    return suite;
}
