import { buildLineageTreePageViewModel } from '../assets/scripts/core/systems/LineageTreePageModel';
import { LINEAGE_LEFT_RESERVE_FRAC, lineageCellCenter, lineageCellSize } from '../assets/scripts/ui/components/lineage/LineageTreeCellLayout';
import { TestSuite, assert } from './TestRunner';

/**
 * 傳承 7 格的幾何檢查（PROG-2-10688）：不同宿主寬高下，7 格互不重疊、不出界、字級隨格高縮放。
 * 宿主尺寸取 DS3 命分頁左區（1920 寬扣右欄 720）、寬螢幕左區、窄橫式手機左區與小視窗。
 */
export function createLineageTreeCellLayoutSuite(): TestSuite {
    const suite = new TestSuite('LineageTreeCellLayout');

    const HOSTS: ReadonlyArray<{ name: string; w: number; h: number }> = [
        { name: 'DS3 1920 左區', w: 1200, h: 1080 },
        { name: '寬螢幕左區', w: 1613, h: 1080 },
        { name: '手機橫式左區', w: 2333, h: 1080 },
        { name: '小視窗', w: 400, h: 300 },
        { name: '中視窗', w: 800, h: 600 },
    ];

    /** 滿編 7 格（兩位傳承師、四位前輩都在），才能檢查全部位置。 */
    function fullPage() {
        return buildLineageTreePageViewModel({
            self: { id: 's', name: '本人' },
            mentors: [
                { id: 'm1', name: '甲', predecessors: [{ id: 'p1', name: 'a' }, { id: 'p2', name: 'b' }] as const },
                { id: 'm2', name: '乙', predecessors: [{ id: 'p3', name: 'c' }, { id: 'p4', name: 'd' }] as const },
            ] as const,
        });
    }

    function rectsOf(w: number, h: number) {
        const size = lineageCellSize(w, h);
        return fullPage().cells.map((cell) => {
            const { x, y } = lineageCellCenter(cell.xFrac, cell.yFrac, w, h);
            return {
                slot: cell.slot,
                left: x - size.width / 2,
                right: x + size.width / 2,
                top: y + size.height / 2,
                bottom: y - size.height / 2,
            };
        });
    }

    suite.test('滿編 7 格在各種宿主尺寸下兩兩不重疊（含 DS3 1920 左區）', () => {
        for (const host of HOSTS) {
            const rects = rectsOf(host.w, host.h);
            assert.lengthEquals(7, rects, `${host.name} 格數`);
            for (let i = 0; i < rects.length; i++) {
                for (let j = i + 1; j < rects.length; j++) {
                    const a = rects[i];
                    const b = rects[j];
                    const separated = a.right <= b.left || b.right <= a.left || a.top <= b.bottom || b.top <= a.bottom;
                    assert.isTrue(separated, `${host.name}：第 ${a.slot} 格與第 ${b.slot} 格重疊`);
                }
            }
        }
    });

    suite.test('7 格都落在宿主範圍內，不出界', () => {
        for (const host of HOSTS) {
            for (const r of rectsOf(host.w, host.h)) {
                assert.isTrue(r.left >= -host.w / 2 && r.right <= host.w / 2, `${host.name}：第 ${r.slot} 格超出左右邊界`);
                assert.isTrue(r.bottom >= -host.h / 2 && r.top <= host.h / 2, `${host.name}：第 ${r.slot} 格超出上下邊界`);
            }
        }
    });

    suite.test('上排格頂不蓋到 DS3 標題列（標題底約在高度 0.426 處）', () => {
        const rects = rectsOf(1200, 1080);
        const topRowTop = Math.max(...rects.filter((r) => r.slot >= 3).map((r) => r.top));
        assert.isTrue(topRowTop <= 1080 * 0.426, `上排格頂 ${topRowTop} 高過標題列`);
    });

    suite.test('格寬不超過欄距，同排相鄰格之間有留白', () => {
        for (const host of HOSTS) {
            const size = lineageCellSize(host.w, host.h);
            const columnSpacing = host.w * 0.25 * (1 - LINEAGE_LEFT_RESERVE_FRAC);
            assert.isTrue(size.width < columnSpacing, `${host.name}：格寬 ${size.width} 不小於欄距 ${columnSpacing}`);
        }
    });

    suite.test('左側保留寬內不排任何格：每格左緣都在保留線右側（避開左側功能鈕欄）', () => {
        for (const host of HOSTS) {
            const reserve = host.w * LINEAGE_LEFT_RESERVE_FRAC;
            for (const r of rectsOf(host.w, host.h)) {
                const leftFromHostEdge = r.left + host.w / 2;
                assert.isTrue(leftFromHostEdge >= reserve, `${host.name}：第 ${r.slot} 格左緣 ${leftFromHostEdge} 進入左側保留寬 ${reserve}`);
            }
        }
    });

    suite.test('字級隨宿主縮放：寬螢幕或大視窗的字比小視窗大，且人名字級大於摘要字級', () => {
        const small = lineageCellSize(400, 300);
        const large = lineageCellSize(1200, 1080);
        assert.isTrue(large.nameFont > small.nameFont, '大宿主字級應較大');
        assert.isTrue(large.nameFont > large.subFont, '人名字級應大於摘要字級');
        assert.isTrue(small.nameFont >= 1, '小宿主字級仍為正值');
    });

    suite.test('宿主尺寸為 0 時格尺寸為 0，呼叫端可略過', () => {
        const size = lineageCellSize(0, 0);
        assert.equals(0, size.width);
        assert.equals(0, size.height);
    });

    return suite;
}
