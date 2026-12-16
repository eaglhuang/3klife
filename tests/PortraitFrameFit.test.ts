/**
 * PortraitFrameFit.test.ts — 立繪依臉部標記擺進框（PROG-2-1126 規格；UI-2-0160 名將登場框）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { PORTRAIT_FRAME_SPEC, SHOWCASE_PORTRAIT_SPEC, buildPortraitHeadReference, fitPortraitByHead, fitPortraitInFrame, mergeBodyCenters } from '../assets/scripts/ui/core/PortraitFrameFit';

const FACE = { top: 100, chin: 200, eyeY: 150, cx: 400 };

export function createPortraitFrameFitSuite(): TestSuite {
    const suite = new TestSuite('PortraitFrameFit');

    suite.test('臉高縮放到規格、臉置中、眼睛落在框頂下 eyeFromTop', () => {
        const spec = SHOWCASE_PORTRAIT_SPEC;
        const place = fitPortraitInFrame(800, 1600, FACE, spec);
        const scale = spec.faceHeight / 100;
        assert.equals(place.height, 1600 * scale, '等比縮放');
        assert.equals(place.x, 0, '臉在圖中線，水平置中');
        // 眼睛的框內座標（框中心為原點，y 向上）
        const eyeY = place.y + (1600 / 2 - FACE.eyeY) * scale;
        assert.equals(eyeY, spec.frameHeight / 2 - spec.eyeFromTop, '眼睛高度');
    });

    suite.test('頭頂齊平：不同大小、不同頭頂位置的立繪，頭頂同 y、身高同高、頭中線在框中線', () => {
        const bounds = {
            'cao-cao': { w: 1024, h: 1536, top: 9, bottom: 1517, cx: 513, headTop: 11, headCx: 518 },
            'liu-bei': { w: 1024, h: 1536, top: 18, bottom: 1517, cx: 520, headTop: 21, headCx: 492 },
        };
        const ref = buildPortraitHeadReference(bounds)!;
        const small = { w: 512, h: 768, top: 5, bottom: 700, cx: 240, headTop: 60, headCx: 200 };
        const big = { w: 1024, h: 1536, top: 0, bottom: 1400, cx: 500, headTop: 250, headCx: 520 };
        for (const b of [bounds['cao-cao'], small, big]) {
            const p = fitPortraitByHead(b, ref)!;
            const scale = p.height / b.h;
            const headY = p.y + (b.h / 2 - b.headTop) * scale; // 框中心為原點、y 向上
            assert.equals(Math.abs(headY - (PORTRAIT_FRAME_SPEC.frameHeight / 2 - ref.headTopFromFrameTop)) < 1e-6, true, '頭頂同高');
            assert.equals(Math.abs((b.bottom - b.headTop) * scale - ref.bodyHeight) < 1e-6, true, '身高同高');
            assert.equals(Math.abs(p.x + (b.headCx - b.w / 2) * scale) < 1e-6, true, '頭中線置中');
        }
    });

    suite.test('缺標準人物量測時沒有基準（呼叫端退回臉部標記）', () => {
        assert.equals(buildPortraitHeadReference({}), null, '無基準');
    });

    suite.test('名將登場框的臉比六框大，框也較寬', () => {
        assert.equals(SHOWCASE_PORTRAIT_SPEC.faceHeight > PORTRAIT_FRAME_SPEC.faceHeight, true, '臉較大');
        assert.equals(SHOWCASE_PORTRAIT_SPEC.frameWidth > PORTRAIT_FRAME_SPEC.frameWidth, true, '框較寬');
    });

    suite.test('標記超出圖範圍時改用估算，不會用到錯的標記', () => {
        const place = fitPortraitInFrame(800, 1600, { top: 100, chin: 2000, eyeY: 150, cx: 400 }, SHOWCASE_PORTRAIT_SPEC);
        assert.equals(place.x, 0, '估算臉在中線');
        assert.equals(Math.round(place.height), Math.round(1600 * (90 / (1600 * 0.065))), '依估算臉高縮放');
    });


    // ---- 身體中線對位（PROG-2-12382：大喬身體偏右，紅顏展示卡） ----
    const readData = (name: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', name), 'utf8'));
    const BODY_IDS = ['da-qiao', 'xiao-qiao', 'zhen-ji', 'huang-yue-ying', 'cai-yan'];

    suite.test('身體中線：五位紅顏的頸胸腰中線落在卡片中線 3% 卡寬內，臉不出框、圖蓋滿框', () => {
        const bounds = mergeBodyCenters(readData('general-portrait-bounds.json').portraits, readData('general-body-centers.json'));
        const ref = buildPortraitHeadReference(bounds)!;
        const spec = PORTRAIT_FRAME_SPEC;
        for (const id of BODY_IDS) {
            const b = bounds[id];
            const p = fitPortraitByHead(b, ref, spec, true)!;
            const s = p.width / b.w;
            const frameX = (px: number): number => spec.frameWidth / 2 + p.x + (px - b.w / 2) * s;
            const off = Math.abs(frameX(b.bodyCx!) - spec.frameWidth / 2) / spec.frameWidth;
            assert.equals(off <= 0.03, true, `${id} 身體中線偏離 ${(off * 100).toFixed(1)}%`);
            assert.equals(frameX(b.faceL!) >= 0 && frameX(b.faceR!) <= spec.frameWidth, true, `${id} 臉不可出框`);
            assert.equals(frameX(0) <= 0 && frameX(b.w) >= spec.frameWidth, true, `${id} 圖要蓋滿框，不露空白邊`);
        }
    });

    suite.test('身體中線：資料檔的 bodyCx 等於頸胸腰三值平均，且大喬不再用頭中線', () => {
        const doc = readData('general-body-centers.json');
        for (const id of BODY_IDS) {
            const c = doc.centers[id];
            assert.equals(Math.abs(c.bodyCx - (c.neck + c.chest + c.waist) / 3) < 0.1, true, `${id} bodyCx 應為平均`);
        }
        const bounds = readData('general-portrait-bounds.json').portraits;
        const ref = buildPortraitHeadReference(bounds)!;
        const head = fitPortraitByHead(bounds['da-qiao'], ref, PORTRAIT_FRAME_SPEC)!;
        const body = fitPortraitByHead(mergeBodyCenters(bounds, doc)['da-qiao'], ref, PORTRAIT_FRAME_SPEC, true)!;
        assert.equals(body.x < head.x - 30, true, '大喬身體在頭右邊，對齊身體後立繪要明顯往左移');
    });

    suite.test('身體中線：沒開 alignBody、或沒有中線資料，位置與舊算法完全相同（其他畫面不被移動）', () => {
        const bounds = readData('general-portrait-bounds.json').portraits;
        const merged = mergeBodyCenters(bounds, readData('general-body-centers.json'));
        const ref = buildPortraitHeadReference(bounds)!;
        for (const id of Object.keys(bounds)) {
            const old = fitPortraitByHead(bounds[id], ref)!;
            const off = fitPortraitByHead(merged[id], ref)!;
            const noData = fitPortraitByHead(merged[id], ref, PORTRAIT_FRAME_SPEC, true)!;
            assert.equals(off.x, old.x, `${id} 沒開 alignBody 不可動`);
            if (!BODY_IDS.includes(id)) assert.equals(noData.x, old.x, `${id} 沒資料維持頭中線`);
        }
        assert.equals(merged['cao-cao'], bounds['cao-cao'], '沒資料的武將原物件保留');
        assert.equals(mergeBodyCenters(bounds, null)['da-qiao'], bounds['da-qiao'], '資料檔缺失時不影響');
    });

    suite.test('身體中線：平移被臉邊界與圖寬限制，不會把臉或空白推進框', () => {
        const ref = { headTopFromFrameTop: 100, bodyHeight: 500 };
        const base = { w: 1000, h: 1500, top: 0, bottom: 1500, cx: 500, headTop: 0, headCx: 500 };
        const spec = PORTRAIT_FRAME_SPEC;
        const s = 500 / 1500;
        // 身體在最右、臉在最左：要平移 (500-900)*s = -133，但臉左緣 300 不能出框
        const p = fitPortraitByHead({ ...base, bodyCx: 900, faceL: 300, faceR: 400 }, ref, spec, true)!;
        const faceLeft = spec.frameWidth / 2 + p.x + (300 - 500) * s;
        assert.equals(faceLeft >= 0, true, '臉左緣不出框');
        // 沒有臉資料時仍限制圖寬蓋滿框：寬 333、框 250，最多平移 41.7
        const q = fitPortraitByHead({ ...base, bodyCx: 1000 }, ref, spec, true)!;
        assert.equals(Math.abs(q.x) <= (1000 * s - spec.frameWidth) / 2 + 1e-9, true, '不露空白邊');
    });

    return suite;
}
