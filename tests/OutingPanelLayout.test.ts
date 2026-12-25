/**
 * OutingPanelLayout.test.ts — 直版 412x892、橫版 892x412 的面板版面，以及目的地輪替
 */
import { outingPanelLayout, OUTING_BODY_SIZE, type OutingScreenPx } from '../assets/scripts/core/outing/OutingPanelLayout';
import { OUTING_PLACES, outingPlaceAt } from '../assets/scripts/core/outing/OutingPlaces';
import { assert, TestSuite } from './TestRunner';

const screenOf = (w: number, h: number): OutingScreenPx => ({ w, h, safeTop: 0, safeBottom: 0, safeLeft: 0, safeRight: 0 });
const body = '巡視麥田時兩名看守倚著草垛打瞌睡，腦袋一點一點，旁邊麻雀滿地跳。\n天氣：晴';
const card = { body, hasImage: true, hasTeam: true, hasRoute: false, rowHeights: [76, 76, 56, 56] };
const board = { body, hasImage: false, hasTeam: false, hasRoute: false, rowHeights: [76, 76, 76, 76, 76, 76] };

export function createOutingPanelLayoutSuite(): TestSuite {
    const suite = new TestSuite('OutingPanelLayout (出巡面板版面)');

    suite.test('直版 412x892：寬約 92%、內文至少 14px、不超高', () => {
        for (const c of [card, board]) {
            const L = outingPanelLayout(screenOf(412, 892), c);
            assert.isTrue(Math.abs(L.width * L.k / 412 - 0.92) < 0.01);
            assert.isTrue(OUTING_BODY_SIZE * L.k >= 13.99);
            assert.isTrue(L.height * L.k <= 892);
        }
    });

    suite.test('橫版 892x412 含安全區：雙欄、內文至少 12px、不超寬高', () => {
        const s = { ...screenOf(892, 412), safeLeft: 44, safeRight: 44, safeBottom: 0 };
        for (const c of [card, board]) {
            const L = outingPanelLayout(s, c);
            assert.isTrue(L.twoColumns);
            assert.isTrue(OUTING_BODY_SIZE * L.k >= 11.99);
            assert.isTrue(L.height * L.k <= 412);
            assert.isTrue(L.width * L.k <= 892 - 88);
        }
    });

    suite.test('4 列任務板：相鄰兩季走遍 6 個地點', () => {
        for (let season = 0; season < 6; season++) {
            const seen = new Set<string>();
            for (const s of [season, season + 1]) for (let i = 0; i < 4; i++) seen.add(outingPlaceAt(i, 'season' + s));
            assert.equals(OUTING_PLACES.length, seen.size);
        }
    });

    return suite;
}
