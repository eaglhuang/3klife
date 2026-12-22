/** FigureStoryBust — 劇情大頭：半身像／立繪依圖種裁頭肩、微調表、不去邊（PROG-2-12766） */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    figureStoryScreen, storyBustCrop, storyBustPlace, storyHeadCropAdjust, storyHeadRatio,
    type FigureStoryPerson, type FigureStoryView,
} from '../assets/scripts/ui/coreux/FigureStoryLayout';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const near = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) < eps;

const SIZES: ReadonlyArray<readonly [number, number]> = [[720, 800], [600, 540], [420, 480], [560, 500], [600, 800], [700, 800], [300, 1000], [1024, 512]];

export function createFigureStoryBustSuite(): TestSuite {
    const suite = new TestSuite('FigureStoryBust（劇情大頭半身像裁頭肩）');

    suite.test('裁切框是正方形、不超出圖、水平置中（不變形）', () => {
        for (const [w, h] of SIZES) {
            const c = storyBustCrop(w, h, 'bust');
            assert.isTrue(c.x >= 0 && c.y === 0, `${w}x${h} 不可超出圖`);
            assert.isTrue(c.x + c.side <= w && c.y + c.side <= h, `${w}x${h} 裁切框超出圖`);
            assert.isTrue(Math.abs(c.x + c.side / 2 - w / 2) <= 0.5, `${w}x${h} 要水平置中`);
        }
    });

    suite.test('依圖種挑比例：真半身（高 < 700）0.75；腿部以上（高 ≥ 700）0.42；全身立繪 0.28', () => {
        assert.isTrue(near(storyHeadRatio(540, 'bust'), 0.75), '600×540 真半身');
        assert.isTrue(near(storyHeadRatio(480, 'bust'), 0.75), '420×480 真半身');
        assert.isTrue(near(storyHeadRatio(800, 'bust'), 0.42), '720×800 腿部以上');
        assert.isTrue(near(storyHeadRatio(699, 'bust'), 0.75), '699 仍是真半身');
        assert.isTrue(near(storyHeadRatio(700, 'bust'), 0.42), '700 起算腿部以上');
        assert.isTrue(near(storyHeadRatio(1536, 'portrait'), 0.28), '立繪固定 0.28');
    });

    suite.test('720×800 腿部以上半身像：邊長 = 圖高×0.42（336），頂端對齊圖頂、水平置中', () => {
        const c = storyBustCrop(720, 800, 'bust');
        assert.equals(336, c.side);
        assert.equals(192, c.x);
        assert.equals(0, c.y);
    });

    suite.test('全身立繪 1024×1536：邊長 = 圖高×0.28（430），不用半身比例', () => {
        const c = storyBustCrop(1024, 1536, 'portrait');
        assert.equals(430, c.side);
        assert.equals(297, c.x);
        assert.equals(0, c.y);
    });

    suite.test('很窄的直長圖：邊長受圖寬限制，仍是正方形', () => {
        const c = storyBustCrop(300, 1000, 'bust');
        assert.equals(300, c.side);
        assert.equals(0, c.x);
    });

    suite.test('微調表：zhang_xing_cai_bust 的 cx 改變水平位置；查不到的圖回 undefined', () => {
        const adj = storyHeadCropAdjust('sprites/generals/bust/zhang_xing_cai_bust.png');
        assert.equals(0.34, adj?.cx ?? -1);
        assert.isTrue(storyHeadCropAdjust('sprites/generals/bust/cao_cao_bust') === undefined);
        const c = storyBustCrop(560, 500, 'bust', adj);
        assert.equals(375, c.side);
        assert.isTrue(c.x >= 0 && c.x + c.side <= 560, '微調後仍不出圖');
    });

    suite.test('裁切框對應到視窗的四邊：左右上下剛好貼齊方框，圖不變形', () => {
        for (const [w, h] of SIZES) {
            const c = storyBustCrop(w, h, 'bust');
            const view = 100;
            const p = storyBustPlace(w, h, c, view);
            const k = p.w / w;
            assert.isTrue(near(p.h / h, k), `${w}x${h} 等比縮放`);
            assert.isTrue(near(k * c.side, view), `${w}x${h} 裁切框邊長要等於視窗`);
            assert.isTrue(near(p.dx + (c.x - w / 2) * k, -view / 2), `${w}x${h} 左緣`);
            assert.isTrue(near(p.dy + (h / 2 - c.y) * k, view / 2), `${w}x${h} 上緣`);
        }
    });

    suite.test('說話的人大頭是唯一的 bust（且是方框）；其他人維持小頭像', () => {
        const people: FigureStoryPerson[] = [0, 1, 2].map((i) => ({ id: `p${i}`, headId: 'zhang-fei', name: `人${i}` }));
        const v: FigureStoryView = {
            bg: 'life/scenes/mkt_smithy', shopName: '鐵匠鋪', people, speakerId: 'p1',
            line: '測試台詞', actions: ['做事'], leaveLabel: '離開',
        };
        for (const [w, h] of [[390, 844], [1024, 768]] as const) {
            const { items } = figureStoryScreen(w, h, v);
            const heads = items.filter((d): d is Extract<UxItem, { k: 'head' }> => d.k === 'head');
            assert.equals(3, heads.length);
            const busts = heads.filter((d) => d.bust);
            assert.equals(1, busts.length, `${w}x${h} 只有說話的人用半身像`);
            assert.isTrue(!!busts[0].square, '半身像只用在方框大頭');
            const small = heads.filter((d) => !d.bust);
            assert.isTrue(small.every((d) => d.w < busts[0].w), '說話的人是最大的大頭');
        }
    });

    suite.test('接線：大頭的半身像 Sprite 關掉去邊（trim=false），否則版面會變形偏移', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'coreux', 'UxPainter.ts'), 'utf8');
        assert.isTrue(src.indexOf('bustImg.trim = false') >= 0, 'UxPainter 要設 bustImg.trim = false');
    });

    const HEAD_DATA_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'story-head-crop.json');
    const GENERALS = path.join(__dirname, '..', 'assets', 'resources', 'sprites', 'generals');
    /** 讀 PNG 檔頭的寬高（IHDR，不解碼） */
    const pngSize = (file: string): [number, number] => {
        const b = fs.readFileSync(file);
        return [b.readUInt32BE(16), b.readUInt32BE(20)];
    };
    const headEntries = (): Record<string, { cx?: number; top?: number; ratio?: number }> =>
        JSON.parse(fs.readFileSync(HEAD_DATA_PATH, 'utf8')).entries;

    suite.test('微調表：立繪與高 bust 查得到資料；真半身沒列的圖查不到（走統一比例）', () => {
        assert.isTrue(storyHeadCropAdjust('sprites/generals/zhuge_liang_portrait.png') !== undefined, '立繪 zhuge_liang_portrait 有資料');
        assert.isTrue(storyHeadCropAdjust('sprites/generals/bust/lu_bu_bust.png') !== undefined, '高 bust lu_bu_bust 有資料');
        assert.isTrue(storyHeadCropAdjust('sprites/generals/bust/no_such_bust.png') === undefined, '沒列的圖回 undefined');
        assert.isTrue(Object.keys(headEntries()).length >= 200, '資料至少 200 筆（立繪 + 高 bust）');
    });

    suite.test('資料：每筆的裁切框都在圖內（邊長 ≥1、x/y ≥0、不超出右下）', () => {
        let checked = 0;
        for (const [k, e] of Object.entries(headEntries())) {
            if (e.ratio === undefined) continue; // zhang_xing_cai_bust 只調 cx，沿用統一比例
            const isBust = k.endsWith('_bust');
            const file = isBust ? path.join(GENERALS, 'bust', `${k}.png`) : path.join(GENERALS, `${k}.png`);
            if (!fs.existsSync(file)) continue;
            const [w, h] = pngSize(file);
            const c = storyBustCrop(w, h, isBust ? 'bust' : 'portrait', e);
            assert.isTrue(c.side >= 1 && c.x >= 0 && c.y >= 0 && c.x + c.side <= w && c.y + c.side <= h, `${k} 裁切框在圖內`);
            checked++;
        }
        assert.isTrue(checked >= 200, `實際檢查 ${checked} 筆`);
    });

    suite.test('校正檔：每筆都有對應圖，未刪除的框在圖內', () => {
        const manualPath = path.join(__dirname, '..', 'tools_node', 'gen-story-head-crop-manual.json');
        const manual: Record<string, { cx?: number; top?: number; ratio?: number; drop?: boolean }> = JSON.parse(fs.readFileSync(manualPath, 'utf8'));
        const entries = headEntries();
        let n = 0;
        for (const [k, v] of Object.entries(manual)) {
            const isBust = k.endsWith('_bust');
            const file = isBust ? path.join(GENERALS, 'bust', `${k}.png`) : path.join(GENERALS, `${k}.png`);
            assert.isTrue(fs.existsSync(file), `${k} 要有對應圖`);
            if (v.drop) continue;
            const e = entries[k];
            assert.isTrue(e !== undefined, `${k} 校正後應在資料內`);
            const [w, h] = pngSize(file);
            const c = storyBustCrop(w, h, isBust ? 'bust' : 'portrait', e);
            assert.isTrue(c.x >= 0 && c.y >= 0 && c.x + c.side <= w && c.y + c.side <= h, `${k} 框在圖內`);
            n++;
        }
        assert.isTrue(n >= 1, '至少一筆未刪除的校正');
    });

    suite.test('校正回填：wu_tugu、wang_shuang、xu_zhu 立繪有手調框（不在刪除名單）', () => {
        const entries = headEntries();
        for (const k of ['wu_tugu_portrait', 'wang_shuang_portrait', 'xu_zhu_portrait']) {
            assert.isTrue(entries[k] !== undefined && entries[k].ratio !== undefined, `${k} 要有手調 ratio`);
        }
    });

    suite.test('沒列的圖走統一比例：裁切框與不帶微調時相同', () => {
        for (const [w, h] of SIZES) {
            for (const kind of ['bust', 'portrait'] as const) {
                const plain = storyBustCrop(w, h, kind);
                const via = storyBustCrop(w, h, kind, storyHeadCropAdjust('sprites/generals/bust/no_such_bust.png'));
                assert.equals(plain.side, via.side, `${kind} ${w}x${h} 邊長`);
                assert.equals(plain.x, via.x, `${kind} ${w}x${h} x`);
                assert.equals(plain.y, via.y, `${kind} ${w}x${h} y`);
            }
        }
    });

    return suite;
}
