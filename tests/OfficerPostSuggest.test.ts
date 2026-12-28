/**
 * OfficerPostSuggest — 各城太守／郡丞／都尉建議人選（純函式）的 headless 測試
 *
 * 鎖住：能力用內政產出公式、只派可任職者、一人一職、首都與城級優先、同分取 id、人手不足留空並給原因、
 * 結果與輸入順序無關（確定性）、zhTW 後備字。
 */
import { assert, TestSuite } from './TestRunner';
import {
    officerPostBlockReason,
    officerPostCityOrder,
    officerPostGeneralOf,
    officerPostScoreOf,
    suggestOfficerPosts,
    type OfficerPostCity,
    type OfficerPostGeneral,
} from '../assets/scripts/core/systems/OfficerPostSuggest';
import type { ZhTr } from '../assets/scripts/shared/ZhTr';

const stats = (str: number, int: number, pol: number, cha: number) => ({ str, int, pol, cha });

const general = (id: string, s: { str: number; int: number; pol: number; cha: number }, extra: Partial<OfficerPostGeneral> = {}): OfficerPostGeneral => ({
    id,
    name: `武將${id}`,
    status: 'Active',
    stats: s,
    unavailable: null,
    governorBlocked: false,
    ...extra,
});

const city = (cityId: string, tier: string, capital = false, name?: string): OfficerPostCity => ({
    cityId,
    tier,
    capital,
    specialties: [],
    terrainSkin: 'loess_north',
    name,
});

export function createOfficerPostSuggestSuite(): TestSuite {
    const suite = new TestSuite('OfficerPostSuggest (太守／郡丞／都尉建議 純函式)');

    suite.test('能力分數照內政產出公式：太守＝農耕(pol×2)＋商務(cha×3)，郡丞＝外交＋偵查，都尉＝軍備(str×2)', () => {
        const s = stats(10, 20, 30, 40);
        // 農耕 100+2*30=160，商務 50+3*40=170
        assert.equals(330, officerPostScoreOf('governor', s));
        // 外交 base 20 + int×1 + cha×1 = 80；偵查 base 30 + int×2 = 70
        assert.equals(150, officerPostScoreOf('assistant', s));
        // 軍備 80+2*10 = 100
        assert.equals(100, officerPostScoreOf('commander', s));
    });

    suite.test('不能任職：status 非 Active（Training／Retired／Dead）或宿主標 unavailable 都排除', () => {
        assert.equals('Retired', officerPostBlockReason('governor', general('a', stats(1, 1, 1, 1), { status: 'Retired' })) ?? '');
        assert.equals('wounded', officerPostBlockReason('commander', general('b', stats(1, 1, 1, 1), { unavailable: 'wounded' })) ?? '');
        assert.isTrue(officerPostBlockReason('assistant', general('c', stats(1, 1, 1, 1))) === null);
    });

    suite.test('governorBlocked 只擋太守，不擋郡丞與都尉', () => {
        const blocked = general('x', stats(1, 1, 1, 1), { governorBlocked: true });
        assert.equals('occupied', officerPostBlockReason('governor', blocked) ?? '');
        assert.isTrue(officerPostBlockReason('assistant', blocked) === null);
        assert.isTrue(officerPostBlockReason('commander', blocked) === null);
    });

    suite.test('首都先填：首都排在城級較高的非首都城之前，同級依 cityId', () => {
        const order = officerPostCityOrder([city('ye', 'famous'), city('bb', 'small'), city('aa', 'small'), city('zz', 'small', true)]);
        assert.equals('zz', order[0].cityId);
        assert.equals('ye', order[1].cityId);
        assert.equals('aa', order[2].cityId);
        assert.equals('bb', order[3].cityId);
    });

    suite.test('一人一職：同一武將不會出現在兩個職位或兩座城', () => {
        const cities = [city('c1', 'famous', true), city('c2', 'mid')];
        const pool = [
            general('g1', stats(90, 90, 90, 90)),
            general('g2', stats(80, 80, 80, 80)),
            general('g3', stats(70, 70, 70, 70)),
            general('g4', stats(60, 60, 60, 60)),
            general('g5', stats(50, 50, 50, 50)),
            general('g6', stats(40, 40, 40, 40)),
        ];
        const result = suggestOfficerPosts(cities, pool);
        const ids = result.slots.map((s) => s.generalId).filter((id): id is string => id !== null);
        assert.equals(6, ids.length);
        assert.equals(6, ids.filter((id, i) => ids.indexOf(id) === i).length);
    });

    suite.test('分數最高者任太守；同分取 id 較小者（與輸入順序無關）', () => {
        const same = stats(50, 50, 50, 50);
        const pool = [general('b', same), general('a', same), general('c', stats(1, 1, 1, 1))];
        const forward = suggestOfficerPosts([city('c1', 'famous', true)], pool);
        const backward = suggestOfficerPosts([city('c1', 'famous', true)], pool.slice().reverse());
        assert.equals('a', forward.slots[0].generalId ?? '');
        assert.equals(JSON.stringify(forward), JSON.stringify(backward));
    });

    suite.test('人手不足：留空的職位 generalId 為 null，reason 說明缺的是哪座城哪個職位', () => {
        const result = suggestOfficerPosts([city('c1', 'famous', true, '洛陽')], [general('only', stats(50, 50, 50, 50))]);
        assert.equals(3, result.slots.length);
        assert.equals('only', result.slots[0].generalId ?? '');
        assert.isTrue(result.slots[1].generalId === null);
        assert.isTrue(result.slots[2].generalId === null);
        assert.isTrue(result.slots[2].reason.indexOf('洛陽') >= 0 && result.slots[2].reason.indexOf('都尉') >= 0);
    });

    suite.test('不可派的武將列入 excluded，且不會被派出', () => {
        const pool = [
            general('ok', stats(10, 10, 10, 10)),
            general('dead', stats(99, 99, 99, 99), { status: 'Dead' }),
            general('hurt', stats(98, 98, 98, 98), { unavailable: 'captive' }),
        ];
        const result = suggestOfficerPosts([city('c1', 'famous', true)], pool);
        assert.equals('ok', result.slots[0].generalId ?? '');
        assert.equals(2, result.excluded.length);
        assert.equals('dead', result.excluded[0].generalId);
        assert.equals('Dead', result.excluded[0].why);
        assert.equals('captive', result.excluded[1].why);
    });

    suite.test('太守被擋時，同一人仍可任郡丞或都尉', () => {
        const pool = [general('blocked', stats(90, 90, 90, 90), { governorBlocked: true }), general('free', stats(10, 10, 10, 10))];
        const result = suggestOfficerPosts([city('c1', 'famous', true)], pool);
        assert.equals('free', result.slots[0].generalId ?? '');
        assert.equals('blocked', result.slots[1].generalId ?? '');
    });

    suite.test('zhTW 後備字：有 tr 時走鍵並帶參數；無翻譯時退回繁中原文', () => {
        const seen: string[] = [];
        const tr: ZhTr = (key, zhTW, ...args) => {
            seen.push(key);
            return zhTW.split('{0}').join(args[0] ?? '').split('{1}').join(args[1] ?? '');
        };
        const result = suggestOfficerPosts([city('c1', 'famous', true, '洛陽')], [general('g', stats(1, 1, 1, 1), { name: '甲' })], tr);
        assert.isTrue(seen.indexOf('ui.officer_post.reason.governor') >= 0);
        assert.equals('甲的內政產出（農耕、商務）在可派武將中最高，適合擔任洛陽太守。', result.slots[0].reason);
        const plain = suggestOfficerPosts([city('c1', 'famous', true, '洛陽')], []);
        assert.equals('洛陽太守暫缺：沒有可派且尚未任職的武將。', plain.slots[0].reason);
    });

    suite.test('城級：famous 先於 small（非首都）；不認得的城級排最後', () => {
        const order = officerPostCityOrder([city('s', 'small'), city('f', 'famous'), city('u', 'unknown-tier')]);
        assert.equals('f', order[0].cityId);
        assert.equals('s', order[1].cityId);
        assert.equals('u', order[2].cityId);
    });

    suite.test('武將由 generals.json 紀錄建立時，屬性欄位對應 str/int/pol/cha', () => {
        const g = officerPostGeneralOf({ id: 'cao-cao', name: '曹操', status: 'Active', str: 82, int: 96, pol: 98, cha: 95 });
        assert.equals(98, g.stats.pol);
        assert.equals(95, g.stats.cha);
        assert.isTrue(g.unavailable === null);
    });

    return suite;
}
