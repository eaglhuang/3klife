/**
 * LifeMarketMapModel.test.ts — 市井區分區地圖的鏡頭與點選（純邏輯，只用公開方法）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { clampCam, shopAt, signAt, startCam, zoomAt } from '../assets/scripts/ui/life/LifeMarketMapModel';
import type { MapCam, MapSize, MarketMapFile } from '../assets/scripts/ui/life/LifeMarketMapModel';
import { spotsInZone } from '../assets/scripts/core/life/citymap/LifeCityZones';
import type { CityMapData } from '../assets/scripts/core/life/citymap/LifeCityMap';

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'assets', 'resources', 'data');
const MARKET_DIR = path.join(ROOT, 'assets', 'resources', 'life', 'market_map');
const MARKET = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-market-map.json'), 'utf8')) as MarketMapFile;
const CITY = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-city-map.luoyang.json'), 'utf8')) as CityMapData;
const MAP: MapSize = { w: MARKET.width, h: MARKET.height };
/** 畫面：橫式與直式 */
const VIEWS: { name: string; size: MapSize }[] = [
    { name: '橫 1280×626', size: { w: 1280, h: 626 } },
    { name: '直 720×1165', size: { w: 720, h: 1165 } },
];
const MAX_ZOOM = 2.2;
const LIMIT_BYTES = 3 * 1024 * 1024;

/** 固定種子的亂數（mulberry32） */
function rngOf(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 把鏡頭移到讓 (mx, my) 落在畫面中央附近（會被 clamp 修正） */
function camCentering(mx: number, my: number, k: number, view: MapSize): MapCam {
    return clampCam({ k, x: view.w / 2 - mx * k, y: view.h / 2 - my * k }, view, MAP);
}

function onScreen(cam: MapCam, mx: number, my: number, view: MapSize): boolean {
    const px = mx * cam.k + cam.x;
    const py = my * cam.k + cam.y;
    return px >= 0 && px <= view.w && py >= 0 && py <= view.h;
}

export function createLifeMarketMapModelSuite(): TestSuite {
    const suite = new TestSuite('LifeMarketMapModel');

    suite.test('按鈕清單能到的店一家不少：市井區的景點都對得到 shops，spot 不重複', () => {
        const want = spotsInZone(CITY, 'mkt').map((s) => s.id);
        const have = MARKET.shops.map((s) => s.spot).filter((s): s is string => s !== null);
        assert.equals(new Set(want).size, want.length, '市井區景點 id 重複');
        assert.equals(new Set(have).size, have.length, 'shops 的 spot 重複');
        const missing = want.filter((id) => !have.includes(id));
        assert.equals(0, missing.length, `市井區景點沒有店：${missing.join(',')}`);
        const extra = have.filter((id) => !want.includes(id));
        assert.equals(0, extra.length, `shops 的 spot 不在市井區：${extra.join(',')}`);
        assert.equals(want.length, have.length, '店數與景點數不同');
    });

    suite.test('每家有 spot 的店：橫直兩種畫面、開場與拉到最大兩種鏡頭下，看得到後點店名牌、點建築中央都回傳它', () => {
        for (const { name, size } of VIEWS) {
            for (const shop of MARKET.shops) {
                if (shop.spot === null) continue;
                const cams: { label: string; cam: MapCam }[] = [
                    { label: '開場', cam: startCam(size, MAP) },
                    { label: '拉到最大', cam: clampCam({ k: 1000, x: 0, y: 0 }, size, MAP) },
                ];
                for (const { label, cam: base } of cams) {
                    const k = base.k;
                    const [lx, ly] = shop.label;
                    const cam = camCentering(lx, ly, k, size);
                    assert.isTrue(onScreen(cam, lx, ly, size), `${name} ${label} ${shop.id} 店名牌不在畫面內`);
                    const lp = { px: lx * cam.k + cam.x, py: ly * cam.k + cam.y };
                    const hitLabel = shopAt(MARKET.shops, cam, lp.px, lp.py);
                    assert.equals(shop.id, hitLabel?.id ?? null, `${name} ${label} 點店名牌回傳 ${hitLabel?.id}`);
                    assert.equals(shop.id, signAt(MARKET.shops, cam, lp.px, lp.py)?.id ?? null, `${name} ${label} ${shop.id} signAt 沒認到店名牌`);
                    assert.equals(null, signAt(MARKET.shops, cam, shop.x * k + cam.x, (shop.base + shop.h * 0.3) * k + cam.y), `${name} ${label} ${shop.id} 建築本身不算店名牌`);

                    const bx = shop.x;
                    const by = shop.base + shop.h * 0.3;
                    const cam2 = camCentering(bx, by, k, size);
                    assert.isTrue(onScreen(cam2, bx, by, size), `${name} ${label} ${shop.id} 建築中央不在畫面內`);
                    const hitBody = shopAt(MARKET.shops, cam2, bx * cam2.k + cam2.x, by * cam2.k + cam2.y);
                    assert.equals(shop.id, hitBody?.id ?? null, `${name} ${label} 點建築中央回傳 ${hitBody?.id}`);
                }
            }
        }
    });

    suite.test('shops 的圖檔：有 art 的 png 與 png.meta 都存在；加上 ground.jpg，圖檔總大小 < 3 MB', () => {
        let total = 0;
        const files = ['ground.jpg', 'ground.jpg.meta'];
        for (const s of MARKET.shops) {
            if (s.art === null) continue;
            files.push(`${s.art}.png`, `${s.art}.png.meta`);
        }
        for (const f of files) {
            const p = path.join(MARKET_DIR, f);
            assert.isTrue(fs.existsSync(p), `缺檔 ${f}`);
            total += fs.statSync(p).size;
        }
        assert.isTrue(total < LIMIT_BYTES, `圖檔總大小 ${(total / 1024 / 1024).toFixed(2)} MB 超過 3 MB`);
    });

    suite.test('clampCam 不露空白：隨機 200 組鏡頭都蓋滿畫面，縮放在 [最小, 最小×2.2] 之間', () => {
        const rnd = rngOf(7);
        for (const { size } of VIEWS) {
            const min = Math.max(size.w / MAP.w, size.h / MAP.h);
            for (let i = 0; i < 200; i++) {
                const cam = { k: rnd() * 6 - 1, x: rnd() * 6000 - 3000, y: rnd() * 6000 - 3000 };
                const c = clampCam(cam, size, MAP);
                assert.isTrue(c.k >= min - 1e-9 && c.k <= min * MAX_ZOOM + 1e-9, `k=${c.k} 超出範圍`);
                assert.isTrue(c.x <= 1e-9 && c.x + MAP.w * c.k >= size.w - 1e-9, `x 露空白 ${c.x}`);
                assert.isTrue(c.y <= 1e-9 && c.y + MAP.h * c.k >= size.h - 1e-9, `y 露空白 ${c.y}`);
            }
        }
    });

    suite.test('zoomAt：沒碰到邊界時，手指下的地圖點不動；放大上限 2.2 倍', () => {
        const rnd = rngOf(8);
        let checked = 0;
        for (const { size } of VIEWS) {
            for (let i = 0; i < 300; i++) {
                const base = clampCam({ k: 0, x: rnd() * 400 - 200, y: rnd() * 400 - 200 }, size, MAP);
                const cam = clampCam({ ...base, k: base.k * (1 + rnd()) }, size, MAP);
                const px = rnd() * size.w;
                const py = rnd() * size.h;
                const factor = 1.05 + rnd() * 0.5;
                const mx = (px - cam.x) / cam.k;
                const my = (py - cam.y) / cam.k;
                const after = zoomAt(cam, factor, px, py, size, MAP);
                // 算出「沒被 clamp」的原始結果；有被夾住就跳過這組
                const r = (cam.k * factor) / cam.k;
                const raw = { k: cam.k * factor, x: px - (px - cam.x) * r, y: py - (py - cam.y) * r };
                const clamped = clampCam(raw, size, MAP);
                if (Math.abs(clamped.k - raw.k) > 1e-9 || Math.abs(clamped.x - raw.x) > 1e-9 || Math.abs(clamped.y - raw.y) > 1e-9) continue;
                checked++;
                assert.isTrue(Math.abs((px - after.x) / after.k - mx) < 1e-6, `手指下的點跑掉`);
                assert.isTrue(Math.abs((py - after.y) / after.k - my) < 1e-6, `手指下的點跑掉（y）`);
            }
            // 放大上限
            const huge = zoomAt(startCam(size, MAP), 100, size.w / 2, size.h / 2, size, MAP);
            const min = Math.max(size.w / MAP.w, size.h / MAP.h);
            assert.isTrue(Math.abs(huge.k - min * MAX_ZOOM) < 1e-9, `放大上限不是 2.2 倍：${huge.k / min}`);
        }
        assert.isTrue(checked > 100, `可檢查的情境太少：${checked}`);
    });

    return suite;
}
