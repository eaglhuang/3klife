/**
 * MissionCardView.test.ts — 任務新畫面的顯示規則與圖示切格（PROG-2-12393）
 *
 * Unity 對照：像對 ViewModel 工具類寫 EditMode 測試，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import {
    buildMissionCostItems, buildMissionGainItems, buildMissionPickRows, missionIntelHintKey, missionLineLevel, missionRingTier, pickMissionBest, recommendForMission,
} from '../../assets/scripts/ui/mission/MissionCardView';
import { MISSION_ICON_SHEET_PATH, MISSION_ICONS, missionChestIcon, missionIconRect, missionRewardIcon } from '../../assets/scripts/ui/mission/MissionIconModel';

const ROOT = path.join(__dirname, '../..');
const candidate = (generalId: string, blockText = '', volunteer = false) => ({ generalId, name: generalId, blockText, volunteer, rate: { text: '高' } });

export function createMissionCardViewSuite(): TestSuite {
    const suite = new TestSuite('MissionCardView（任務新畫面顯示規則 PROG-2-12393）');
    const pol: Record<string, number> = { low: 30, mid: 60, good: 75, best: 95, busy: 99 };
    const rows = (...list: ReturnType<typeof candidate>[]) => buildMissionPickRows(list, (id) => ({ pol: pol[id] }), { pol: 1 });

    suite.test('彩圈門檻與加權：54／55／70／80／90；只看任務看重的能力', () => {
        assert.equals('1,2,3,4,5', [54, 55, 70, 80, 90].map((v) => missionRingTier({ pol: 1 }, { pol: v, str: 100 })).join(','));
        assert.equals(4, missionRingTier({ pol: 1, int: 0.5 }, { pol: 90, int: 60 }), '（90＋30）÷1.5＝80');
        assert.equals(1, missionRingTier({ pol: 1 }, {}), '缺資料當不拿手');
        assert.equals(2, missionRingTier({}, { pol: 99 }), '任務沒寫看重什麼就當普通');
    });

    suite.test('順序照服務層；阿米挑第一位能派的；全員在忙就沒有人', () => {
        const list = rows(candidate('mid'), candidate('best'), candidate('busy', '任務中', true));
        assert.equals('mid,best,busy', list.map((r) => r.id).join(','));
        assert.equals('mid', pickMissionBest(list)!.id);
        assert.isFalse(list[2].volunteer, '不能派就不舉手');
        assert.equals(null, pickMissionBest(rows(candidate('busy', '任務中'))));
    });

    suite.test('推薦的人一定有空而且圈更高；沒有就不推薦', () => {
        const list = rows(candidate('mid'), candidate('good'), candidate('best'), candidate('low'), candidate('busy', '任務中'));
        assert.equals('best', recommendForMission(list, 'low')!.id);
        assert.equals(null, recommendForMission(list, 'best'));
        assert.equals(null, recommendForMission(rows(candidate('low'), candidate('busy', '養傷中')), 'low'));
        assert.equals('mid,mid,strong,weak', list.slice(0, 4).map(missionLineLevel).join(','));
        assert.equals('strong', missionLineLevel(rows(candidate('low', '', true))[0]), '舉手的人自薦');
    });

    suite.test('底細說明在 30／60／90／100 換句', () => {
        assert.equals('0,30,30,60,60,90,90,100', [29, 30, 59, 60, 89, 90, 99, 100].map((v) => missionIntelHintKey(v).split('_')[1]).join(','));
    });

    suite.test('要花：0 的不列，不夠寫缺多少；可得：？／固定數／範圍', () => {
        const items = buildMissionCostItems({ grain: 40, troops: 0, gold: 30, silver: 0 }, { grain: 20, troops: 9, gold: 100, silver: 0 });
        assert.equals('grain/40/20/0,gold/30/0/70', items.map((i) => `${i.icon}/${i.amount}/${i.short}/${i.left}`).join(','));
        const gains = buildMissionGainItems([{ kind: 'grain' }, { kind: 'grain', lo: 0, hi: 35 }, { kind: 'fame', lo: 5, hi: 5 }]);
        assert.equals('？,0～35,5', gains.map((g) => g.text).join(','));
    });

    suite.test('圖示：切格在圖內、順序與產生工具相同、任務會給的每種獎勵都有專屬圖示', () => {
        const png = fs.readFileSync(path.join(ROOT, 'assets/resources', `${MISSION_ICON_SHEET_PATH}.png`));
        for (const icon of MISSION_ICONS) {
            const r = missionIconRect(icon);
            assert.isTrue(r.x >= 0 && r.x + r.width <= png.readUInt32BE(16) && r.y + r.height <= png.readUInt32BE(20), icon);
        }
        const tool = fs.readFileSync(path.join(ROOT, 'tools/gen-mission-icon-sheet.js'), 'utf8');
        assert.equals(MISSION_ICONS.join(','), Array.from(tool.matchAll(/^ {4}\['(\w+)',/gm)).map((m) => m[1]).join(','));
        for (const kind of ['grain', 'gold', 'silver', 'troops', 'fame', 'generalExp', 'officerExp', 'gems']) assert.equals(kind, missionRewardIcon(kind));
        assert.equals('chestSmall', missionRewardIcon('unknown'));
        assert.equals('chestSmall,chestMedium,chestLarge', [1, 2, 3].map(missionChestIcon).join(','));
    });

    return suite;
}
