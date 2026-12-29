/**
 * LineageTreeFaces5457.test.ts — 傳承頁 7 格有頭像、未知格放剪影、卡片與外框留邊（issue 5457）
 */
import * as fs from 'fs';
import * as path from 'path';
import { buildLineageTreePageViewModel } from '../assets/scripts/core/systems/LineageTreePageModel';
import {
    LINEAGE_CARD_EDGE_PAD, lineageCardArtLayout, lineageCellCenter, lineageCellSize, lineageClampCardCenter, lineagePageMetrics,
} from '../assets/scripts/ui/components/lineage/LineageTreeCellLayout';
import { TestSuite, assert } from './TestRunner';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

/** 宿主：橫 1280×720、直 390×844（遊戲設計尺寸）；傳承頁本體高 = 整頁高 − 分頁列 − 頁尾 */
const HOSTS: ReadonlyArray<{ name: string; w: number; h: number }> = [
    { name: '橫 1280×720', w: 1280, h: 720 },
    { name: '直 390×844', w: 390, h: 844 },
];

function fullPage() {
    return buildLineageTreePageViewModel({
        self: { id: 's', name: '趙雲' },
        mentors: [
            { id: 'm1', name: '甲', predecessors: [{ id: 'p1', name: 'a' }, { id: 'p2', name: 'b' }] as const },
            { id: 'm2', name: '乙', predecessors: [{ id: 'p3', name: 'c' }, { id: 'p4', name: 'd' }] as const },
        ] as const,
    });
}

export function createLineageTreeFaces5457Suite(): TestSuite {
    const suite = new TestSuite('LineageTreeFaces5457');

    suite.test('卡片有頭像：橫式頭像在左、文字在右，兩者不重疊且都在卡內', () => {
        const w = 230, h = 120;
        const lay = lineageCardArtLayout(w, h);
        const artL = lay.avatarX - lay.size / 2, artR = lay.avatarX + lay.size / 2;
        const textL = lay.textX - lay.textW / 2, textR = lay.textX + lay.textW / 2;
        assert.isTrue(artL >= -w / 2 + LINEAGE_CARD_EDGE_PAD / 4, '頭像貼到左框');
        assert.isTrue(artR <= textL, '頭像與文字重疊');
        assert.isTrue(textR <= w / 2, '文字出框');
        assert.isTrue(lay.size <= h, '頭像高於卡');
    });

    suite.test('卡片有頭像：直式（窄卡）頭像在上、文字在下，不重疊且在卡內', () => {
        const w = 90, h = 200;
        const lay = lineageCardArtLayout(w, h);
        const artBottom = lay.avatarY - lay.size / 2;
        const textTop = lay.textY + lay.textH / 2;
        const textBottom = lay.textY - lay.textH / 2;
        assert.isTrue(lay.avatarY + lay.size / 2 <= h / 2, '頭像出上框');
        assert.isTrue(textTop <= artBottom, '頭像與文字重疊');
        assert.isTrue(textBottom >= -h / 2, '文字出下框');
        assert.isTrue(lay.size <= w, '頭像寬於卡');
    });

    suite.test('七格卡片與外框留邊：兩種宿主下中心被夾回，卡緣離外框至少 LINEAGE_CARD_EDGE_PAD', () => {
        for (const host of HOSTS) {
            const m = lineagePageMetrics(host.w, host.h);
            const bodyH = host.h - m.tabH - m.footerH;
            const size = lineageCellSize(host.w, bodyH);
            const cell = { width: m.cell.width, height: m.cell.height };
            for (const c of fullPage().cells) {
                const raw = lineageCellCenter(c.xFrac, c.yFrac, host.w, bodyH, m.reserve);
                const p = lineageClampCardCenter(raw.x, raw.y, cell.width, cell.height, host.w, bodyH);
                const right = p.x + cell.width / 2, left = p.x - cell.width / 2;
                const top = p.y + cell.height / 2, bottom = p.y - cell.height / 2;
                assert.isTrue(right <= host.w / 2 - LINEAGE_CARD_EDGE_PAD + 1e-6, `${host.name} 第 ${c.slot} 格右緣貼框`);
                assert.isTrue(left >= -host.w / 2 + LINEAGE_CARD_EDGE_PAD - 1e-6, `${host.name} 第 ${c.slot} 格左緣貼框`);
                assert.isTrue(top <= bodyH / 2 - LINEAGE_CARD_EDGE_PAD + 1e-6, `${host.name} 第 ${c.slot} 格上緣貼框`);
                assert.isTrue(bottom >= -bodyH / 2 + LINEAGE_CARD_EDGE_PAD - 1e-6, `${host.name} 第 ${c.slot} 格下緣貼框`);
                assert.isTrue(size.width > 0);
            }
        }
    });

    suite.test('夾回不改變已在框內的卡（中央的本人格位置不動）', () => {
        const p = lineageClampCardCenter(0, 100, 100, 80, 1000, 800);
        assert.equals(0, p.x);
        assert.equals(100, p.y);
    });

    suite.test('傳承頁畫卡時會放頭像：自己與傳承師用共用讀取器，未知格用未知剪影素材', () => {
        const src = read('assets/scripts/ui/components/lineage/LineageTreePageView.ts');
        assert.isFalse(src.includes('頭像不在本檔載入'), '舊註解仍說不放頭像');
        assert.isTrue(src.includes('GeneralArtView'), '沒有接共用武將圖元件');
        assert.isTrue(src.includes('avatarPlaceholderPath'), '未知格沒有用未知剪影路徑');
    });

    return suite;
}
