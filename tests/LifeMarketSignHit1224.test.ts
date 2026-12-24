/** LifeMarketSignHit1224 — 市井地圖店名牌點擊區互不重疊，點牌子任何位置都進自己那家。 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { shopAt, signHitBox } from '../assets/scripts/ui/life/LifeMarketMapModel';
import type { MarketMapFile, MarketShop } from '../assets/scripts/ui/life/LifeMarketMapModel';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (f: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

export function createLifeMarketSignHit1224Suite(): TestSuite {
    const suite = new TestSuite('LifeMarketSignHit1224', 1);
    const market = readJson('life-market-map.json') as MarketMapFile;
    const cam = { k: 1, x: 0, y: 0 };

    for (const city of ['jianye', 'luoyang', 'xuchang']) {
        const spots = (readJson(`life-city-map.${city}.json`) as { spots: Array<{ id: string; name: string; status?: string }> }).spots;
        const textOf = (s: MarketShop): string => {
            const spot = spots.find((v) => v.id === s.spot);
            return spot ? (spot.status === 'preparing' ? `${spot.name}・籌備中` : spot.name) : '';
        };
        const named = market.shops.filter((s) => textOf(s) !== '');

        suite.test(`${city}：店名牌點擊區不重疊`, () => {
            assert.isTrue(named.length > 20, '店名讀取失敗');
            const boxes = named.map((s) => ({ id: s.id, ...signHitBox(s, textOf(s)) }));
            for (let i = 0; i < boxes.length; i++) {
                for (let j = i + 1; j < boxes.length; j++) {
                    const a = boxes[i];
                    const b = boxes[j];
                    assert.isFalse(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${a.id} 與 ${b.id} 重疊`);
                }
            }
        });

        suite.test(`${city}：點牌子中心與左右邊都進自己那家`, () => {
            for (const s of named) {
                const b = signHitBox(s, textOf(s));
                for (const x of [b.x + 1, b.x + b.w / 2, b.x + b.w - 1]) {
                    assert.equals(shopAt(market.shops, cam, x, s.label[1], textOf)?.id, s.id, `${s.id} x=${x}`);
                }
            }
        });
    }
    return suite;
}
