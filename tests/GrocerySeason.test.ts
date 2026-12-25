/** 雜貨鋪季節要跟遊戲季節一致（雲端抓蟲 M5：曾傳 currentSeason 1～4，四季整個差一季） */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { parseGroceryShopConfig } from '../assets/scripts/core/economy/GroceryShopModel';
import { grocerySeasonOf, seasonIndexOf, stockForSeason } from '../assets/scripts/core/economy/GroceryStock';
import { GameClock } from '../assets/scripts/core/systems/GameClock';

const ROOT = path.join(__dirname, '..');

export function createGrocerySeasonSuite(): TestSuite {
    const suite = new TestSuite('GrocerySeason（雜貨鋪季節對齊遊戲時鐘）');
    suite.test('連走 8 季：雜貨鋪季位＝遊戲季節（春 0…冬 3），只上架當季限定品，隔年季序不同', () => {
        const cfg = parseGroceryShopConfig(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/grocery-shop.json'), 'utf8')));
        const clock = new GameClock();
        const seen: number[] = [];
        for (let i = 0; i < 8; i++) {
            const season = grocerySeasonOf(clock.state);
            const index = clock.state.currentSeason - 1;
            assert.equals(index, seasonIndexOf(season));
            const stock = stockForSeason(cfg, season);
            for (const item of cfg.items.filter((x) => x.seasons && x.seasons.length > 0)) {
                assert.equals(item.seasons!.indexOf(index) >= 0, stock.indexOf(item.itemId) >= 0, `${item.itemId} 第 ${i + 1} 季`);
            }
            seen.push(season);
            clock.advanceSeason();
        }
        assert.equals(8, new Set(seen).size);
    });
    suite.test('生活圈的雜貨鋪用同一個季序', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('season: () => grocerySeasonOf(svc.session.gameTime)') >= 0);
    });
    return suite;
}
