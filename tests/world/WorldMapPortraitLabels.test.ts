/** 大地圖州名、城名、旗號避讓：直式手機寬度下用真實城池座標量重疊數，並與橫式比對（不得變差）。 */
import { assert, TestSuite } from '../TestRunner';
import geoJson from '../../assets/resources/data/world-geo.v1.json';
import han13 from '../../assets/resources/data/hall-map/han13-provinces.json';
import { CITY_ZH } from '../../assets/scripts/core/world/CityZhNames';
import { buttonMetrics, cityLabelBoost, coverFit, layoutTopBar } from '../../assets/scripts/ui/world/WorldMapTopBar';
import { CITY_NAME_ZOOM, placeBoxes, placePlatesClear } from '../../assets/scripts/ui/world/WorldMapProvinceLabels';
import {
    countPlateOverlaps, fitCityLabels, fitPlates, markRects, rectsOverlap, zoomLevel, zoomOfLevel,
    type CityLabelIn, type FitRect, type PlateBox,
} from '../../assets/scripts/ui/world/WorldMapLabelFit';

const MAP_W = 1280;
const MAP_H = 960;
const FONT = 15;
const LINE = 17;
const PAD = 2;
const PROV_FONT = 17;
const OWNER_FONT = 14;
const PROV_PAD = 5;
const FACE = 26;
const TIER_R: Record<string, number> = { famous: 7, mid: 5, small: 3.6, pass: 3.2, port: 4 };
const MIN_ZOOM: Record<string, number> = { famous: CITY_NAME_ZOOM, mid: CITY_NAME_ZOOM, small: 1.6, pass: 2, port: 2 };
const TIER_PRI: Record<string, number> = { famous: 0, mid: 1, small: 2, pass: 3, port: 3 };
/** 假設：直式／橫式都是 fitHeight，設計高 1080；字寬以全形字＝字級估算（與程式相同的估法）。 */
const DESIGN_H = 1080;

interface GeoCity { id: string; province: string; lon: number; lat: number; tier: string; capital?: boolean; seatOf?: string }
const proj = han13.projection;
const px = (lon: number): number => ((lon - proj.lonMin) / (proj.lonMax - proj.lonMin) - 0.5) * MAP_W;
const py = (lat: number): number => (((lat - proj.latMin) / (proj.latMax - proj.latMin)) - 0.5) * MAP_H;
const CITIES = (geoJson as unknown as { cities: GeoCity[] }).cities;
const PROVS = han13.provinces as unknown as { id: string; name: string; seeds: number[][] }[];

interface View { name: string; W: number; H: number; upp: number; fit: number; home: number }
function view(name: string, cssW: number, cssH: number): View {
    const H = DESIGN_H;
    const W = (H * cssW) / cssH;
    const upp = H / cssH;
    const m = buttonMetrics(upp, 38, 18);
    const lay = layoutTopBar({ W, H, unitsPerPt: upp, safeTop: 0, safeRight: 0, safeBottom: 0, widths: [m.drawH, 120 * m.k, 150 * m.k], drawH: m.drawH });
    const fit = coverFit(W, H, lay.barH, MAP_W, MAP_H);
    return { name, W, H, upp, fit, home: 1 };
}
const boostAt = (v: View, zoom: number): number => cityLabelBoost(v.upp, v.fit * Math.min(1, zoom), FONT);

function cityIn(c: GeoCity): CityLabelIn {
    const top = c.capital === true || c.seatOf !== undefined;
    return {
        x: px(c.lon), y: -py(c.lat), r: TIER_R[c.tier], flag: true, exile: false, event: false,
        chars: (CITY_ZH[c.id] ?? c.id).length, cls: top ? 0 : 1, tierRank: TIER_PRI[c.tier], minZoom: top ? Math.min(MIN_ZOOM[c.tier], CITY_NAME_ZOOM) : MIN_ZOOM[c.tier],
    };
}

/** 舊版城名排版（照 WorldMapCityLayer._layoutLabels 原邏輯）：回每城是否顯示與名字盒。 */
function legacyCities(zoom: number, boost: number): { show: boolean; box: FitRect }[] {
    const s = boost / zoom;
    const placed: FitRect[] = [];
    const res = CITIES.map(() => ({ show: false, box: { x0: 0, y0: 0, x1: 0, y1: 0 } }));
    const ord = CITIES.map((c, i) => i).sort((a, b) => TIER_PRI[CITIES[a].tier] - TIER_PRI[CITIES[b].tier] || a - b);
    for (const i of ord) {
        const c = CITIES[i];
        if (zoom < MIN_ZOOM[c.tier]) continue;
        const w = ((CITY_ZH[c.id] ?? c.id).length * FONT + PAD * 2) * s;
        const h = (LINE + PAD * 2) * s;
        const cx = px(c.lon);
        const cy = -py(c.lat) - TIER_R[c.tier] - 3 * s - h / 2;
        const box = { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
        if (placed.some((b) => rectsOverlap(box, b))) continue;
        placed.push(box);
        res[i] = { show: true, box };
    }
    return res;
}

interface Metrics { labelLabel: number; labelMark: number; plate: number; shown: number; topHidden: number; plateFont: number }

function cityMetrics(shows: boolean[], boxes: FitRect[]): Pick<Metrics, 'labelLabel' | 'labelMark' | 'shown' | 'topHidden'> {
    let labelLabel = 0;
    let labelMark = 0;
    let shown = 0;
    let topHidden = 0;
    const idx = shows.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
    for (const i of idx) {
        shown++;
        for (const j of idx) if (j > i && rectsOverlap(boxes[i], boxes[j])) labelLabel++;
        for (const j of idx) {
            if (j === i) continue;
            if (markRects({ ...cityIn(CITIES[j]) }).some((m) => rectsOverlap(boxes[i], m))) labelMark++;
        }
        // 自己的標記壓到自己的名字
        if (markRects(cityIn(CITIES[i])).some((m) => rectsOverlap(boxes[i], m))) labelMark++;
    }
    CITIES.forEach((c, i) => { if (!shows[i] && (c.capital || c.seatOf !== undefined)) topHidden++; });
    return { labelLabel, labelMark, shown, topHidden };
}

function plateBase(s: number): PlateBox[] {
    return PROVS.map((p) => {
        const nameW = p.name.length * PROV_FONT + PROV_PAD * 2;
        const ownerW = 3 * OWNER_FONT + PROV_PAD * 2 + FACE * 2; // 最壞：有持有者、有頭像、旗號 3 字
        return { x: px(p.seeds[0][0]), y: -py(p.seeds[0][1]), w: Math.max(nameW, ownerW) * s, h: (21 + 18) * s };
    });
}
const BOUNDS = { minX: -MAP_W / 2, maxX: MAP_W / 2, minY: -MAP_H / 2, maxY: MAP_H / 2 };

function measure(v: View, zoom: number, mode: 'old' | 'new'): Metrics {
    const boost = boostAt(v, zoom);
    const s = boost / zoom;
    const m: Metrics = { labelLabel: 0, labelMark: 0, plate: 0, shown: 0, topHidden: 0, plateFont: 0 };
    if (zoom < CITY_NAME_ZOOM) {
        const base = plateBase(s);
        let boxes: PlateBox[];
        let k = 1;
        if (mode === 'old') boxes = placeBoxes(base, 2, BOUNDS);
        else if (v.H > v.W) boxes = placePlatesClear(base, 2, BOUNDS, []);
        else {
            const r = fitPlates(base, Math.min(1, zoom), 2, BOUNDS, [], placeBoxes);
            boxes = r.boxes;
            k = r.k;
        }
        m.plate = countPlateOverlaps(boxes);
        // 州名字級換成螢幕點數（以 CSS px 計）
        m.plateFont = (PROV_FONT * s * k * zoom * v.fit) / v.upp;
        return m;
    }
    if (mode === 'old') {
        const r = legacyCities(zoom, boost);
        Object.assign(m, cityMetrics(r.map((x) => x.show), r.map((x) => x.box)));
    } else {
        const out = fitCityLabels(CITIES.map(cityIn), { zoom, boost, font: FONT, line: LINE, pad: PAD });
        const h = (LINE + PAD * 2) * s;
        const boxes = out.map((o, i) => {
            const w = ((CITY_ZH[CITIES[i].id] ?? CITIES[i].id).length * FONT + PAD * 2) * s;
            return { x0: o.x - w / 2, y0: o.y - h / 2, x1: o.x + w / 2, y1: o.y + h / 2 };
        });
        Object.assign(m, cityMetrics(out.map((o) => o.show), boxes));
    }
    m.plateFont = (FONT * boost * v.fit) / v.upp;
    return m;
}

const PORTRAITS = [view('375x812', 375, 812), view('390x844', 390, 844), view('360x800', 360, 800)];
const LANDSCAPES = [view('812x375', 812, 375), view('1920x950', 1920, 950)];

function zoomsOf(v: View): number[] {
    return [v.home, 0.6, 0.8, 1, 1.2, 1.48, CITY_NAME_ZOOM, 2, 3, 4].filter((z, i, a) => z >= v.home - 1e-9 && a.indexOf(z) === i).map((z) => zoomOfLevel(zoomLevel(z)));
}

const sum = (m: Metrics): number => m.plate + m.labelLabel + m.labelMark;

export function createWorldMapPortraitLabelsSuite(): TestSuite {
    const suite = new TestSuite('WorldMapPortraitLabels');

    suite.test('量測表：舊版與新版重疊數（印出供回報）', () => {
        const lines: string[] = [];
        for (const v of [...PORTRAITS, ...LANDSCAPES]) {
            for (const z of zoomsOf(v)) {
                const o = measure(v, z, 'old');
                const n = measure(v, z, 'new');
                lines.push(`${v.name} home=${v.home.toFixed(2)} z=${z.toFixed(2)} | old 牌${o.plate} 名名${o.labelLabel} 名標${o.labelMark} 顯${o.shown} 首隱${o.topHidden} 字${o.plateFont.toFixed(1)}pt`
                    + ` | new 牌${n.plate} 名名${n.labelLabel} 名標${n.labelMark} 顯${n.shown} 首隱${n.topHidden} 字${n.plateFont.toFixed(1)}pt`);
            }
        }
        console.log('\n' + lines.join('\n'));
        assert.isTrue(lines.length > 0);
    });

    suite.test('直式 375x812／390x844／360x800：各縮放級距牌、名、旗號重疊數為 0', () => {
        for (const v of PORTRAITS) {
            for (const z of zoomsOf(v)) {
                const n = measure(v, z, 'new');
                assert.equals(0, sum(n), `${v.name} z=${z}: 牌${n.plate} 名名${n.labelLabel} 名標${n.labelMark}`);
            }
        }
    });

    suite.test('字級不縮到看不清：州牌至少約 11 點、城名至少約 10 點（以 CSS px 估）', () => {
        for (const v of [...PORTRAITS, ...LANDSCAPES]) {
            for (const z of zoomsOf(v)) {
                const n = measure(v, z, 'new');
                const floor = z < CITY_NAME_ZOOM ? 11 : 9.9;
                assert.isTrue(n.plateFont >= floor, `${v.name} z=${z} 字 ${n.plateFont.toFixed(1)}pt`);
            }
        }
    });

    suite.test('橫式不比舊版差：重疊數不增加、城名顯示數最多少 1', () => {
        for (const v of LANDSCAPES) {
            for (const z of zoomsOf(v)) {
                const o = measure(v, z, 'old');
                const n = measure(v, z, 'new');
                assert.isTrue(sum(n) <= sum(o), `${v.name} z=${z} 重疊 ${sum(n)} > ${sum(o)}`);
                assert.isTrue(n.shown >= o.shown - 1, `${v.name} z=${z} 顯示 ${n.shown} < ${o.shown}`);
            }
        }
    });

    suite.test('直式也不比舊版差，且最大縮放時 61 城名全顯示、首都州府一個不隱藏', () => {
        for (const v of PORTRAITS) {
            for (const z of zoomsOf(v)) {
                const o = measure(v, z, 'old');
                const n = measure(v, z, 'new');
                assert.isTrue(sum(n) <= sum(o), `${v.name} z=${z}`);
                if (z >= CITY_NAME_ZOOM) assert.equals(0, n.topHidden, `${v.name} z=${z} 首都被隱藏`);
            }
            assert.equals(CITIES.length, measure(v, 4, 'new').shown);
        }
    });

    suite.test('優先順序：玩家的城／首都排在有旗號的城前；放不下先換位置再隱藏', () => {
        const base = { r: 5, flag: true, exile: false, event: false, chars: 2, tierRank: 1, minZoom: 1.5 };
        const p = { zoom: 2, boost: 1, font: FONT, line: LINE, pad: PAD };
        // 兩城幾乎同位置：優先的（cls 0）照原位（下方）放；次要的若顯示，只能換到不互蓋的位置
        const a = fitCityLabels([{ ...base, x: 0, y: 0, cls: 1 }, { ...base, x: 4, y: 0, cls: 0 }], p);
        const top = fitCityLabels([{ ...base, x: 4, y: 0, cls: 0 }], p);
        assert.isTrue(a[1].show, '玩家的城要顯示');
        assert.equals(top[0].y, a[1].y, '最優先的城名位置不受次要城影響');
        if (a[0].show) {
            const hw = ((2 * FONT + PAD * 2) / 2) * (p.boost / p.zoom);
            const hh = ((LINE + PAD * 2) / 2) * (p.boost / p.zoom);
            const r0 = { x0: a[0].x - hw, y0: a[0].y - hh, x1: a[0].x + hw, y1: a[0].y + hh };
            const r1 = { x0: a[1].x - hw, y0: a[1].y - hh, x1: a[1].x + hw, y1: a[1].y + hh };
            assert.isFalse(rectsOverlap(r0, r1), '換位置的次要城名不可蓋住優先城名');
        }
        // 左右相鄰、各自下方會互蓋：後放的改放右邊，兩個都顯示且不互蓋
        const b = fitCityLabels([{ ...base, x: 0, y: 0, cls: 1 }, { ...base, x: 12, y: 0, cls: 1 }], p);
        assert.isTrue(b[0].show && b[1].show, '換位置後兩個都能顯示');
        const sc = p.boost / p.zoom;
        const hw = ((2 * FONT + PAD * 2) / 2) * sc;
        const hh = ((LINE + PAD * 2) / 2) * sc;
        const rb = b.map((o) => ({ x0: o.x - hw, y0: o.y - hh, x1: o.x + hw, y1: o.y + hh }));
        assert.isFalse(rectsOverlap(rb[0], rb[1]), '名字不可互蓋');
        assert.isTrue(b[1].x !== 12, '第二個名字有換位置');
        // 最高類別即使放不下也不隱藏
        const c = fitCityLabels([{ ...base, x: 0, y: 0, cls: 0 }, { ...base, x: 0, y: 0, cls: 0 }], p);
        assert.isTrue(c[0].show && c[1].show);
        // 縮放低於門檻不顯示，放大後出現
        assert.isFalse(fitCityLabels([{ ...base, x: 0, y: 0, cls: 0, minZoom: 2 }], { ...p, zoom: 1.5 })[0].show);
        assert.isTrue(fitCityLabels([{ ...base, x: 0, y: 0, cls: 0, minZoom: 2 }], { ...p, zoom: 2 })[0].show);
    });

    suite.test('穩定：結果只依縮放級距與放大倍數；同級內、重算、反覆縮放結果相同', () => {
        assert.equals(zoomLevel(1.5), zoomLevel(1.504));
        assert.equals(75, zoomLevel(CITY_NAME_ZOOM));
        assert.equals(100, zoomLevel(2));
        const v = PORTRAITS[0];
        const run = (z: number): string => JSON.stringify(fitCityLabels(CITIES.map(cityIn), { zoom: zoomOfLevel(zoomLevel(z)), boost: boostAt(v, z), font: FONT, line: LINE, pad: PAD }));
        assert.equals(run(2.001), run(1.999));
        assert.equals(run(3), run(3));
        const a1 = run(2.5);
        run(1.7);
        run(3.9);
        assert.equals(a1, run(2.5));
    });

    suite.test('往大縮放時，已出現的城名不會又消失（量測：直式 375x812）', () => {
        const v = PORTRAITS[0];
        let prev: boolean[] | null = null;
        let vanish = 0;
        for (let lv = zoomLevel(CITY_NAME_ZOOM); lv <= zoomLevel(4); lv++) {
            const z = zoomOfLevel(lv);
            const out = fitCityLabels(CITIES.map(cityIn), { zoom: z, boost: boostAt(v, z), font: FONT, line: LINE, pad: PAD });
            const cur = out.map((o) => o.show);
            if (prev) cur.forEach((on, i) => { if (!on && prev![i]) vanish++; });
            prev = cur;
        }
        console.log(`往大縮放時城名消失次數＝${vanish}`);
        assert.equals(0, vanish);
    });

    return suite;
}
