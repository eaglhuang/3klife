/**
 * 六個頁面的關閉鈕在右上角（issue 5484 ②）：job-change、mercenary-panel、relation-graph、
 * wish-altar 不在此列（見回報）、spirit-codex、honor-wall-panel（含直屏）。
 * 鎖住：錨在右上（top + right，無 left／bottom／中心錨）；關閉鈕矩形不蓋到同卡的按鈕與標題。
 * 英靈圖鑑字級：引用大廳 token（mp.label.title 32/40、mp.label.body 24/30、mp.label.button 22/28）。
 */
import { assert, TestSuite } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

interface Box { id?: string; widget?: Record<string, number | boolean>; width?: number; height?: number; children?: Box[] }
interface Rect { x0: number; x1: number; y0: number; y1: number }

const UI = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec');

function readLayout(file: string): Box {
    const json = JSON.parse(fs.readFileSync(path.join(UI, 'layouts', file), 'utf8')) as { root: Box };
    return json.root;
}

function findById(node: Box, id: string): { node: Box; parent: Box } | null {
    for (const child of node.children ?? []) {
        if (child.id === id) return { node: child, parent: node };
        const hit = findById(child, id);
        if (hit) return hit;
    }
    return null;
}

function rectIn(node: Box, parentWidth: number, parentHeight: number): Rect {
    const w = node.widget ?? {};
    const width = node.width ?? 0;
    const height = node.height ?? 0;
    const x0 = typeof w.left === 'number' ? w.left : typeof w.right === 'number' ? parentWidth - w.right - width : (parentWidth - width) / 2;
    const y0 = typeof w.top === 'number' ? w.top : typeof w.bottom === 'number' ? parentHeight - w.bottom - height : (parentHeight - height) / 2;
    return { x0, x1: x0 + width, y0, y1: y0 + height };
}

function overlaps(a: Rect, b: Rect): boolean {
    return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** 關閉鈕：錨在右上，且不蓋到同一父層的其他子節點（按鈕與標題）。 */
function assertTopRightClose(file: string, closeId: string, siblingIds: string[]): void {
    const root = readLayout(file);
    const hit = findById(root, closeId);
    assert.isTrue(hit !== null, `${file} 應有 ${closeId}`);
    const w = hit!.node.widget ?? {};
    assert.isTrue(typeof w.top === 'number' && typeof w.right === 'number', `${file} ${closeId} 應錨右上`);
    assert.isTrue(w.left === undefined && w.bottom === undefined && w.hCenter === undefined && w.vCenter === undefined, `${file} ${closeId} 不應再錨其他邊`);
    const parent = hit!.parent;
    const pw = parent.width ?? 0;
    const ph = parent.height ?? 0;
    if (!pw || !ph) return;
    const close = rectIn(hit!.node, pw, ph);
    for (const id of siblingIds) {
        const sib = findById(root, id);
        if (!sib) continue;
        assert.isFalse(overlaps(close, rectIn(sib.node, pw, ph)), `${file}：關閉鈕不應蓋到 ${id}`);
    }
}

export function createCloseTopRightSixScreensSuite(): TestSuite {
    const suite = new TestSuite('CloseTopRightSixScreens (關閉鈕右上，issue 5484)');

    suite.test('job-change 關閉鈕在右上（不動）', () => {
        assertTopRightClose('job-change-main.json', 'btnCloseJob', []);
    });

    suite.test('relation-graph 關閉鈕在右上（已在右上，不動）', () => {
        assertTopRightClose('relation-graph-main.json', 'btnClose', []);
    });

    suite.test('mercenary-panel 關閉鈕由左錨改右上，不蓋到「前往結義堂」與標題', () => {
        assertTopRightClose('mercenary-panel-main.json', 'btnClose', ['btnOpenOathHall', 'mercPanelTitle', 'btnMercHire', 'btnMercHireFemale']);
    });

    suite.test('spirit-codex 關閉鈕由底中移到右上，不蓋到標題與詳情按鈕', () => {
        assertTopRightClose('spirit-codex-main.json', 'btnCloseSpiritCodex', [
            'spiritCodexTitle', 'btnSpiritDetail0', 'btnSpiritDetail1', 'btnSpiritDetail2', 'btnSpiritDetail3', 'btnSpiritDetail4', 'btnSpiritDetail5',
        ]);
    });

    suite.test('honor-wall 關閉鈕在右上（橫屏與直屏，不動）', () => {
        assertTopRightClose('honor-wall-panel-main.json', 'btnCloseHonorWall', []);
        assertTopRightClose('honor-wall-panel-main.portrait.json', 'btnCloseHonorWall', []);
    });

    suite.test('英靈圖鑑字級引用大廳 token（mp.label.title 32/40、mp.label.body 24/30、mp.label.button 22/28）', () => {
        const skin = JSON.parse(fs.readFileSync(path.join(UI, 'skins', 'spirit-codex-screen.skin.json'), 'utf8')) as { slots: Record<string, { fontSize: number; lineHeight: number }> };
        assert.equals(32, skin.slots['codex.label.title'].fontSize);
        assert.equals(40, skin.slots['codex.label.title'].lineHeight);
        assert.equals(24, skin.slots['codex.label.body'].fontSize);
        assert.equals(30, skin.slots['codex.label.body'].lineHeight);
        assert.equals(22, skin.slots['codex.label.button'].fontSize);
        assert.equals(28, skin.slots['codex.label.button'].lineHeight);
    });

    suite.test('英靈圖鑑關閉鈕文字框高度與大廳關閉鈕相同（40）', () => {
        const hit = findById(readLayout('spirit-codex-main.json'), 'closeSpiritCodexLabel');
        assert.equals(40, hit!.node.height);
    });

    suite.test('wish-altar 關閉鈕移出 waButtonRow，錨右上（橫屏），不蓋到許願祭壇卡片的按鈕列', () => {
        const file = 'wish-altar-main.json';
        const root = readLayout(file);
        const hit = findById(root, 'btnClose');
        assert.isTrue(hit !== null, '橫屏應有 btnClose');
        assert.equals('wishAltarRoot', root.id as string);
        assert.isTrue(findById(findById(root, 'waButtonRow')!.node, 'btnClose') === null, 'btnClose 不應仍在 waButtonRow 內');
        assert.isTrue(hit!.parent === root, 'btnClose 應是 wishAltarRoot 的直屬子節點（controller 以節點名取用）');
        assertTopRightClose(file, 'btnClose', ['wishAltarCard']);
        const w = hit!.node.widget ?? {};
        assert.equals(16, w.top as number);
        assert.equals(48, w.right as number);
        // 橫屏：關閉鈕矩形不與置中卡片（1000×768）重疊
        const close = rectIn(hit!.node, 1920, 1080);
        const card = rectIn(findById(root, 'wishAltarCard')!.node, 1920, 1080);
        assert.isFalse(overlaps(close, card), '橫屏關閉鈕不應蓋到卡片');
    });

    suite.test('wish-altar 直屏關閉鈕錨右上，不蓋到標題（標題寬 800）與按鈕列', () => {
        const file = 'wish-altar-main.portrait.json';
        const root = readLayout(file);
        const hit = findById(root, 'btnClose');
        assert.isTrue(hit !== null, '直屏應有 btnClose');
        assert.isTrue(findById(findById(root, 'waButtonRow')!.node, 'btnClose') === null, '直屏 btnClose 不應仍在 waButtonRow 內');
        assert.isTrue(hit!.parent === root, '直屏 btnClose 應是 wishAltarRoot 的直屬子節點');
        const w = hit!.node.widget ?? {};
        assert.isTrue(typeof w.top === 'number' && typeof w.right === 'number' && w.left === undefined, '直屏應錨右上');
        // 卡片 top 32 + paddingTop 24 = 標題列起點 56；關閉鈕 y1 = top + height 需 ≤ 56
        // 標題寬 800（x 56..856）：關閉鈕（寬 160，x 880..1040）不與標題重疊
        const titleX1 = 32 + 24 + 800;
        const close = rectIn(hit!.node, 1080, 1920);
        assert.isTrue(close.x0 >= titleX1, `直屏關閉鈕 x0=${close.x0} 不應蓋到標題（x1 ${titleX1}）`);
        assert.equals(160, hit!.node.width as number);
        assert.equals(120, hit!.node.height as number);
        assert.isTrue(close.x1 <= 1080 - 40 && close.x0 >= 0, '直屏關閉鈕在畫面內');
    });

    return suite;
}
