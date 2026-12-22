/**
 * AcademyRadarDraw.test.ts
 *
 * 學府五維能力雷達圖純幾何與評級函式單元測試（uxRadar）
 */

import { Node, UITransform } from 'cc';
import { TestSuite, assert } from './TestRunner';
import {
    RADAR_AXIS_COUNT,
    RADAR_GRADE_TABLE,
    RADAR_MAX_VALUE,
    clampRadarValue,
    computeRadarBarWidths,
    computeRadarGridRing,
    computeRadarValuePoints,
    gradeLetterForValue,
    isRadarAtCap,
    AcademyRadarDraw,
    radarAxisDirection,
    RADAR_SHAPE_GAMMA,
    radarRatio,
    radarNameMode,
} from '../assets/scripts/ui/core/AcademyRadarDraw';

const EPS = 1e-6;

function near(actual: number, expected: number, msg: string, tol: number = EPS): void {
    assert.isTrue(Math.abs(actual - expected) < tol, `${msg}（實際 ${actual}，預期 ${expected}）`);
}

export function createAcademyRadarDrawSuite(): TestSuite {
    const suite = new TestSuite('AcademyRadarDraw (uxRadar)');

    suite.test('clampRadarValue 應把數值夾在 0~上限，NaN 視為 0', () => {
        assert.equals(0, clampRadarValue(-5), '負數應為 0');
        assert.equals(0, clampRadarValue(Number.NaN), 'NaN 應為 0');
        assert.equals(220, clampRadarValue(220), '範圍內應原樣');
        assert.equals(RADAR_MAX_VALUE, clampRadarValue(900), '超過上限應夾到 500');
        assert.equals(0, clampRadarValue(10, 0), '上限為 0 時應為 0');
    });

    suite.test('radarRatio 應為占上限比例且上限≤0 時回 0', () => {
        near(radarRatio(250), 0.5, '250/500 應為 0.5');
        near(radarRatio(999), 1, '超過上限應為 1');
        near(radarRatio(100, 0), 0, '上限 0 應為 0');
    });

    suite.test('軸方向應為單位向量，第 0 軸朝上、之後順時針', () => {
        assert.equals(RADAR_AXIS_COUNT, 5, '五維軸數應為 5');
        const up = radarAxisDirection(0);
        near(up.x, 0, '第 0 軸 x 應為 0');
        near(up.y, 1, '第 0 軸 y 應為 1（朝上）');
        const right = radarAxisDirection(1);
        assert.isTrue(right.x > 0 && right.y > 0, '第 1 軸（智）應在右上');
        for (let i = 0; i < RADAR_AXIS_COUNT; i++) {
            const d = radarAxisDirection(i);
            near(Math.hypot(d.x, d.y), 1, `第 ${i} 軸應為單位向量`);
        }
    });

    suite.test('數值頂點應與草稿 SVG 占位座標一致（力220 智340 統180 政260 魅150，半徑100）', () => {
        const pts = computeRadarValuePoints([220, 340, 180, 260, 150], 100);
        // 草稿以 SVG 座標（y 向下）給出：130,86 194.7,109 151.2,159.1 99.4,172.1 101.5,120.7
        // 這裡以中心為原點、y 朝上，故 y 取反比對。
        const expected = [
            { x: 0, y: 44 },
            { x: 64.7, y: 21.0 },
            { x: 21.2, y: -29.1 },
            { x: -30.6, y: -42.1 },
            { x: -28.5, y: 9.3 },
        ];
        for (let i = 0; i < 5; i++) {
            near(pts[i].x, expected[i].x, `第 ${i} 頂點 x`, 0.05);
            near(pts[i].y, expected[i].y, `第 ${i} 頂點 y`, 0.05);
        }
    });

    suite.test('超過上限的數值頂點應停在外框', () => {
        const pts = computeRadarValuePoints([9999, 0, 0, 0, 0], 100);
        near(Math.hypot(pts[0].x, pts[0].y), 100, '超過上限應貼齊外框半徑');
        near(Math.hypot(pts[1].x, pts[1].y), 0, '0 值應在圓心');
    });

    suite.test('顯示曲線讓小數值更明顯、端點不變（結業畫面 126/123/418/134/104）', () => {
        const lin = computeRadarValuePoints([126, 123, 418, 134, 104], 100);
        const cur = computeRadarValuePoints([126, 123, 418, 134, 104], 100, 500, RADAR_SHAPE_GAMMA);
        for (let i = 0; i < 5; i++) {
            assert.isTrue(Math.hypot(cur[i].x, cur[i].y) > Math.hypot(lin[i].x, lin[i].y), `第 ${i} 頂點應比線性更外`);
        }
        const ends = computeRadarValuePoints([500, 0, 0, 0, 0], 100, 500, RADAR_SHAPE_GAMMA);
        near(Math.hypot(ends[0].x, ends[0].y), 100, '滿值仍貼外框');
        near(Math.hypot(ends[1].x, ends[1].y), 0, '0 值仍在圓心');
    });

    suite.test('格線環應為五邊形且半徑隨 level 線性變化', () => {
        const ring = computeRadarGridRing(0.5, 5, 100);
        assert.equals(5, ring.length, '應有 5 個頂點');
        near(Math.hypot(ring[2].x, ring[2].y), 50, 'level 0.5 的半徑應為 50');
        const clamped = computeRadarGridRing(2, 5, 100);
        near(Math.hypot(clamped[0].x, clamped[0].y), 100, 'level 超過 1 應夾到外框');
    });

    suite.test('色條寬度應依比例計算', () => {
        const widths = computeRadarBarWidths([250, 500, 0, 9999, -1], 200);
        assert.equals(5, widths.length, '應有 5 條');
        near(widths[0], 100, '250/500 × 200 應為 100');
        near(widths[1], 200, '滿上限應為整條寬');
        near(widths[2], 0, '0 應無填色');
        near(widths[3], 200, '超過上限應夾到整條寬');
        near(widths[4], 0, '負數應為 0');
    });

    suite.test('評級字母應依門檻由高到低判定', () => {
        assert.equals('S', gradeLetterForValue(500), '500 應為 S');
        assert.equals('S', gradeLetterForValue(450), '門檻下限含等號');
        assert.equals('B', gradeLetterForValue(349), '349 應為 B（A 門檻為 350）');
        assert.equals('A', gradeLetterForValue(350), '350 應為 A');
        assert.equals('B', gradeLetterForValue(250), '250 應為 B');
        assert.equals('C', gradeLetterForValue(150), '150 應為 C');
        assert.equals('D', gradeLetterForValue(50), '50 應為 D');
        assert.equals('E', gradeLetterForValue(0), '0 應為 E');
        assert.equals('E', gradeLetterForValue(Number.NaN), 'NaN 應為 E');
        assert.equals('', gradeLetterForValue(100, []), '空門檻表應回空字串');
        assert.equals(RADAR_GRADE_TABLE.length, 6, '暫定門檻表應有 6 級');
    });

    suite.test('單維達上限應被標示', () => {
        assert.isTrue(isRadarAtCap(500), '500 應標示上限');
        assert.isTrue(isRadarAtCap(800), '超過上限應標示上限');
        assert.isFalse(isRadarAtCap(499), '499 不應標示上限');
        assert.isFalse(isRadarAtCap(Number.NaN), 'NaN 不應標示上限');
    });

    suite.test('節點沒有 UITransform 時建構也不應拋錯，數值標籤錨點為 (0, 0.5)', () => {
        // 測試樁的 Node 很精簡：補上 addChild／setPosition／destroy，讓子節點掛得上去
        const patch = (n: Node): Node => {
            const o = n as unknown as Record<string, unknown>;
            o.addChild = (c: Node) => { patch(c); (n as unknown as { children: Node[] }).children.push(c); };
            o.setPosition = () => undefined;
            o.destroy = () => undefined;
            o.isValid = true;
            const rawAdd = (n as unknown as { addComponent: (c: unknown) => unknown }).addComponent.bind(n);
            o.addComponent = (c: unknown) => {
                const inst = rawAdd(c) as Record<string, unknown>;
                // 測試樁的 UITransform 沒有 setAnchorPoint，補一個記錄錨點的
                if (c === UITransform) inst.setAnchorPoint = (x: number, y: number) => { inst.anchorX = x; inst.anchorY = y; };
                return inst;
            };
            return n;
        };
        const host = patch(new Node('Host'));
        const draw = new AcademyRadarDraw(host, { radius: 100, barMaxWidth: 200 });
        const valueNodes = host.children.filter((n) => n.name.startsWith('ValueLabel'));
        assert.equals(RADAR_AXIS_COUNT, valueNodes.length, '應有每軸一個數值標籤節點');
        for (const n of valueNodes) {
            const ui = n.getComponent(UITransform);
            assert.isTrue(!!ui, `${n.name} 應補上 UITransform`);
            assert.equals(0, (ui as unknown as { anchorX: number }).anchorX, `${n.name} anchorX 應為 0`);
            assert.equals(0.5, (ui as unknown as { anchorY: number }).anchorY, `${n.name} anchorY 應為 0.5`);
        }
        draw.destroy();
    });

    suite.test('軸名呈現：有圖示只畫圖，缺圖保留文字', () => {
        assert.equals('icon', radarNameMode(true));
        assert.equals('text', radarNameMode(false));
    });

    suite.test('設定圖示後：有圖的軸隱藏文字軸名、缺圖的軸保留文字', () => {
        const stub = (n: Node): Node => {
            const o = n as unknown as Record<string, unknown>;
            o.addChild = (c: Node) => { stub(c); (n as unknown as { children: Node[] }).children.push(c); };
            o.setPosition = () => undefined;
            o.destroy = () => undefined;
            o.isValid = true;
            const rawAdd = (n as unknown as { addComponent: (c: unknown) => unknown }).addComponent.bind(n);
            o.addComponent = (c: unknown) => {
                const inst = rawAdd(c) as Record<string, unknown>;
                if (c === UITransform) inst.setAnchorPoint = (x: number, y: number) => { inst.anchorX = x; inst.anchorY = y; };
                return inst;
            };
            return n;
        };
        const host = stub(new Node('Host'));
        const draw = new AcademyRadarDraw(host, { radius: 100, barMaxWidth: 200, axisNames: ['力', '智', '統', '政', '魅'] });
        const frame = {} as never;
        draw.setIcons([frame, null, frame, null, frame]);
        const icons = host.children.filter((n) => n.name.startsWith('NameIcon'));
        const names = host.children.filter((n) => n.name.startsWith('NameLabel'));
        assert.equals(RADAR_AXIS_COUNT, icons.length, '應有每軸一個圖示節點');
        assert.isTrue(icons[0].active && !icons[1].active && icons[2].active, '有圖的軸顯示圖示');
        assert.isTrue(!names[0].active && names[1].active && !names[2].active && names[3].active, '缺圖的軸保留文字');
        draw.destroy();
    });

    return suite;
}
