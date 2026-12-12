/**
 * AcademyCanteenMenu 單元測試：學府四季食堂（純函式，未接畫面）。
 * 1. 每季剛好 6 道料理，每道 id 全域唯一、效果只能是 energy 或 mood、數值為小正整數（<= 3）
 * 2. 同季節＋同種子結果確定（重複呼叫一致）
 * 3. 推薦結果一定來自該季節的料理表，且不會跨季
 * 4. 種子涵蓋 0..63 時，六道料理都會被挑到（分布不會卡在單一道）
 * 5. 季節不合法、種子非有限數一律丟錯
 * 6. 料理表格式錯誤（缺 i18n 鍵、數值不合法、季節沒有料理）直接丟錯
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import menuJson from '../assets/resources/data/academy-canteen-menu.json';
import canteenEn from '../assets/resources/i18n/parts/CANTEEN.en.json';
import canteenZhTW from '../assets/resources/i18n/parts/CANTEEN.zh-TW.json';
import {
    CANTEEN_SEASONS,
    CanteenSeason,
    CanteenMenuData,
    listCanteenDishes,
    parseCanteenMenu,
    recommendCanteenDish,
} from '../assets/scripts/core/systems/nurture/AcademyCanteenMenu';

function cloneMenu(): CanteenMenuData {
    return JSON.parse(JSON.stringify(menuJson)) as CanteenMenuData;
}

export function createAcademyCanteenMenuSuite(): TestSuite {
    const suite = new TestSuite('AcademyCanteenMenu');

    suite.test('每季 6 道料理，id 全域唯一，效果與數值合法', () => {
        const seen = new Set<string>();
        for (const season of CANTEEN_SEASONS) {
            const dishes = listCanteenDishes(season);
            assert.equals(6, dishes.length, `${season} 應有 6 道`);
            for (const d of dishes) {
                assert.isTrue(!seen.has(d.id), `id 重複：${d.id}`);
                seen.add(d.id);
                assert.equals(season, d.season, `${d.id} 季節欄位錯`);
                assert.isTrue(d.effect.stat === 'energy' || d.effect.stat === 'mood', `${d.id} 效果錯`);
                assert.isTrue(Number.isInteger(d.effect.amount) && d.effect.amount >= 1 && d.effect.amount <= 3, `${d.id} 數值不是小正整數`);
                assert.contains(d.nameKey, 'ui.academy.canteen.dish.', `${d.id} nameKey 前綴錯`);
                assert.contains(d.quipKey, 'ui.academy.canteen.dish.', `${d.id} quipKey 前綴錯`);
            }
        }
        assert.equals(24, seen.size, '總共應 24 道');
    });

    suite.test('每季精力與心情各 3 道（新增菜不打破平衡）', () => {
        for (const season of CANTEEN_SEASONS) {
            const dishes = listCanteenDishes(season);
            const energy = dishes.filter((d) => d.effect.stat === 'energy').length;
            const mood = dishes.filter((d) => d.effect.stat === 'mood').length;
            assert.equals(3, energy, `${season} 精力菜應有 3 道`);
            assert.equals(3, mood, `${season} 心情菜應有 3 道`);
        }
    });

    suite.test('同季節＋同種子結果確定', () => {
        for (const season of CANTEEN_SEASONS) {
            for (const seed of [0, 1, 42, 20261212, -7]) {
                const a = recommendCanteenDish(season, seed);
                const b = recommendCanteenDish(season, seed);
                assert.equals(a.id, b.id, `${season}/${seed} 應一致`);
            }
        }
    });

    suite.test('推薦結果一定來自同季節料理表', () => {
        for (const season of CANTEEN_SEASONS) {
            const ids = listCanteenDishes(season).map((d) => d.id);
            for (let seed = 0; seed < 50; seed++) {
                const pick = recommendCanteenDish(season, seed);
                assert.isTrue(ids.indexOf(pick.id) >= 0, `${season}/${seed} 跨季：${pick.id}`);
                assert.equals(season, pick.season, `${season}/${seed} 季節欄位錯`);
            }
        }
    });

    suite.test('種子 0..63 時六道料理都會被挑到', () => {
        for (const season of CANTEEN_SEASONS) {
            const hit = new Set<string>();
            for (let seed = 0; seed < 64; seed++) hit.add(recommendCanteenDish(season, seed).id);
            assert.equals(6, hit.size, `${season} 只挑到 ${hit.size} 道`);
        }
    });

    suite.test('季節不合法或種子無效一律丟錯', () => {
        assert.throws(() => recommendCanteenDish('rainy' as CanteenSeason, 1), '未知季節應丟錯');
        assert.throws(() => listCanteenDishes('' as CanteenSeason), '空季節應丟錯');
        assert.throws(() => recommendCanteenDish('spring', NaN), 'NaN 種子應丟錯');
        assert.throws(() => recommendCanteenDish('spring', Infinity), 'Infinity 種子應丟錯');
    });

    suite.test('料理表格式錯誤直接丟錯', () => {
        const missingSeason = cloneMenu();
        delete (missingSeason.seasons as Record<string, unknown>)['winter'];
        assert.throws(() => parseCanteenMenu(missingSeason), '缺季節應丟錯');

        const badAmount = cloneMenu();
        (badAmount.seasons['spring'][0] as { effect: { amount: number } }).effect.amount = 1.5;
        assert.throws(() => parseCanteenMenu(badAmount), '非整數數值應丟錯');

        const badStat = cloneMenu();
        (badStat.seasons['summer'][0] as { effect: { stat: string } }).effect.stat = 'hp';
        assert.throws(() => parseCanteenMenu(badStat), '未知效果應丟錯');

        const noKey = cloneMenu();
        delete (noKey.seasons['autumn'][1] as { quipKey?: string }).quipKey;
        assert.throws(() => parseCanteenMenu(noKey), '缺 quipKey 應丟錯');
    });

    suite.test('英文短名不超過 zh-TW 1.8 倍（以 code point 計，#4141 留下的四個例外已縮短）', () => {
        const shortNames = [
            'ui.academy.canteen.dish.spring_strawberry_jelly.name',
            'ui.academy.canteen.dish.summer_bingfen.name',
            'ui.academy.canteen.dish.autumn_chestnut_porridge.name',
            'ui.academy.canteen.dish.autumn_persimmon_cake.name',
        ];
        const en = canteenEn as unknown as Record<string, string>;
        const zh = canteenZhTW as unknown as Record<string, string>;
        for (const k of shortNames) {
            const limit = Math.floor([...zh[k]].length * 1.8);
            const len = [...en[k]].length;
            assert.isTrue(len <= limit, `${k} 英文 ${len} 字元，上限 ${limit}`);
        }
    });

    suite.test('CANTEEN 語系檔與料理表鍵值一一對應（zh-TW／zh-CN／ja）', () => {
        const keys: string[] = [];
        for (const season of CANTEEN_SEASONS) {
            for (const d of listCanteenDishes(season)) keys.push(d.nameKey, d.quipKey);
        }
        for (const loc of ['zh-TW', 'zh-CN', 'ja']) {
            const file = path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'parts', `CANTEEN.${loc}.json`);
            const table = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
            for (const k of keys) {
                assert.isTrue(typeof table[k] === 'string' && table[k].length > 0, `${loc} 缺鍵 ${k}`);
            }
            assert.equals(keys.length, Object.keys(table).length, `${loc} 鍵數應與料理表相同`);
        }
    });

    return suite;
}
