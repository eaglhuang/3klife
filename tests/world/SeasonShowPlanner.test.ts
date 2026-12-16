/**
 * SeasonShowPlanner／WorldNewsState 單元測試（PROG-2-12210）
 * 1. 一般模式：七段順序、總時長落在 22～57 秒、S 級段 2 不可略過、頭條不可略過但可一鍵知道了
 * 2. 兩倍速：段 1、3、4 減半，段 2 與 5 不變
 * 3. 全部略過：S 級改靜態字卡（上限 4 張）、總時長 ≤ 8 秒
 * 4. 連續快進關閉演出；S 級是停點；沒事件時關閉
 * 5. 手機降級：低階機段 1 縮為 8 秒、特寫改靜態、Q 頭組數上限
 * 6. skipSegment：A 級特寫可略過，S 級特寫略過無效；特寫上限 4 件、其餘併成「另有 N 事」
 * 7. WorldNewsState：依城／州／級別查詢、話題優先序與語氣、整份取代
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { planSeasonShow, shouldStopFastForward, skipSegment, SeasonShowTuning } from '../../assets/scripts/core/world/SeasonShowPlanner';
import { createWorldNewsState } from '../../assets/scripts/core/world/WorldNewsState';
import { GradedEvent, ShowGrade } from '../../assets/scripts/core/world/SeasonShowTypes';

const TUNING_PATH = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'season-show-tuning.json');

function loadTuning(): SeasonShowTuning {
    return JSON.parse(fs.readFileSync(TUNING_PATH, 'utf8')) as SeasonShowTuning;
}

function ev(id: string, grade: ShowGrade, magnitude = 0, extra: Record<string, unknown> = {}): GradedEvent {
    return { event: { id, kind: 'war', magnitude, ...extra }, grade, ruleId: 'test' };
}

function seg(plan: ReturnType<typeof planSeasonShow>, id: string) {
    const s = plan.segments.find((x) => x.id === id);
    if (!s) throw new Error('缺段 ' + id);
    return s;
}

export function createSeasonShowPlannerSuite(): TestSuite {
    const suite = new TestSuite('SeasonShowPlanner');
    const T = loadTuning();
    const mixed = [ev('s1', 'S', 2), ev('a1', 'A', 1), ev('b1', 'B'), ev('b2', 'B'), ev('c1', 'C'), ev('d1', 'D')];

    suite.test('一般模式：七段順序與總時長範圍、S 級段 2 不可略過、頭條可一鍵知道了', () => {
        const p = planSeasonShow(T, { mode: 'normal', graded: mixed, rumorCount: 1, verifyCount: 1 });
        assert.isTrue(p.enabled);
        assert.equals('entry,worldMove,closeup,rumor,verify,headline,exit', p.segments.map((s) => s.id).join(','));
        assert.isTrue(p.totalSeconds >= 22 && p.totalSeconds <= 57, '總時長 ' + p.totalSeconds);
        assert.isFalse(seg(p, 'closeup').skippable);
        assert.isFalse(seg(p, 'headline').skippable);
        assert.isTrue(seg(p, 'headline').dismissable === true);
        assert.equals(8, seg(p, 'closeup').seconds); // S 5 + A 3
    });

    suite.test('同輸入同輸出：計畫可重現', () => {
        const a = planSeasonShow(T, { mode: 'normal', graded: mixed, rumorCount: 2 });
        const b = planSeasonShow(T, { mode: 'normal', graded: mixed.slice().reverse(), rumorCount: 2 });
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    suite.test('兩倍速：段 1、3、4 減半，段 2 與 5 不變', () => {
        const n = planSeasonShow(T, { mode: 'normal', graded: mixed, rumorCount: 3, verifyCount: 2 });
        const d = planSeasonShow(T, { mode: 'double', graded: mixed, rumorCount: 3, verifyCount: 2 });
        assert.equals(seg(n, 'worldMove').seconds / 2, seg(d, 'worldMove').seconds);
        assert.equals(seg(n, 'rumor').seconds / 2, seg(d, 'rumor').seconds);
        assert.equals(seg(n, 'verify').seconds / 2, seg(d, 'verify').seconds);
        assert.equals(seg(n, 'closeup').seconds, seg(d, 'closeup').seconds);
        assert.equals(seg(n, 'headline').seconds, seg(d, 'headline').seconds);
        assert.isTrue(d.totalSeconds < n.totalSeconds);
    });

    suite.test('全部略過：S 級改靜態字卡（上限 4 張）、總時長 ≤ 8 秒、可略過段全跳', () => {
        const many = [1, 2, 3, 4, 5, 6].map((i) => ev('s' + i, 'S', i)).concat([ev('b1', 'B')]);
        const p = planSeasonShow(T, { mode: 'skipAll', graded: many, rumorCount: 2, verifyCount: 1 });
        assert.equals(4, p.staticCards.length);
        assert.equals('s6', p.staticCards[0].eventId); // 規模大者先
        assert.isTrue(p.totalSeconds <= 8, '總時長 ' + p.totalSeconds);
        assert.isTrue(seg(p, 'worldMove').skipped);
        assert.isTrue(seg(p, 'rumor').skipped);
        assert.isFalse(seg(p, 'closeup').skipped);
        assert.isFalse(seg(p, 'headline').skipped);
        const noS = planSeasonShow(T, { mode: 'skipAll', graded: [ev('b1', 'B')] });
        assert.equals(0, noS.staticCards.length);
        assert.isTrue(seg(noS, 'closeup').skipped);
    });

    suite.test('連續快進關閉演出；沒事件時關閉；S 級是快進停點', () => {
        const ff = planSeasonShow(T, { mode: 'normal', graded: mixed, fastForwardRemaining: 3 });
        assert.isFalse(ff.enabled);
        assert.equals('fast-forward', ff.reason);
        const empty = planSeasonShow(T, { mode: 'normal', graded: [] });
        assert.isFalse(empty.enabled);
        assert.equals('empty', empty.reason);
        assert.isTrue(shouldStopFastForward(T, mixed));
        assert.isFalse(shouldStopFastForward(T, [ev('a1', 'A'), ev('b1', 'B')]));
    });

    suite.test('手機降級：低階機段 1 縮為 8 秒、特寫改靜態、Q 頭與動畫上限', () => {
        const many = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => ev('b' + i, 'B'));
        const hi = planSeasonShow(T, { mode: 'normal', graded: many, deviceTier: 'high' });
        const lo = planSeasonShow(T, { mode: 'normal', graded: many, deviceTier: 'low' });
        assert.equals(16, seg(hi, 'worldMove').seconds);
        assert.equals(8, seg(lo, 'worldMove').seconds);
        assert.equals(8, hi.limits.maxQHeadGroups);
        assert.equals(4, planSeasonShow(T, { mode: 'normal', graded: many, deviceTier: 'mid' }).limits.maxQHeadGroups);
        assert.isTrue(lo.limits.closeupStatic);
        assert.equals(0, lo.limits.maxAmbientAnims);
        assert.isTrue(hi.limits.maxEventAnims <= 3);
        assert.equals(6, seg(hi, 'worldMove').eventIds!.length); // 輪播字卡上限 6
    });

    suite.test('特寫上限 4 件併成另有 N 事；skipSegment 只跳可略過段', () => {
        const aOnly = [1, 2, 3, 4, 5, 6].map((i) => ev('a' + i, 'A', i));
        const p = planSeasonShow(T, { mode: 'normal', graded: aOnly });
        assert.equals(4, seg(p, 'closeup').eventIds!.length);
        assert.equals(2, p.closeupOverflow);
        assert.equals(12, seg(p, 'closeup').seconds); // 4 件 A × 3
        const skipped = skipSegment(p, 'closeup');
        assert.isTrue(seg(skipped, 'closeup').skipped);
        assert.isTrue(skipped.totalSeconds < p.totalSeconds);
        assert.isFalse(seg(p, 'closeup').skipped, '原計畫不被改動');
        const withS = planSeasonShow(T, { mode: 'normal', graded: [ev('s1', 'S')] });
        assert.isFalse(seg(skipSegment(withS, 'closeup'), 'closeup').skipped);
        assert.isFalse(seg(skipSegment(withS, 'headline'), 'headline').skipped);
    });

    suite.test('WorldNewsState：查詢、話題優先序與語氣、整份取代', () => {
        const st = createWorldNewsState();
        const graded: GradedEvent[] = [
            ev('e1', 'S', 0, { cityId: 'xuchang', provinceId: 'yu' }),
            ev('e2', 'B', 0, { cityId: 'luoyang', provinceId: 'sili', goodsId: 'grain' }),
            ev('e3', 'C', 0, { cityId: 'chengdu', provinceId: 'yi' }),
            ev('e4', 'D', 0, { cityId: 'xuchang', provinceId: 'yu' }),
        ];
        st.setFromGraded(5, graded, (id) => (id === 'e3' ? { credibility: 0.3, band: 'rumor' } : undefined), ['e2']);
        assert.equals(5, st.season);
        assert.equals(4, st.size);
        assert.equals('e1', st.byCity('xuchang')[0].eventId);
        assert.equals(1, st.byProvince('yi').length);
        assert.equals(2, st.atLeast('B').length);
        assert.equals('e2', st.withGoods()[0].eventId);
        const topics = st.topicsFor('xuchang', 'yu', 3);
        assert.equals('e1', topics[0].eventId);
        assert.equals('certain', topics[0].tone);
        assert.isTrue(topics.every((t) => t.grade !== 'D'));
        assert.equals('e2', topics[1].eventId); // 頭條補位
        assert.equals('doubtful', topics.filter((t) => t.eventId === 'e3')[0].tone);
        st.setFromGraded(6, [], () => undefined);
        assert.equals(0, st.size);
        assert.equals(6, st.season);
    });

    return suite;
}
