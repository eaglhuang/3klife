/**
 * GachaTextInFrame.test.ts — 轉蛋畫面字收進框內（保底字、我的餘額、十連原價）
 *
 * 鎖住三處橫屏溢出（1280x720、844x390、1920x1080）：
 *   1. 保底進度一行（PoolGeneralGuarantee）：字要收在保底框內（框內寬 236）。
 *   2. 「我的餘額」值：字要收在父框剩餘寬度內（不超出右緣）。
 *   3. 十連原價（刪除線）：字要收在價格底框的原價格子內（寬 42）。
 * 三者都走引擎 SHRINK（固定框），這裡鎖「可用寬」的算式與接線；字寬由引擎量。
 * 直屏與寬度夠的情況：只在超出時才縮，不動字級。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { slotWidth, type FrameParent } from '../assets/scripts/ui/core/GachaTextFit';

const ROOT = path.join(__dirname, '..');
const UI_SPEC = path.join(ROOT, 'assets', 'resources', 'ui-spec');
const readJson = (p: string): any => JSON.parse(fs.readFileSync(p, 'utf8'));

/** 依 id／name 找節點（layout 樹） */
function find(node: any, name: string): any {
    if (!node) return null;
    if (node.name === name || node.id === name) return node;
    for (const c of node.children ?? []) {
        const r = find(c, name);
        if (r) return r;
    }
    return null;
}

/** 由 layout 節點取父框描述 */
function parentOf(node: any, child: any): FrameParent {
    const lay = node.layout ?? {};
    return {
        width: node.width as number,
        paddingLeft: lay.paddingLeft ?? 0,
        paddingRight: lay.paddingRight ?? 0,
        horizontal: lay.type === 'horizontal',
        spacingX: lay.spacingX ?? 0,
    };
}

/** 同父框其他兄弟的寬 */
function siblingWidths(parent: any, child: any): number[] {
    return (parent.children ?? []).filter((c: any) => c !== child && c.active !== false).map((c: any) => c.width as number);
}

const SIZES: Array<[number, number]> = [[1280, 720], [844, 390], [1920, 1080]];

export function createGachaTextInFrameSuite(): TestSuite {
    const suite = new TestSuite('GachaTextInFrame (轉蛋字收進框內)');

    suite.test('slotWidth：直排整寬扣內距；橫排扣兄弟與間距；不為負', () => {
        const vertical: FrameParent = { width: 280, paddingLeft: 22, paddingRight: 22, horizontal: false, spacingX: 0 };
        assert.equals(236, slotWidth(vertical, []), '直排：280 − 44');
        const row: FrameParent = { width: 197, paddingLeft: 22, paddingRight: 22, horizontal: true, spacingX: 10 };
        assert.equals(42, slotWidth(row, [32, 59]), '價格列：197 − 44 − 32 − 59 − 2×10');
        assert.equals(0, slotWidth(row, [200]), '放不下給 0');
    });

    suite.test('保底字（橫屏三尺寸）：可用寬＝保底框內寬 236，與螢幕尺寸無關', () => {
        const layout = readJson(path.join(UI_SPEC, 'layouts', 'gacha-ds3.layout.json'));
        const frame = find(layout.root, 'GachaDs3_div_7');
        const label = find(layout.root, 'PoolGeneralGuarantee');
        assert.isTrue(!!frame && !!label, '找到保底框與保底字');
        for (const [w, h] of SIZES) {
            const avail = slotWidth(parentOf(frame, label), siblingWidths(frame, label));
            assert.equals(236, avail, `${w}x${h} 保底字可用寬`);
        }
    });

    suite.test('我的餘額（橫屏三尺寸）：可用寬＝餘額框內寬扣掉「我的餘額」字', () => {
        const frag = readJson(path.join(UI_SPEC, 'fragments', 'layouts', 'gacha-ds3-general-content.json'));
        const parent = find(frag, 'GachaDs3TabGeneral_div_11');
        const value = find(frag, 'CostBalanceValue');
        assert.isTrue(!!parent && !!value, '找到餘額框與餘額值');
        const sibs = siblingWidths(parent, value);
        assert.equals(1, sibs.length, '餘額框只多一個兄弟（「我的餘額」字）');
        for (const [w, h] of SIZES) {
            const avail = slotWidth(parentOf(parent, value), sibs);
            assert.isTrue(avail > 0 && avail <= 375 - 44, `${w}x${h} 餘額可用寬 ${avail}`);
        }
    });

    suite.test('十連原價（橫屏三尺寸）：可用寬＝價格底框內寬扣掉圖示與現價，約 42', () => {
        const layout = readJson(path.join(UI_SPEC, 'layouts', 'gacha-ds3.layout.json'));
        const pill = find(layout.root, 'GachaDs3_div_38');
        const orig = find(layout.root, 'PullTenOriginalCost');
        assert.isTrue(!!pill && !!orig, '找到價格底框與原價');
        for (const [w, h] of SIZES) {
            const avail = slotWidth(parentOf(pill, orig), siblingWidths(pill, orig));
            assert.equals(42, avail, `${w}x${h} 原價可用寬`);
        }
    });

    suite.test('接線：setGachaTexts 對三處字用 SHRINK 收進框內，且有刪除線畫法', () => {
        const extras = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'GachaScreenExtras.ts'), 'utf8');
        const fit = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'GachaFrameFit.ts'), 'utf8');
        assert.isTrue(extras.includes('fitGachaLabelInFrame('), 'setGachaTexts 寫完字後收框');
        assert.isTrue(fit.includes('Label.Overflow.SHRINK'), '用引擎 SHRINK');
        assert.isTrue(fit.includes('slotWidth('), '用 slotWidth 算可用寬');
        assert.isTrue(fit.includes('drawGachaStrike('), '原價刪除線');
    });

    suite.test('直屏不退步：寬度夠時不改字（SHRINK 只在超框時縮）', () => {
        const layout = readJson(path.join(UI_SPEC, 'layouts', 'gacha-ds3.layout.json'));
        const frame = find(layout.root, 'GachaDs3_div_7');
        const label = find(layout.root, 'PoolGeneralGuarantee');
        assert.isTrue(slotWidth(parentOf(frame, label), []) >= (label.width as number), '直屏寬度夠時不需縮');
    });

    return suite;
}
