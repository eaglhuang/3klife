/**
 * SeasonEventModalPortrait.test.ts — 季末事件視窗的立繪位置：有 generalId 也要帶暫代像名字（載入中／沒圖／載入失敗時退回）。
 * 列出三種事件各自的 generalId 與走的路：有圖走 picture（失敗退 stand-in），名字一律帶著。
 */
import { assert, TestSuite } from './TestRunner';

const { seasonEventModalModel } = require('../assets/scripts/ui/core/SeasonEventModalModel');

const texts = {
    eventTitle: '【軍中索酒】孫翊',
    eventDesc: '稟報',
    eventOptionALabel: '撥款犒賞',
    eventOptionBLabel: '嚴詞拒絕',
    eventNoteA: '忠誠 +10',
    eventNoteB: '沒有損失',
};
const view = { texts, actives: {}, enabled: {} } as any;
const tr = (_key: string, zhTW: string) => zhTW;

const CASES = [
    { eventId: 'FEAST_REQUEST', generalId: 'sun-yi', generalName: '孫翊' },
    { eventId: 'LEVEE_REPAIR', generalId: 'zhuge-liang', generalName: '諸葛亮' },
    { eventId: 'DRILL_TRAINING', generalId: 'zhang-fei', generalName: '張飛' },
    { eventId: 'ORPHAN_RELIEF', generalId: 'lu-xun', generalName: '陸遜' },
] as const;

export function createSeasonEventModalPortraitSuite(): TestSuite {
    const suite = new TestSuite('SeasonEventModalPortrait');

    for (const c of CASES) {
        suite.test(`${c.eventId}（generalId=${c.generalId}）：立繪 id 保留，暫代像名字帶 ${c.generalName}`, () => {
            const model = seasonEventModalModel(c, view, tr);
            assert.equals(c.generalId, model.generalId, '立繪仍以 generalId 去載圖');
            assert.equals(c.generalName, model.standInName, '有 generalId 也要有暫代像名字，載入中／失敗時才有東西可畫');
        });
    }

    suite.test('模型不改事件文字與選項（只補暫代像名字）', () => {
        const model = seasonEventModalModel(CASES[0], view, tr);
        assert.equals('【軍中索酒】孫翊', model.heading);
        assert.equals('撥款犒賞', model.options[0].title);
    });

    return suite;
}
