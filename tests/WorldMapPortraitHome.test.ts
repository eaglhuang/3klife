/** 直拿天下大地圖（版面 1226-d）：倍率上下限、按鈕版面、雙指錨點、對準玩家城、點名門檻、州牌避讓、回我城。 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createWorldGeo } from '../assets/scripts/core/world/WorldGeo';
import { cityLabelBoost, coverFit } from '../assets/scripts/ui/world/WorldMapTopBar';
import {
    anchoredPan, homeButtonVisible, pickHomeCity, portraitChrome, portraitLabelMinZoom, portraitZoomMax,
} from '../assets/scripts/ui/world/WorldMapPortrait';
import { placePlatesClear, type LabelBox } from '../assets/scripts/ui/world/WorldMapProvinceLabels';
import { fitCityLabels, rectsOverlap, type CityLabelIn, type FitRect } from '../assets/scripts/ui/world/WorldMapLabelFit';

const rectOf = (b: LabelBox): FitRect => ({ x0: b.x - b.w / 2, y0: b.y - b.h / 2, x1: b.x + b.w / 2, y1: b.y + b.h / 2 });

export function createWorldMapPortraitHomeSuite(): TestSuite {
    const suite = new TestSuite('WorldMapPortraitHome (直拿大地圖 1226-d)');

    suite.test('放大上限＝底圖 1 texel 最多 2px，夾在 2～4 倍；412x892 約 2.5', () => {
        // 畫布 412x799（扣安全區）、頂列 44：fit/upp＝每地圖單位的 CSS px
        const z = portraitZoomMax((799 - 44) / 960, 1);
        assert.isTrue(z > 2.4 && z < 2.7, `上限 ${z}`);
        assert.equals(2, portraitZoomMax(2, 1), '下限 2');
        assert.equals(4, portraitZoomMax(0.2, 1), '上限 4');
        assert.equals(4, portraitZoomMax(0, 1), 'fit 無效不出 NaN');
    });

    suite.test('直式版面：頂列 44、返回左下 48x48、季末演出右下 120x44、回我城在其上，皆 ≥44 且在畫面內', () => {
        const upp = 2;
        const [W, H] = [824, 1598];
        const c = portraitChrome({ W, H, unitsPerPt: upp, safeTop: 0, safeBottom: 0 });
        assert.equals(44 * upp, c.barH);
        assert.equals(48 * upp, c.back.w);
        assert.equals(48 * upp, c.back.h);
        assert.equals(120 * upp, c.show.w);
        assert.equals(44 * upp, c.show.h);
        assert.isTrue(c.back.x < 0 && c.back.y < 0 && c.show.x > 0 && c.show.y < 0);
        assert.isTrue(c.home.w >= 44 * upp && c.home.h >= 44 * upp);
        assert.isTrue(c.home.y - c.home.h / 2 > c.show.y + c.show.h / 2, '回我城在季末演出上方');
        for (const r of [c.back, c.show, c.home]) {
            assert.isTrue(r.x - r.w / 2 >= -W / 2 + 16 * upp - 1e-6 && r.x + r.w / 2 <= W / 2 - 16 * upp + 1e-6);
            assert.isTrue(r.y - r.h / 2 >= -H / 2);
        }
        assert.isTrue(-H / 2 + c.cardBottom > c.back.y + c.back.h / 2, '資訊卡在兩鈕上方');
        assert.isTrue(c.skip.y > 0 && c.skip.x > 0, '演出的跳過鈕以右上虛擬點定位');
    });

    suite.test('雙指縮放以兩指中點為錨：中點下的地圖點不動', () => {
        const barH = 88;
        const pan = { x: 30, y: -20 };
        const mid = { x: 100, y: -200 };
        const at = (p: { x: number; y: number }, s: number, m: { x: number; y: number }) => ({ x: (m.x - p.x) / s, y: (m.y - (p.y - barH / 2)) / s });
        const before = at(pan, 1.5, mid);
        const mid2 = { x: 110, y: -190 };
        const next = anchoredPan(mid, mid2, pan, 1.5, 3, barH);
        const after = at(next, 3, mid2);
        assert.isTrue(Math.abs(before.x - after.x) < 1e-6 && Math.abs(before.y - after.y) < 1e-6);
    });

    suite.test('對準玩家城：capital 優先，再第一座，沒有回 null', () => {
        const cities = [{ id: 'a' }, { id: 'b' }, { id: 'c', capital: true }];
        const own = new Map<string, { nationId?: string }>([['a', { nationId: 'wei' }], ['b', { nationId: 'player' }], ['c', { nationId: 'player' }]]);
        assert.equals('c', pickHomeCity(cities, own)?.id);
        own.set('c', { nationId: 'wei' });
        assert.equals('b', pickHomeCity(cities, own)?.id);
        own.set('b', { nationId: 'wei' });
        assert.equals(null, pickHomeCity(cities, own));
    });

    suite.test('點名門檻：一倍只有名城與玩家城；中城 1.5、小城 1.6、關港 2', () => {
        assert.equals(1, portraitLabelMinZoom('famous', false));
        assert.equals(1, portraitLabelMinZoom('pass', true));
        assert.equals(1.5, portraitLabelMinZoom('mid', false));
        assert.equals(1.6, portraitLabelMinZoom('small', false));
        assert.equals(2, portraitLabelMinZoom('pass', false));
        assert.equals(2, portraitLabelMinZoom('port', false));
    });

    suite.test('回我城：城在可視地圖區內不顯示，拖出去才顯示；沒有玩家城不顯示', () => {
        const [W, H, barH] = [824, 1598, 88];
        const city = { x: 100, y: 0 };
        const s = 1.6;
        assert.isFalse(homeButtonVisible(city, -100 * s, 0, s, W, H, barH), '置中');
        assert.isTrue(homeButtonVisible(city, -100 * s + W / 2 + 1, 0, s, W, H, barH), '往右拖出去');
        assert.isTrue(homeButtonVisible(city, -100 * s - W / 2 - 1, 0, s, W, H, barH), '往左拖出去');
        assert.isTrue(homeButtonVisible(city, -100 * s, (H - barH) / 2 + 1, s, W, H, barH), '往上拖出去');
        assert.isFalse(homeButtonVisible(null, 9999, 0, s, W, H, barH));
    });

    suite.test('直式州牌避讓：真實資料 412x799，州牌互不重疊、不壓已顯示城名與玩家城', () => {
        const read = (f: string) => JSON.parse(fs.readFileSync(path.resolve('assets/resources/data', f), 'utf8'));
        const han13 = read('hall-map/han13-provinces.json') as { provinces: { seeds: number[][] }[] };
        const geoRaw = read('world-geo.v1.json') as { cities: { id: string; tier: 'famous' | 'mid' | 'small' | 'pass' | 'port' }[] };
        const geo = createWorldGeo(geoRaw as never);
        const upp = 2;
        const [W, H] = [412 * upp, 799 * upp];
        const fit = coverFit(W, H, 44 * upp, 1280, 960);
        const boost = cityLabelBoost(upp, fit, 14, 12);
        assert.isTrue((14 * fit * boost) / upp >= 11.99, '旗號字至少 12');
        const inputs: CityLabelIn[] = geo.cities.map((c) => {
            const p = geo.cityPoint(c.id)!;
            const player = c.id === 'xuchang';
            return {
                x: (p.x - 0.5) * 1280, y: (0.5 - p.y) * 960, r: 7, flag: true, exile: false, event: false, chars: 2,
                cls: player ? 0 : 1, tierRank: 1, minZoom: portraitLabelMinZoom(c.tier, player),
            };
        });
        const out = fitCityLabels(inputs, { zoom: 1, boost, font: 15, line: 17, pad: 2 });
        const names: FitRect[] = [];
        out.forEach((o, i) => { if (o.show) names.push(rectOf({ x: o.x, y: o.y, w: 34 * o.s, h: 21 * o.s })); });
        assert.isTrue(names.length > 0);
        const plates = han13.provinces.map((p) => {
            const q = geo.project(p.seeds[0][0], p.seeds[0][1]);
            return { x: (q.x - 0.5) * 1280, y: (0.5 - q.y) * 960, w: 104 * boost, h: 39 * boost };
        });
        const placed = placePlatesClear(plates, 2, { minX: -640, maxX: 640, minY: -480, maxY: 480 }, names);
        assert.equals(13, placed.length);
        placed.forEach((a, i) => {
            for (const b of placed.slice(i + 1)) assert.isFalse(rectsOverlap(rectOf(a), rectOf(b)), `第 ${i} 塊疊州牌`);
            for (const n of names) assert.isFalse(rectsOverlap(rectOf(a), n), `第 ${i} 塊壓城名`);
        });
    });

    suite.test('面板：按鈕起手擋冒泡、直式用白瓷材質、回我城走翻譯鍵', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'world', 'WorldMapPanel.ts'), 'utf8');
        assert.isTrue(/TOUCH_START,[^\n]*propagationStopped = true/.test(src) || src.includes('n.on(type, stop)'));
        assert.isTrue(src.includes("material: 'porcelain'"));
        assert.isTrue(src.includes("tr('world.map.homeCity', '回我城')"));
    });

    return suite;
}
