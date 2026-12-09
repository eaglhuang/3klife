/**
 * AcademyGoddessPrayerTimeline 單元測試：女神祈禱演出的時間軸、略過門檻、數字曲線與音效事件表。
 *
 * 規格來源（以文字寫在此處，不讀外部檔）：
 *   - 女神祈禱分鏡逐格表：總長 55 秒、9 格；第 6 格長按 1 秒才可略過，其餘 0.4 秒；第 8、9 格不可略過；
 *     略過淡出 0.4 秒後直接落在第 8 格起點（46 秒）。
 *   - 第 4 格每維 1.2 秒、間隔 0.4 秒（起點每 1.6 秒）；25.5 秒五聲和弦收束。
 */
import { assert, TestSuite } from './TestRunner';
import {
    beamFraction,
    buildPrayerCues,
    canSkipAt,
    countValue,
    cuesBetween,
    dimAt,
    phasedValue,
    PRAYER_SEGMENTS,
    PRAYER_TOTAL_SEC,
    segmentIndexAt,
    shakeOffset,
    shouldSkip,
    skipHoldSecFor,
    skipTargetSec,
    statDisplayValue,
    statRevealStart,
} from '../assets/scripts/ui/core/AcademyGoddessPrayerTimeline';

export function createAcademyGoddessPrayerTimelineSuite(): TestSuite {
    const suite = new TestSuite('AcademyGoddessPrayerTimeline (PROG-2-11425)');

    suite.test('分段為 9 格、首尾銜接、總長 55 秒', () => {
        assert.equals(9, PRAYER_SEGMENTS.length, '應為 9 格');
        assert.equals(PRAYER_TOTAL_SEC, PRAYER_SEGMENTS[PRAYER_SEGMENTS.length - 1].end, '最後一格結束應為總長');
        for (let i = 1; i < PRAYER_SEGMENTS.length; i++) {
            assert.equals(PRAYER_SEGMENTS[i - 1].end, PRAYER_SEGMENTS[i].start, `第 ${i + 1} 格起點應接上一格終點`);
        }
    });

    suite.test('segmentIndexAt：邊界落在下一格，超出範圍夾住', () => {
        assert.equals(0, segmentIndexAt(0));
        assert.equals(0, segmentIndexAt(4.99));
        assert.equals(1, segmentIndexAt(5));
        assert.equals(5, segmentIndexAt(32));
        assert.equals(7, segmentIndexAt(46));
        assert.equals(8, segmentIndexAt(52));
        assert.equals(8, segmentIndexAt(999));
        assert.equals(0, segmentIndexAt(-3));
    });

    suite.test('略過規則：第 1～7 格可略過；第 8、9 格不可；第 6 格門檻 1 秒、其餘 0.4 秒', () => {
        for (let i = 0; i <= 6; i++) assert.isTrue(canSkipAt(i), `第 ${i + 1} 格應可略過`);
        assert.isFalse(canSkipAt(7), '第 8 格不可略過');
        assert.isFalse(canSkipAt(8), '第 9 格不可略過');
        assert.equals(0.4, skipHoldSecFor(0), '一般格門檻 0.4 秒');
        assert.equals(1.0, skipHoldSecFor(5), '第 6 格門檻 1 秒');
        assert.equals(Infinity, skipHoldSecFor(7), '不可略過的格回傳 Infinity');
        assert.isFalse(shouldSkip(0.39, 0), '未滿 0.4 秒不略過');
        assert.isTrue(shouldSkip(0.4, 0), '滿 0.4 秒即略過');
        assert.isFalse(shouldSkip(0.99, 5), '第 6 格未滿 1 秒不略過');
        assert.isTrue(shouldSkip(1.0, 5), '第 6 格滿 1 秒即略過');
    });

    suite.test('略過落點為第 8 格起點（46 秒）', () => {
        assert.equals(46, skipTargetSec());
    });

    suite.test('countValue：開始前為 from、結束後為 to、中途取整數且單調', () => {
        assert.equals(112, countValue(112, 119, 0, 1, 0.8), '開始前應為 from');
        assert.equals(119, countValue(112, 119, 5, 1, 0.8), '結束後應為 to');
        let prev = 112;
        for (let t = 1; t <= 1.8; t += 0.05) {
            const v = countValue(112, 119, t, 1, 0.8);
            assert.isTrue(Number.isInteger(v), '數字應為整數');
            assert.isTrue(v >= prev, `t=${t.toFixed(2)} 應單調遞增`);
            prev = v;
        }
    });

    suite.test('phasedValue：停頓段保持數值，全部結束回傳最後 to', () => {
        const phases = [
            { from: 10, to: 20, startSec: 0, durSec: 1 },
            { from: 20, to: 20, startSec: 1, durSec: 0.5 },
            { from: 20, to: 30, startSec: 1.5, durSec: 1 },
        ];
        assert.equals(10, phasedValue(phases, -1));
        assert.equals(20, phasedValue(phases, 1.2), '停頓段應維持 20');
        assert.equals(20, phasedValue(phases, 1.4), '停頓段期間仍為 20');
        assert.equals(30, phasedValue(phases, 99), '全部結束應為最後 to');
    });

    suite.test('statDisplayValue：第 4 格前不顯示增量、主祈願最後一定落在 after', () => {
        const r = { before: 112, wave1: 7, wave2: 14, after: 203 };
        assert.equals(112, statDisplayValue(r, 0, true, statRevealStart(0) - 1), '開始前為 before');
        assert.equals(119, statDisplayValue(r, 0, false, 18 + 2), '第 4 格結束應到 before+wave1');
        assert.equals(126, statDisplayValue(r, 0, false, 31), '第 5 格結束應到 before+wave2');
        assert.equals(203, statDisplayValue(r, 0, true, 45), '主祈願最後應為 after');
        const plain = { before: 98, wave1: 4, wave2: 6, after: 110 };
        assert.equals(110, statDisplayValue(plain, 1, false, 45), '非主祈願最後應為 after');
    });

    suite.test('dimAt 與 beamFraction 在指定秒數有值、其他時間為零', () => {
        assert.equals(0, dimAt(10));
        assert.equals(0.4, dimAt(35), '第 6 格高潮應為暗場 40%');
        assert.equals(0, dimAt(45));
        assert.equals(0, beamFraction(3));
        assert.equals(0.18, beamFraction(11), '第 2 格光柱展開後為 18%');
        assert.equals(0, beamFraction(30));
        assert.isTrue(beamFraction(36) > 0, '第 6 格光柱應出現');
    });

    suite.test('shakeOffset：區間外為 0，區間內有位移', () => {
        assert.equals(0, shakeOffset(1, 8, 6.5, 0.15));
        assert.isTrue(shakeOffset(6.5, 8, 6.5, 0.15) !== 0, '區間起點應有位移');
        assert.equals(0, shakeOffset(6.7, 8, 6.5, 0.15));
    });

    suite.test('音效事件表依時間排序，且第 4 格每維各一聲', () => {
        const cues = buildPrayerCues(0);
        for (let i = 1; i < cues.length; i++) {
            assert.isTrue(cues[i].t >= cues[i - 1].t, '事件應依時間排序');
        }
        for (let i = 0; i < 5; i++) {
            const hits = cues.filter((c) => c.name === `stat.note.${i}`);
            assert.equals(1, hits.length, `stat.note.${i} 應只出現一次`);
            assert.equals(statRevealStart(i), hits[0].t, `stat.note.${i} 應在該維開始秒數`);
        }
    });

    suite.test('小成就音效隨達成數量增加，最多五聲', () => {
        const none = buildPrayerCues(0).filter((c) => c.name.startsWith('achieve.ding')).length;
        const two = buildPrayerCues(2).filter((c) => c.name.startsWith('achieve.ding')).length;
        const many = buildPrayerCues(9).filter((c) => c.name.startsWith('achieve.ding')).length;
        assert.equals(0, none);
        assert.equals(2, two);
        assert.equals(5, many, '上限為 5 聲');
    });

    suite.test('cuesBetween：每個事件只在跨越時觸發一次，區間為左開右閉', () => {
        const cues = buildPrayerCues(0);
        const first = cuesBetween(cues, -1, 0.05);
        assert.isTrue(first.includes('ambient.night'), '0 秒事件應在第一次更新觸發');
        const again = cuesBetween(cues, 0.05, 0.05);
        assert.equals(0, again.length, '同一時間區間不重複觸發');
        const pupil = cuesBetween(cues, 12, 14);
        assert.isTrue(pupil.includes('main.ding'), '13.5 秒的主祈願音應在 12～14 秒區間觸發');
    });

    return suite;
}
