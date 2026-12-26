/**
 * WorldMapTopBarRaster.test.ts — 大地圖按鈕版面、指標追蹤、遮罩去雜點（PROG-2-12376）
 */
import { assert, TestSuite } from './TestRunner';
import { layoutTopBar, PointerTracker, MIN_TAP_PT, buttonMetrics, cityLabelBoost, coverFit, containFit, homeZoom, type BtnRect } from '../assets/scripts/ui/world/WorldMapTopBar';
import { CITY_NAME_ZOOM, placeBoxes, provinceOwner } from '../assets/scripts/ui/world/WorldMapProvinceLabels';
import * as fs from 'fs';
import * as path from 'path';
import { paintOverlay, decodeLabelsData, despeckleLabels, sampleLabelsNearest, growLabels } from '../assets/scripts/ui/world/anim/WorldMapProvinceRaster';

const overlap = (a: BtnRect, b: BtnRect): boolean =>
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;

function lay(W: number, H: number, upp: number, safeTop = 0) {
    return layoutTopBar({ W, H, unitsPerPt: upp, safeTop, safeRight: 0, safeBottom: 0, widths: [96, 120, 150], drawH: 38 });
}

export function createWorldMapTopBarRasterSuite(): TestSuite {
    const suite = new TestSuite('WorldMapTopBar／Raster (按鈕版面、雙指、去雜點)');

    suite.test('手機橫拿 2.16:1：三顆鈕點擊範圍 ≥44 點、離頂端 ≥10 點、都在畫面內、互不重疊', () => {
        const W = 2338, H = 1080, upp = H / 390;
        const l = lay(W, H, upp, 0);
        for (const r of [l.close, l.show, l.auto]) {
            assert.equals(true, r.h >= MIN_TAP_PT * upp - 1e-6, '高度至少 44 點');
            assert.equals(true, r.w >= MIN_TAP_PT * upp - 1e-6, '寬度至少 44 點');
            assert.equals(true, r.x - r.w / 2 >= -W / 2 && r.x + r.w / 2 <= W / 2, '橫向在畫面內');
            assert.equals(true, r.y - r.h / 2 >= -H / 2 && r.y + r.h / 2 <= H / 2, '縱向在畫面內');
        }
        assert.equals(true, H / 2 - (l.close.y + l.close.h / 2) >= 10 * upp - 1e-6, '離頂端至少 10 點');
        assert.equals(false, overlap(l.close, l.show) || overlap(l.show, l.auto) || overlap(l.close, l.auto), '上排互不重疊');
        assert.equals(true, H / 2 - l.barH <= l.close.y - l.close.h / 2, '按鈕都在標題列裡');
        assert.equals(false, 'closeBottom' in l, '關閉只有一顆');
    });

    suite.test('返回鈕離右緣至少 16 點（含安全區內縮時仍在安全區內）', () => {
        const W = 2338, H = 1080, upp = H / 390;
        const plain = layoutTopBar({ W, H, unitsPerPt: upp, safeTop: 0, safeRight: 0, safeBottom: 0, widths: [96, 120, 150], drawH: 38 });
        assert.equals(true, W / 2 - (plain.close.x + plain.close.w / 2) >= 16 * upp - 1e-6, '無安全區：右緣留 16 點');
        const notch = 60;
        const safe = layoutTopBar({ W, H, unitsPerPt: upp, safeTop: 0, safeRight: notch, safeBottom: 0, widths: [96, 120, 150], drawH: 38 });
        assert.equals(true, W / 2 - (safe.close.x + safe.close.w / 2) >= notch + 16 * upp - 1e-6, '有安全區：安全區內縮加 16 點');
    });

    suite.test('地圖鋪滿標題列下方：手機橫式鋪滿寬、直式鋪滿高；演出中塞得下全圖', () => {
        const fit = coverFit(2338, 1080, 160, 1280, 960);
        assert.equals(true, Math.abs(1280 * fit - 2338) < 0.01, '橫式寬度剛好鋪滿');
        assert.equals(true, 960 * fit >= 1080 - 160, '高度超出可上下拖');
        const tall = coverFit(1080, 2338, 160, 1280, 960);
        assert.equals(true, Math.abs(960 * tall - (2338 - 160)) < 0.01, '直式高度剛好鋪滿');
        const all = containFit(2338, 1080, 160, 1280, 960);
        assert.equals(true, 1280 * all <= 2338 && 960 * all <= 1080 - 160 + 0.01, '全圖塞得下');
    });

    suite.test('打開大地圖：直式看得到整張圖的寬（東側各州不被裁），橫式不變', () => {
        for (const H of [1640, 2338]) {
            const cover = coverFit(1080, H, 160, 1280, 960);
            assert.equals(true, Math.abs(1280 * cover * homeZoom(1080, H, cover, 1280) - 1080) < 0.01, `高 ${H}`);
        }
        assert.equals(1, homeZoom(2338, 1080, coverFit(2338, 1080, 160, 1280, 960), 1280));
        assert.equals(1, homeZoom(1920, 1080, coverFit(1920, 1080, 100, 1280, 960), 1280));
    });

    suite.test('州牌：多數持有者；重疊的牌子往下讓開', () => {
        const a = { colorHex: '#111111', name: '甲' };
        const b = { colorHex: '#222222', name: '乙' };
        const owners = new Map<string, { colorHex: string; name?: string }>([['c1', a], ['c2', b], ['c3', b], ['c4', { colorHex: '#333333' }]]);
        assert.equals('乙', provinceOwner(['c1', 'c2', 'c3', 'c4'], owners)?.name);
        assert.equals(null, provinceOwner(['c4', 'none'], owners), '沒有具名持有者');
        const out = placeBoxes([{ x: 0, y: 0, w: 40, h: 20 }, { x: 10, y: 5, w: 40, h: 20 }]);
        assert.equals(true, Math.abs(out[0].y - out[1].y) >= 20, '不重疊');
        assert.equals(true, CITY_NAME_ZOOM > 1, '一倍不出城名');
    });

    suite.test('安全區內縮會把按鈕再往下移', () => {
        const a = lay(2000, 924, 2.4, 0);
        const b = lay(2000, 924, 2.4, 60);
        assert.equals(true, b.close.y < a.close.y - 59, '往下移至少 safeTop');
    });

    suite.test('按鈕尺寸：電腦維持原設計；手機放大到約 34 點高、字約 14 點', () => {
        const d = buttonMetrics(1, 38, 18);
        assert.equals(38, d.drawH, '電腦鈕高不變');
        assert.equals(1, d.k);
        assert.equals(1, d.fontK, '電腦字級不變');
        const upp = 1080 / 390;
        const p = buttonMetrics(upp, 38, 18);
        assert.equals(true, Math.abs(p.drawH / upp - 34) < 0.01, '手機畫出來約 34 點高');
        assert.equals(true, Math.abs((18 * p.fontK) / upp - 14) < 0.01, '手機字約 14 點');
        const l = layoutTopBar({ W: 2338, H: 1080, unitsPerPt: upp, safeTop: 0, safeRight: 0, safeBottom: 0, widths: [96 * p.k, 120 * p.k, 150 * p.k], drawH: p.drawH });
        assert.equals(false, overlap(l.close, l.show) || overlap(l.show, l.auto), '放大後上排仍不重疊');
        assert.equals(true, l.auto.x - l.auto.w / 2 > -2338 / 2, '最左一顆仍在畫面內');
    });

    suite.test('城市名放大：電腦不變，手機至少約 10 點且最多 3 倍', () => {
        assert.equals(1, cityLabelBoost(1, 0.945, 15), '電腦 1 倍');
        const upp = 1080 / 390;
        const b = cityLabelBoost(upp, 0.945, 15);
        assert.equals(true, b > 1.5 && b <= 3, `手機放大倍數 ${b}`);
        assert.equals(true, (15 * 0.945 * b) / upp >= 9.9, '畫面上約 10 點');
        assert.equals(1, cityLabelBoost(2, 0, 15), 'fit 無效回 1');
    });

    suite.test('電腦比例也成立', () => {
        const l = lay(1920, 1080, 1, 0);
        assert.equals(true, l.close.h >= 44 && l.close.y < 1080 / 2, '電腦 1:1 時高度 ≥44');
    });

    suite.test('雙指縮放後兩指都放開：指標清空；單指點擊可判定', () => {
        const p = new PointerTracker();
        p.start(1, 0, 0, 1000);
        p.start(2, 10, 10, 1100);
        assert.equals(2, p.size);
        p.end(1);
        p.end(2);
        assert.equals(0, p.size, '兩指放開後清空');
        p.start(3, 5, 5, 1200);
        assert.equals(1, p.size, '之後單指仍是單指');
    });

    suite.test('掉了 END 的殘留指標，下次觸碰開始時被清掉，不會把單指誤判成雙指', () => {
        const p = new PointerTracker();
        p.start(1, 0, 0, 1000);
        p.start(2, 10, 10, 1100); // 雙指縮放
        p.end(2); // 指標 1 的 END 掉了（滑出畫面）
        assert.equals(1, p.size);
        p.start(3, 5, 5, 1000 + 10000);
        assert.equals(1, p.size, '殘留的指標 1 應被清掉，只剩新指標');
        p.clear();
        assert.equals(0, p.size, 'clear 清空（關閉時用）');
    });

    suite.test('取樣：用全尺寸遮罩最近鄰取 2:1，不產生中間值', () => {
        const sw = 8, sh = 4, dw = 4, dh = 2;
        const rgba = new Uint8Array(sw * sh * 4);
        for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) rgba[(y * sw + x) * 4] = x < 4 ? 0 : 5;
        const out = sampleLabelsNearest(rgba, sw, sh, dw, dh, 13);
        for (let i = 0; i < out.length; i++) assert.equals(true, out[i] === 0 || out[i] === 5, '只出現 0 或 5');
        assert.equals(5, out[3]);
        assert.equals(0, out[0]);
        const bad = new Uint8Array(4); bad[0] = 99;
        assert.equals(0, sampleLabelsNearest(bad, 1, 1, 1, 1, 13)[0], '超出州數的值視為 0');
    });

    suite.test('去雜點：大塊平塗不動，1～3 像素孤立點併入周圍州，州色沒有孤立散點', () => {
        const w = 40, h = 40;
        const lab = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < 20; x++) lab[y * w + x] = 3;
        lab[10 * w + 5] = 7; // 州 3 裡的孤立點
        lab[11 * w + 5] = 7;
        lab[20 * w + 30] = 9; // 空白處的孤立點
        const out = despeckleLabels(lab, w, h, 16);
        assert.equals(3, out[10 * w + 5], '州內雜點併回州 3');
        assert.equals(0, out[20 * w + 30], '空白處雜點清掉');
        assert.equals(3, out[0], '大塊不動');
        // 經過 growLabels 後，每個州序都是連成一片（單一連通塊）
        const grown = growLabels(out, w, h, 3);
        const seen = new Set<number>();
        for (const v of grown) if (v) seen.add(v);
        assert.equals(1, seen.size, '只剩州 3 一種');
    });

    suite.test('資料檔 han13-labels.json ＝ 原圖 han13-mask.png（每個像素）', () => {
        const dir = path.join(__dirname, '..', 'assets', 'resources', 'data', 'hall-map');
        const data = JSON.parse(fs.readFileSync(path.join(dir, 'han13-labels.json'), 'utf8'));
        const raw = decodeLabelsData(data);
        assert.equals(true, raw !== null, '資料檔可解');
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { PNG } = require('pngjs');
        const png = PNG.sync.read(fs.readFileSync(path.join(dir, 'han13-mask.png')));
        const expect = despeckleLabels(sampleLabelsNearest(png.data, png.width, png.height, data.w, data.h, data.n), data.w, data.h, 64);
        let diff = 0;
        for (let i = 0; i < expect.length; i++) if (expect[i] !== (raw as Uint8Array)[i]) diff++;
        assert.equals(0, diff, '與原圖取樣不同的像素數（改了原圖請跑 node tools_node/build-han13-labels.js）');
        const seen = new Set<number>();
        for (const v of raw as Uint8Array) seen.add(v);
        for (let k = 1; k <= 13; k++) assert.equals(true, seen.has(k), `州 ${k} 存在`);
    });

    suite.test('值為 0 的格子上色後完全透明（海與無州處不上色）', () => {
        const w = 4, h = 1;
        const lab = new Uint8Array([0, 1, 1, 0]);
        const out = paintOverlay(lab, w, h, [{ r: 200, g: 100, b: 50 }], 90, 140, 60);
        for (const i of [0, 3]) assert.equals(0, out[i * 4 + 3], '0 的格子 alpha 應為 0');
        assert.equals(true, out[1 * 4 + 3] > 0, '州內有上色');
    });

    suite.test('畫面程式不再用 canvas 解圖讀州序（無 getImageData／drawImage／han13-mask 讀取）', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'world', 'WorldMapPanel.ts'), 'utf8')
            .split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
        assert.equals(false, /getImageData|drawImage|createElement\('canvas'\)/.test(src), '不應再有 canvas 解圖');
        assert.equals(false, /han13-mask/.test(src), '不應再讀原圖');
        assert.equals(true, /han13-labels/.test(src), '應讀資料檔');
    });

    suite.test('資料檔壞掉（長度不符、值超範圍、空）解不出來，不丟錯', () => {
        assert.equals(null, decodeLabelsData({ w: 2, h: 2, n: 13, rle: '1:3' }));
        assert.equals(null, decodeLabelsData({ w: 2, h: 2, n: 13, rle: '99:4' }));
        assert.equals(null, decodeLabelsData(null));
        const ok = decodeLabelsData({ w: 2, h: 2, n: 13, rle: '0:1,5:3' }) as Uint8Array;
        assert.equals('0,5,5,5', Array.from(ok).join(','));
    });

    return suite;
}
