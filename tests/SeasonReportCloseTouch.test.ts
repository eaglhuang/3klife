/**
 * SeasonReport 關閉鈕觸控測試（PROG-2-12494 併入）：
 * 季度戰報（season-report-main）在直屏 375 寬時，關閉鈕需 ≥ 44 螢幕 px。
 * 直屏縮放：設計寬 1080 對應 375 螢幕 px，故設計 px ≥ 44 × 1080 / 375 ≈ 127。
 * 另驗標題列水平排版總寬不超過卡片寬 800（避免關閉鈕被擠出卡片）。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const LAYOUT_PATH = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'layouts', 'season-report-main.json');
const PORTRAIT_DESIGN_WIDTH = 1080;
const SCREEN_WIDTH = 375;
const MIN_TOUCH_PX = 44;
const CARD_WIDTH = 800;

type Node = { name?: string; width?: unknown; height?: unknown; children?: Node[]; layout?: { paddingLeft?: number; paddingRight?: number; spacing?: number } };

function findNode(root: Node, name: string): Node | null {
    if (root.name === name) return root;
    for (const c of root.children ?? []) {
        const hit = findNode(c, name);
        if (hit) return hit;
    }
    return null;
}

export function createSeasonReportCloseTouchSuite(): TestSuite {
    const suite = new TestSuite('SeasonReportCloseTouch');
    const layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, 'utf-8')) as { root: Node };
    const header = findNode(layout.root, 'HeaderBar');
    const close = findNode(layout.root, 'BtnClose');
    const titleLabel = findNode(layout.root, 'TitleLabel');
    const seasonLabel = findNode(layout.root, 'SeasonLabel');

    suite.test('關閉鈕在 375 寬直屏下觸控尺寸 ≥ 44 螢幕 px', () => {
        assert.isTrue(!!close, '找到 BtnClose');
        const minDesign = Math.ceil((MIN_TOUCH_PX * PORTRAIT_DESIGN_WIDTH) / SCREEN_WIDTH);
        const w = Number(close!.width);
        const h = Number(close!.height);
        assert.isTrue(w >= minDesign, `寬 ${w} ≥ ${minDesign}`);
        assert.isTrue(h >= minDesign, `高 ${h} ≥ ${minDesign}`);
    });

    suite.test('標題列水平排版總寬不超過卡片寬 800', () => {
        assert.isTrue(!!header && !!titleLabel && !!seasonLabel && !!close, '找到標題列各節點');
        const pad = header!.layout?.paddingLeft ?? 0;
        const padR = header!.layout?.paddingRight ?? 0;
        const gap = header!.layout?.spacing ?? 0;
        const total = pad + padR + Number(titleLabel!.width) + Number(seasonLabel!.width) + Number(close!.width) + gap * 2;
        assert.isTrue(total <= CARD_WIDTH, `總寬 ${total} ≤ ${CARD_WIDTH}`);
    });

    return suite;
}

if (require.main === module) {
    void createSeasonReportCloseTouchSuite().run().then((results) => {
        const failed = results.filter((r) => !r.passed);
        for (const r of results) console.log(`${r.passed ? 'PASS' : 'FAIL'} ${r.caseName}`);
        console.log(`${results.length - failed.length}/${results.length} passed`);
        if (failed.length > 0) process.exitCode = 1;
    });
}
