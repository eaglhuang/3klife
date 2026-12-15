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
    accelSlow,
    baseTimeAt,
    beamFraction,
    burstBadgeScale,
    cameraScaleAt,
    capHintAlpha,
    mainBigValue,
    PRAYER_SEGMENTS_FINAL,
    PRAYER_TOTAL_SEC_FINAL,
    ringRadiiAt,
    sealAlphaAt,
    sealScaleAt,
    segmentIndexOfId,
    sprintPanelProgress,
    sprintValues,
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

    suite.test('結業年分段為 10 格（含 1b）、首尾銜接、總長 60 秒', () => {
        assert.equals(10, PRAYER_SEGMENTS_FINAL.length);
        assert.equals(PRAYER_TOTAL_SEC_FINAL, PRAYER_SEGMENTS_FINAL[9].end);
        assert.equals(60, PRAYER_TOTAL_SEC_FINAL);
        for (let i = 1; i < PRAYER_SEGMENTS_FINAL.length; i++) {
            assert.equals(PRAYER_SEGMENTS_FINAL[i - 1].end, PRAYER_SEGMENTS_FINAL[i].start, `第 ${i} 格接續`);
        }
        const expectStart: Record<string, number> = { sprint: 5, descent: 10, pupil: 16, wave1: 23, wave2: 31, wave3: 37, achieve: 46, settle: 51, newYear: 57 };
        for (const id of Object.keys(expectStart)) {
            const idx = segmentIndexOfId(id, true);
            assert.equals(expectStart[id], PRAYER_SEGMENTS_FINAL[idx].start, `${id} 起點`);
        }
        assert.equals(1, segmentIndexAt(5, true), '5 秒進 1b');
        assert.equals(1, segmentIndexAt(9.99, true));
        assert.equals(2, segmentIndexAt(10, true));
    });

    suite.test('結業年：略過門檻與落點依版本換算（第 7 格長按 1 秒、落點 51 秒）', () => {
        assert.isTrue(canSkipAt(1, true), '1b 可略過');
        assert.equals(0.4, skipHoldSecFor(1, true));
        assert.equals(1.0, skipHoldSecFor(6, true), '結業年第 7 格為主屬性大爆發');
        assert.equals(0.4, skipHoldSecFor(5, true), '結業年第 6 格是教官加持，一般門檻');
        assert.isFalse(canSkipAt(8, true), '結算不可略過');
        assert.isFalse(canSkipAt(9, true), '最後一格不可略過');
        assert.isTrue(shouldSkip(1.0, 6, true));
        assert.equals(51, skipTargetSec(true));
        assert.equals(46, skipTargetSec(), '一般版不變');
    });

    suite.test('baseTimeAt：結業年 1b 期間凍結、其後減 5 秒；一般版原樣', () => {
        assert.equals(3, baseTimeAt(3, true));
        assert.isTrue(baseTimeAt(7, true) < 5, '1b 期間停在第 1 格畫面');
        assert.equals(5, baseTimeAt(10, true));
        assert.equals(46, baseTimeAt(51, true), '結業年結算起點對應一般 46 秒');
        assert.equals(33, baseTimeAt(33, false));
    });

    suite.test('音效事件表：結業年整體延後 5 秒並加入 1b 衝刺音效，一般版沒有', () => {
        const normal = buildPrayerCues(0, false);
        const fin = buildPrayerCues(0, true);
        assert.isFalse(normal.some((c) => c.name === 'sprint.drum'));
        for (const n of ['sprint.drum', 'sprint.wood.0', 'sprint.wood.1', 'sprint.incense']) {
            const hit = fin.find((c) => c.name === n);
            assert.isTrue(!!hit && hit.t >= 5 && hit.t < 10, `${n} 應在 1b（5～10 秒）`);
        }
        assert.equals(normal.length + 4, fin.length, '結業年只多 4 個衝刺事件');
        assert.equals(10, fin.find((c) => c.name === 'bell.low')!.t, '女神降臨鐘聲 5→10 秒');
        assert.equals(42, fin.find((c) => c.name === 'fx.seal.stamp')!.t, '印章 37→42 秒');
        for (let i = 1; i < fin.length; i++) assert.isTrue(fin[i].t >= fin[i - 1].t, '結業年事件仍依時間排序');
    });

    suite.test('1b 衝刺數字：6.0 秒起訓練次數、6.7 秒起彩圈、7.4 秒起累計各自計數到定值', () => {
        const d = { trainCount: 9, ringCircles: 5, totalRingCircles: 17 };
        let v = sprintValues(d, 5.9);
        assert.equals(0, v.train);
        v = sprintValues(d, 6.6);
        assert.equals(9, v.train, '訓練次數 0.6 秒內定值');
        assert.equals(0, v.rings);
        v = sprintValues(d, 7.3);
        assert.equals(5, v.rings);
        assert.equals(0, v.total);
        v = sprintValues(d, 8.3);
        assert.equals(17, v.total, '累計 0.8 秒內定值');
        assert.equals(0, sprintPanelProgress(5.5));
        assert.equals(1, sprintPanelProgress(6.2));
    });

    suite.test('第 6 格大數字：168→184→191→停頓 0.5 秒→203，最後 0.3 秒慢到定', () => {
        const r = { before: 168, wave1: 16, wave2: 23, after: 203 };
        assert.equals(168, mainBigValue(r, 32.9));
        assert.equals(184, mainBigValue(r, 34.2), '第一段 1.2 秒結束');
        assert.equals(191, mainBigValue(r, 35.0), '第二段 0.8 秒結束');
        assert.equals(191, mainBigValue(r, 35.3), '停頓 0.5 秒維持');
        assert.equals(191, mainBigValue(r, 35.5));
        assert.equals(203, mainBigValue(r, 37.0), '第三段 1.5 秒結束');
        assert.equals(203, mainBigValue(r, 40));
        let prev = 191;
        for (let t = 35.5; t <= 37; t += 0.05) {
            const v = mainBigValue(r, t);
            assert.isTrue(v >= prev, '單調遞增');
            prev = v;
        }
    });

    suite.test('accelSlow：單調、0.8 處銜接、最後 20% 時間只走 15% 距離', () => {
        assert.equals(0, accelSlow(0));
        assert.equals(1, accelSlow(1));
        assert.isTrue(Math.abs(accelSlow(0.8) - 0.85) < 1e-9);
        let prev = 0;
        for (let p = 0; p <= 1.0001; p += 0.02) {
            const v = accelSlow(p);
            assert.isTrue(v >= prev - 1e-9, '單調遞增');
            prev = v;
        }
    });

    suite.test('「+N」放大與距上限淡入：37 秒起，之前不顯示', () => {
        assert.equals(0, burstBadgeScale(36.9));
        assert.isTrue(Math.abs(burstBadgeScale(37) - 1.6) < 1e-9, '剛出現為 1.6 倍');
        assert.isTrue(Math.abs(burstBadgeScale(37.3) - 1) < 1e-9, '0.3 秒後縮回 1 倍');
        assert.equals(0, capHintAlpha(37));
        assert.equals(1, capHintAlpha(38));
    });

    suite.test('三道圓環、印章、鏡頭推近：依資料時間取值', () => {
        assert.equals(0, ringRadiiAt(34.9).filter((r) => r > 0).length, '35 秒前無圓環');
        assert.equals(1, ringRadiiAt(35.2).filter((r) => r > 0).length, '35.2 秒只有第一道');
        assert.equals(3, ringRadiiAt(36).filter((r) => r > 0).length, '36 秒三道齊出');
        assert.equals(0, ringRadiiAt(38).filter((r) => r > 0).length, '38 秒後全部消失');
        assert.equals(0, sealScaleAt(36.9));
        assert.equals(2.5, sealScaleAt(37), '印章由 2.5 倍砸下');
        assert.equals(1, sealScaleAt(37.25));
        assert.equals(1, sealAlphaAt(38));
        assert.equals(0, sealAlphaAt(40));
        assert.equals(1, cameraScaleAt(0), '起點為 1.00');
        assert.isTrue(Math.abs(cameraScaleAt(4.999) - 1.06) < 1e-3, '第 1 格結束約 1.06');
        assert.equals(1, cameraScaleAt(5), '第 2 格切回 1.00');
        assert.equals(1.25, cameraScaleAt(33), '33 秒推到 1.25');
        assert.equals(1.25, cameraScaleAt(37.9));
        assert.equals(1, cameraScaleAt(41), '41 秒回 1.00');
        assert.isTrue(Math.abs(cameraScaleAt(52) - 1.15) < 1e-9, '第 9 格由 1.15 開始');
        assert.equals(1, cameraScaleAt(54));
        assert.equals(1.25, cameraScaleAt(38, true), '結業年 38 秒仍是一般 33 秒的推近');
        assert.isTrue(Math.abs(cameraScaleAt(5, true) - 1.06) < 1e-9, '1b 起點 1.06');
        assert.isTrue(Math.abs(cameraScaleAt(9.999, true) - 1.12) < 1e-3, '1b 結束約 1.12');
        assert.equals(1, cameraScaleAt(10, true), '1b 結束後切回 1.00');
    });

    suite.test('畫面事件 fx.* 與音效同一份表：推近、三道圓環、印章、拉遠', () => {
        const cues = buildPrayerCues(0);
        const at = (n: string): number => cues.find((c) => c.name === n)!.t;
        assert.equals(32, at('fx.camera.push'));
        assert.equals(35, at('fx.ring.0'));
        assert.equals(35.4, at('fx.ring.1'));
        assert.equals(35.8, at('fx.ring.2'));
        assert.equals(37, at('fx.seal.stamp'));
        assert.equals(38, at('fx.camera.pull'));
    });

    return suite;
}
