/**
 * LifeShopEntryKinds — 店門頁「直接大按鈕」或「舊對話框」逐店判斷（用真實設定檔）
 *
 * 範圍：life-proto-street 的 17 個市井大街場景，各測店裡有人／沒人兩種。
 * 規則：入口 3 顆以上（額外入口 extra）→ legacy；有入口或有美術 → direct。
 * 場景端的按鈕順序由 LifeProtoScene.shopEntryButtons 組出，與純函式用同一組 id；
 * 這裡用原始碼守衛確認兩邊 id 一致（場景本身跑不起來，所以不做行為測試）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { shopEntryItems, shopRosterRoute, type ShopEntryItem, type ShopRosterRoute } from '../assets/scripts/ui/life/LifeShopEntryKinds';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const VENUES: string[] = JSON.parse(read('assets/resources/data/life-proto-street.json')).venues;
const SPOTS: { sceneId: string; skillId: string }[] = JSON.parse(read('assets/resources/data/life-practice-hotspots.json')).hotspots;

/** 每家店實際的判斷：（有人，有美術）→ 路線與入口 id */
function routeOf(venue: string, person: boolean): { route: ShopRosterRoute; items: ShopEntryItem[] | null } {
    const hasArt = fs.existsSync(path.join(ROOT, 'assets/resources/life/scenes', venue + '.png'));
    const spots = SPOTS.filter((h) => h.sceneId === venue && h.skillId !== 'tofu').length;
    const items = shopEntryItems({ venueId: venue, hasPerson: person, hasArt, practiceSpots: spots });
    return { route: shopRosterRoute(items, hasArt), items };
}

/** 對照表（真實設定檔跑出來的結果）：店 → [有人路線, 沒人路線] */
const EXPECT: Record<string, [ShopRosterRoute, ShopRosterRoute]> = {
    mkt_street: ['direct', 'direct'],
    mkt_inn: ['direct', 'direct'],
    mkt_tavern: ['direct', 'direct'],
    mkt_theater: ['direct', 'direct'],
    mkt_teahouse: ['direct', 'direct'],
    mkt_tailor: ['direct', 'direct'],
    mkt_smithy: ['direct', 'direct'],
    mkt_carpenter: ['direct', 'direct'],
    mkt_grocery: ['legacy', 'legacy'], // 出售、看市集 + 練習點（真實資料）即 3 顆額外入口
    mkt_pharmacy: ['direct', 'direct'],
    mkt_clinic: ['direct', 'direct'],
    mkt_pawn: ['direct', 'direct'],
    mkt_bookshop: ['direct', 'direct'],
    mkt_guild: ['direct', 'direct'],
    mkt_match: ['direct', 'direct'],
    mkt_gamble: ['direct', 'direct'],
    mkt_bath: ['direct', 'direct'],
};

export function createLifeShopEntryKindsSuite(): TestSuite {
    const suite = new TestSuite('LifeShopEntryKinds（店門直接頁 vs 舊對話框，真實設定檔）');

    suite.test('17 家市井大街店逐店路線符合對照表（有人／沒人）', () => {
        assert.equals(17, VENUES.length, '市井大街應為 17 家');
        const bad: string[] = [];
        for (const v of VENUES) {
            const exp = EXPECT[v];
            if (!exp) { bad.push(`${v} 不在對照表`); continue; }
            const p = routeOf(v, true).route;
            const e = routeOf(v, false).route;
            if (p !== exp[0]) bad.push(`${v} 有人應 ${exp[0]} 實際 ${p}`);
            if (e !== exp[1]) bad.push(`${v} 沒人應 ${exp[1]} 實際 ${e}`);
        }
        assert.equals('', bad.join(' | '));
    });

    suite.test('鐵匠鋪（mkt_smithy）兩種情況都是直接頁，且有玩一次與進店看看兩顆大按鈕', () => {
        for (const person of [true, false]) {
            const { route, items } = routeOf('mkt_smithy', person);
            assert.equals('direct', route, `有人=${person}`);
            const ids = (items ?? []).map((i) => i.id);
            assert.isTrue(ids.indexOf('play') >= 0 && ids.indexOf('look') >= 0, `有人=${person} 應有 play 與 look：${ids.join(',')}`);
        }
    });

    suite.test('額外入口 3 顆以上維持舊對話框；0～2 顆直接頁；沒有入口且沒美術 → 舊流程', () => {
        const mk = (kinds: ShopEntryItem['kind'][]): ShopEntryItem[] => kinds.map((k, i) => ({ id: `x${i}`, kind: k }));
        assert.equals('legacy', shopRosterRoute(mk(['play', 'extra', 'extra', 'extra']), true), '3 顆 extra → 舊');
        assert.equals('direct', shopRosterRoute(mk(['play', 'extra', 'extra']), true), '2 顆 extra → 直接');
        assert.equals('direct', shopRosterRoute(mk(['look']), true), '只有看看 → 直接');
        assert.equals('direct', shopRosterRoute(null, true), '無入口清單但有美術 → 直接（進去）');
        assert.equals('legacy', shopRosterRoute(null, false), '無入口清單也無美術 → 舊');
    });

    suite.test('店裡有沒有人會切換路線的店：真實資料下沒有任何一家因人數切換', () => {
        const switching = VENUES.filter((v) => routeOf(v, true).route !== routeOf(v, false).route);
        assert.equals('', switching.join(','), '沒有店因有人／沒人切換路線');
    });

    suite.test('接線守衛：LifeProtoScene 呼叫純函式，且兩邊的入口 id 一致', () => {
        const ps = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
        assert.isTrue(ps.indexOf("import { shopEntryFlags, shopEntryItems, shopRosterRoute, type ShopRosterRoute } from '../LifeShopEntryKinds';") >= 0 ||
            ps.indexOf("from '../LifeShopEntryKinds';") >= 0, '場景 import 純函式');
        assert.isTrue(ps.indexOf('const items = shopEntryItems({ venueId, hasPerson: !!person, hasArt, practiceSpots: spots.length });') >= 0, 'shopEntryButtons 用 shopEntryItems');
        assert.isTrue(ps.indexOf('return shopRosterRoute(items, hasArt);') >= 0, '路線用 shopRosterRoute');
        assert.isTrue(ps.indexOf('console.warn(`[shopEntry] ${venueId} 按鈕與入口清單不一致`);') >= 0, '按鈕與清單不一致會回報');
        const kinds = read('assets/scripts/ui/life/LifeShopEntryKinds.ts');
        for (const id of ['consume', 'cooking', 'story_listen', 'story_enter', 'work_labor', 'work_play', 'trade_shop', 'trade_talk', 'bank_exchange', 'bank_talk', 'market_sell', 'listing_board', 'horse_market', 'stable', 'play', 'look']) {
            assert.isTrue(ps.indexOf(`'${id}'`) >= 0 && kinds.indexOf(`'${id}'`) >= 0, `id ${id} 兩邊都要有`);
        }
    });

    return suite;
}
