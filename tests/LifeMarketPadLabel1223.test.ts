/**
 * LifeMarketPadLabel1223.test.ts — 市井區地圖：工坊／織坊／小吃攤的店名牌在建築上方；底部留一個找人鈕高的捲動範圍（純邏輯）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { clampCam, signBox, startCam } from '../assets/scripts/ui/life/LifeMarketMapModel';
import type { MapCam, MapSize, MarketMapFile, MarketShop } from '../assets/scripts/ui/life/LifeMarketMapModel';
import { findButtonSize } from '../assets/scripts/ui/life/LifeFindButtonLayout';

const ROOT = path.join(__dirname, '..');
const MARKET = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'life-market-map.json'), 'utf8')) as MarketMapFile;
const MAP: MapSize = { w: MARKET.width, h: MARKET.height };
const PANEL_SRC = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeCityMapPanel.ts'), 'utf8');
const VIEW_SRC = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeMarketMapView.ts'), 'utf8');

function shop(id: string): MarketShop {
    const s = MARKET.shops.find((v) => v.id === id);
    if (!s) throw new Error(`找不到店 ${id}`);
    return s;
}

export function createLifeMarketPadLabel1223Suite(): TestSuite {
    const suite = new TestSuite('LifeMarketPadLabel1223', 1);

    suite.test('工坊、織坊的店名牌底緣在建築頂之上（不再壓在屋頂上）', () => {
        for (const id of ['workshop', 'loom']) {
            const s = shop(id);
            const roof = s.base + s.h;
            const box = signBox(s, '標籤', MAP);
            assert.isTrue(box.y >= roof, `${id}：店名牌底 ${box.y} 低於屋頂 ${roof}`);
            assert.isTrue(box.y + box.h <= MARKET.height, `${id}：店名牌超出地圖上緣`);
        }
    });

    suite.test('工坊、織坊的店名牌不超過建築頂太多（約一個字高）', () => {
        for (const id of ['workshop', 'loom']) {
            const s = shop(id);
            const box = signBox(s, '標籤', MAP);
            assert.isTrue(box.y - (s.base + s.h) <= 24, `${id}：店名牌離屋頂太遠`);
        }
    });

    suite.test('底部留白：開場鏡頭不變，往上推最多推一個找人鈕高（橫、直兩種畫面）', () => {
        const views: MapSize[] = [{ w: 1280, h: 800 }, { w: 720, h: 1100 }];
        for (const v of views) {
            const btn = findButtonSize(v.w, v.h).h;
            const padded: MapSize = { w: v.w, h: v.h, padBottom: btn };
            const base = startCam(v, MAP);
            assert.isTrue(Math.abs(base.y - startCam(padded, MAP).y) < 1e-6, '開場鏡頭不應因為底部留白而改變');
            const far: MapCam = clampCam({ k: base.k, x: 0, y: 99999 }, padded, MAP);
            assert.isTrue(Math.abs(far.y - btn) < 1e-6, `往上推的上限應是找人鈕高 ${btn}，實際 ${far.y}`);
            const without: MapCam = clampCam({ k: base.k, x: 0, y: 99999 }, v, MAP);
            assert.isTrue(Math.abs(without.y) < 1e-6, '沒有底部留白時上限仍是 0');
        }
    });

    suite.test('底部留白的下限不變：地圖頂端不會被拉出畫面外', () => {
        const v: MapSize = { w: 1280, h: 800, padBottom: 113 };
        const k = Math.max(v.w / MAP.w, v.h / MAP.h);
        const low = clampCam({ k, x: 0, y: -99999 }, v, MAP);
        assert.isTrue(Math.abs(low.y - (v.h - MAP.h * low.k)) < 1e-6, '下限應讓地圖頂端貼齊畫面頂端');
    });

    suite.test('市井區地圖把找人鈕高當作底部留白傳進去', () => {
        assert.contains(PANEL_SRC, 'const padBottom = findButtonSize(w, h).h;');
        assert.contains(PANEL_SRC, 'cam: this.marketCam, padBottom');
        assert.contains(VIEW_SRC, 'padBottom: at.padBottom ?? 0');
    });

    return suite;
}
