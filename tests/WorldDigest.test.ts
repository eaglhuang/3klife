/**
 * WorldDigest.test.ts — 大廳天下大勢清單（預覽）的開關與內容：預設關、列出日報存著的本季全部事件、未成年當家不列結親與選美。
 */
import { assert, TestSuite } from './TestRunner';
import { worldDigestOn, worldDigestRows } from '../assets/scripts/ui/core/WorldDigestModel';
import type { WorldNewsState } from '../assets/scripts/core/systems/DailyWorldNews';

const source = (id: string, headlineKey: string, involvesPlayer = false) => ({ id, group: 'world', headlineKey, message: id, involvesPlayer });
const STATE: WorldNewsState = {
    season: 3,
    cursor: 2,
    events: [
        source('a', 'test.world.a', true),
        source('b', 'test.world.b'),
        source('c', 'world.event.marriage_player_offer.none', true),
        source('d', 'lordMarriage.none'),
        source('e', 'beautycontest.none'),
    ],
};

export function createWorldDigestSuite(): TestSuite {
    const suite = new TestSuite('WorldDigest (本季天下大勢清單)');

    suite.test('預設關；只認 worldDigest=1；測試環境非預覽模式讀不到網址', () => {
        assert.isFalse(worldDigestOn(), '沒開預覽');
        assert.isFalse(worldDigestOn(''));
        assert.isFalse(worldDigestOn('?worldDigest=0'));
        assert.isTrue(worldDigestOn('?a=1&worldDigest=1'));
    });

    suite.test('成年當家：全部列出，不受日報每天兩則與游標影響', () => {
        const rows = worldDigestRows(STATE, 'zh-TW', true);
        assert.equals('a,b,c,d,e', rows.map((r) => r.text).join(','));
        assert.equals(2, rows.filter((r) => r.mine).length);
    });

    suite.test('未成年當家：結親與選美類不列', () => {
        assert.equals('a,b', worldDigestRows(STATE, 'zh-TW', false).map((r) => r.text).join(','));
    });

    suite.test('沒有本季資料回空清單', () => {
        assert.equals(0, worldDigestRows(undefined, 'zh-TW', true).length);
    });

    return suite;
}
