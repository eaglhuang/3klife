/**
 * LifeDailyBoardModel.test.ts — 生活圈今日大街告示板的純邏輯測試
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    BOARD_MARKET_SCENE_ID, BOARD_MAX_LINES, BOARD_STREET_SCENE_ID, buildDailyBoard, buildMarketRows,
    riseRatio, seasonsUntilContest, topRisingGood,
} from '../assets/scripts/ui/life/LifeDailyBoardModel';
import type { BoardMarketRow, BoardTranslate, DailyBoardInput } from '../assets/scripts/ui/life/LifeDailyBoardModel';
import { parseGroceryShopConfig, EMPTY_GROCERY_MARKET } from '../assets/scripts/core/economy/GroceryShopModel';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import { isHoldSeason, nextHoldSeason } from '../assets/scripts/core/systems/world/BeautyContestSchedule';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));
const groceryCfg = parseGroceryShopConfig(read('grocery-shop.json'));
const seasonCfg = parseSeasonalPriceConfig(read('seasonal-price-drift.provisional.json'));

/** 測試用翻譯：把 key 與參數接成可讀字串，方便斷言 */
const t: BoardTranslate = (key, ...args) => [key, ...args].join('|');

function row(itemId: string, price: number, prevPrice: number | null): BoardMarketRow {
    return { itemId, nameKey: `k.${itemId}`, price, prevPrice };
}

function input(over: Partial<DailyBoardInput> = {}): DailyBoardInput {
    return { quarter: 1, slotSeq: 0, market: [], roster: [], ...over };
}

export function createLifeDailyBoardModelSuite(): TestSuite {
    const suite = new TestSuite('LifeDailyBoardModel');

    suite.test('日期：季度換算年與季節，時段換算本季第幾日', () => {
        const a = buildDailyBoard(input({ quarter: 1, slotSeq: 0 }), t);
        assert.equals(1, a.year);
        assert.equals(1, a.seasonNo);
        assert.equals(1, a.day);
        const b = buildDailyBoard(input({ quarter: 6, slotSeq: 8 }), t);
        assert.equals(2, b.year);
        assert.equals(2, b.seasonNo);
        assert.equals(2, b.day);
        assert.equals('life.board.date|2|life.panel.season.2|2', b.dateText);
    });

    suite.test('漲幅：比例正確；沒有上一季價或沒漲不算', () => {
        assert.equals(0.5, riseRatio(row('a', 15, 10)) as number);
        assert.isTrue(riseRatio(row('a', 15, null)) === null, '無上一季價不算漲');
        assert.isTrue(riseRatio(row('a', 10, 10)) === null, '持平不算漲');
        assert.isTrue(riseRatio(row('a', 8, 10)) === null, '跌不算漲');
    });

    suite.test('市集：挑漲幅最多的貨品，同漲幅取先出現者；全部沒漲回 null', () => {
        const rows = [row('a', 12, 10), row('b', 16, 10), row('c', 20, 10), row('d', 30, 25)];
        const top = topRisingGood(rows);
        assert.equals('c', top!.row.itemId, '漲 100% 的 c 應勝出');
        const tie = topRisingGood([row('x', 12, 10), row('y', 12, 10)]);
        assert.equals('x', tie!.row.itemId);
        assert.isTrue(topRisingGood([row('a', 9, 10)]) === null);
    });

    suite.test('市集條：有上漲時跳到雜貨鋪場景，文字帶漲幅百分比', () => {
        const v = buildDailyBoard(input({ market: [row('salt', 13, 10), row('oil', 9, 10)] }), t);
        const line = v.lines.find((l) => l.id === 'market');
        assert.isTrue(!!line, '應有市集條');
        assert.equals(BOARD_MARKET_SCENE_ID, line!.sceneId as string);
        assert.equals('life.board.market|k.salt|30', line!.text);
    });

    suite.test('市集條：沒有任何上漲就不產生', () => {
        const v = buildDailyBoard(input({ market: [row('salt', 9, 10)] }), t);
        assert.isTrue(!v.lines.some((l) => l.id === 'market'));
    });

    suite.test('大街名將：只計大街上的武將，跳到大街；大街沒人就不產生', () => {
        const v = buildDailyBoard(input({
            roster: [
                { name: '呂布', sceneId: BOARD_STREET_SCENE_ID },
                { name: '貂蟬', sceneId: 'mkt_teahouse' },
                { name: '關羽', sceneId: BOARD_STREET_SCENE_ID },
            ],
        }), t);
        const line = v.lines.find((l) => l.id === 'general');
        assert.equals('life.board.general|2|呂布', line!.text);
        assert.equals(BOARD_STREET_SCENE_ID, line!.sceneId as string);
        const none = buildDailyBoard(input({ roster: [{ name: '貂蟬', sceneId: 'mkt_teahouse' }] }), t);
        assert.isTrue(!none.lines.some((l) => l.id === 'general'));
    });

    suite.test('美女大會：倒數季數與排程一致，且不可跳', () => {
        const q = 1;
        assert.equals(nextHoldSeason(q) - q, seasonsUntilContest(q));
        const v = buildDailyBoard(input({ quarter: q }), t);
        const beauty = v.lines.find((l) => l.id === 'beauty');
        assert.isTrue(beauty !== undefined, '美女大會條一定有');
        assert.isTrue(beauty!.sceneId === null, '美女大會沒有對應面板，不可跳');
    });

    suite.test('美女大會：開辦季當季顯示「今季開辦」文案', () => {
        let hold = 1;
        while (!isHoldSeason(hold)) hold++;
        const v = buildDailyBoard(input({ quarter: hold }), t);
        const beauty = v.lines.find((l) => l.id === 'beauty');
        assert.equals('life.board.beauty_now', beauty!.text);
    });

    suite.test('告示板最多 BOARD_MAX_LINES 條，順序為市集、大街、美女大會', () => {
        const v = buildDailyBoard(input({
            market: [row('salt', 13, 10)],
            roster: [{ name: '呂布', sceneId: BOARD_STREET_SCENE_ID }],
        }), t);
        assert.equals(BOARD_MAX_LINES, 3);
        assert.lengthEquals(3, v.lines);
        assert.equals('market', v.lines[0].id);
        assert.equals('general', v.lines[1].id);
        assert.equals('beauty', v.lines[2].id);
    });

    suite.test('buildMarketRows：只含當季上架品項，價格為正整數，上一季價來自存檔', () => {
        const save = { ...EMPTY_GROCERY_MARKET, prevPrice: { salt: 8 } };
        const rows = buildMarketRows(groceryCfg, seasonCfg, save, 1);
        assert.isTrue(rows.length > 0, '春季應有上架品項');
        assert.isTrue(rows.length <= groceryCfg.items.length);
        for (const r of rows) {
            assert.isTrue(Number.isInteger(r.price) && r.price >= 1, `${r.itemId} 價格應為正整數`);
        }
        const salt = rows.find((r) => r.itemId === 'salt');
        if (salt) assert.equals(8, salt.prevPrice as number);
        const other = rows.find((r) => r.itemId !== 'salt');
        if (other) assert.isTrue(other.prevPrice === null, '沒有紀錄的品項上一季價為 null');
    });

    suite.test('文字 key 全部走 life.board.* 或既有 key，不寫死中文', () => {
        const v = buildDailyBoard(input({ market: [row('salt', 13, 10)], roster: [{ name: 'x', sceneId: BOARD_STREET_SCENE_ID }] }), t);
        for (const l of v.lines) assert.isTrue(l.text.startsWith('life.board.'), `${l.text} 應為 key`);
    });

    return suite;
}
