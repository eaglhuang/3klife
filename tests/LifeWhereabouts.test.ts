/**
 * LifeWhereabouts.test.ts — 行蹤（街上／不在）、回來時間、本日行程的唯一來源
 * 鎖住：各占用種類的 away 判斷、until 為 null 不編數字、趕路倒數、到期不算不在、
 * 行程只列現在與之後、連續同地點合併、目前時段用畫面快照、不改動目前快照。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { OccupancyRecord } from '../assets/scripts/shared/occupancy/OccupancyTypes';
import { whereaboutsOf, dayItinerary, actualPastScenes, NOT_AWAY } from '../assets/scripts/core/life/LifeWhereabouts';
import { buildSnapshot, defaultStatesFromRoster, activeRosterIds } from '../assets/scripts/core/life/LifeSceneChooser';
import type { LifeData } from '../assets/scripts/core/life/types';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');

function loadData(): LifeData {
    const read = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));
    return {
        profiles: read('life-profile.json'),
        factors: read('life-factors.json'),
        scenes: read('life-scenes.json'),
        roster: read('life-roster.json'),
    };
}

function rec(kind: OccupancyRecord['kind'], until: number | null = null, personId = 'p1'): OccupancyRecord {
    return { personId, kind, refId: `ref-${kind}`, since: 0, until };
}

export function createLifeWhereaboutsSuite(): TestSuite {
    const suite = new TestSuite('LifeWhereabouts (行蹤與本日行程)');

    suite.test('沒有占用＝在街上，全部欄位為 null', () => {
        const w = whereaboutsOf('p1', [], 10, 1000);
        assert.equals(false, w.away);
        assert.equals(null, w.kind);
        assert.equals(null, w.placeKey);
        assert.equals(null, w.backInSeasons);
        assert.equals(null, w.backAtMs);
        assert.equals(null, w.backInHours);
        assert.equals(false, NOT_AWAY.away);
    });

    suite.test('各占用種類：出任務、派遣、傭兵、歷練、養傷、學府上課、教官都不在街上', () => {
        const awayKinds: OccupancyRecord['kind'][] = ['hallMission', 'dispatch', 'mercenary', 'expedition', 'medical', 'academy', 'mentorAssign'];
        awayKinds.forEach((k) => {
            const w = whereaboutsOf('p1', [rec(k)], 10, 1000);
            assert.isTrue(w.away, `${k} 應不在街上`);
            assert.equals(k, w.kind as string);
            assert.equals('ref-' + k, w.refId as string);
            assert.isTrue(typeof w.placeKey === 'string' && w.placeKey.indexOf('life.where.place.') === 0, `${k} 要有地點鍵`);
        });
    });

    suite.test('太守、哺乳、母國牽掛不算不在（地點仍由 buildSnapshot 決定）', () => {
        ['governance', 'nursing', 'homeWar'].forEach((k) => {
            const w = whereaboutsOf('p1', [rec(k as OccupancyRecord['kind'], k === 'nursing' ? 999 : null)], 10, 1000);
            assert.equals(false, w.away, `${k} 不算不在`);
            assert.equals(null, w.placeKey);
        });
    });

    suite.test('趕路倒數（traveling）：不在街上，回來＝剩餘季數；只對目標武將生效', () => {
        const w = whereaboutsOf('p1', [], 10, 1000, { targetId: 'p1', remainingTurns: 2 });
        assert.isTrue(w.away);
        assert.equals('traveling', w.kind as string);
        assert.equals(2, w.backInSeasons as number);
        assert.equals('life.where.place.traveling', w.placeKey as string);
        assert.equals(false, whereaboutsOf('p1', [], 10, 1000, { targetId: 'other', remainingTurns: 2 }).away);
        assert.equals(false, whereaboutsOf('p1', [], 10, 1000, { targetId: 'p1', remainingTurns: 0 }).away, '已到達不算不在');
    });

    suite.test('until 為 null：回來時間為 null，不編數字', () => {
        const w = whereaboutsOf('p1', [rec('hallMission'), rec('academy')], 10, 1000);
        assert.isTrue(w.away);
        assert.equals(null, w.backInSeasons);
        assert.equals(null, w.backAtMs);
        assert.equals(null, w.backInHours);
    });

    suite.test('派遣 until 是毫秒：回 backAtMs 與無條件進位小時；已到期不算不在', () => {
        const hour = 3600000;
        const w = whereaboutsOf('p1', [rec('dispatch', 1000 + 2 * hour + 1)], 10, 1000);
        assert.isTrue(w.away);
        assert.equals(1000 + 2 * hour + 1, w.backAtMs as number);
        assert.equals(3, w.backInHours as number);
        assert.equals(false, whereaboutsOf('p1', [rec('dispatch', 1000)], 10, 1000).away, '到期的派遣不算');
    });

    suite.test('多種占用：地點取優先序最小者；任一沒有結束時間則整體回來時間為 null', () => {
        const w = whereaboutsOf('p1', [rec('dispatch', 5000), rec('academy')], 10, 1000);
        assert.equals('dispatch', w.kind as string, '優先序：派遣高於學府');
        assert.equals(null, w.backAtMs, '學府無結束時間，整體回來時間未知');
        const w2 = whereaboutsOf('p1', [rec('dispatch', 5000), rec('dispatch', 9000, 'p2')], 10, 1000);
        assert.equals(5000, w2.backAtMs as number, '只看本人的紀錄');
    });

    suite.test('別人的占用不影響本人', () => {
        assert.equals(false, whereaboutsOf('p1', [rec('hallMission', null, 'p2')], 10, 1000).away);
    });

    const data = loadData();
    const states = defaultStatesFromRoster(data);
    const who = activeRosterIds(data)[0];

    suite.test('本日行程：只列目前與之後的時段，合併連續相同地點，7 時段內', () => {
        const cur = 7 * 2 + 3; // 第 3 日的第 4 時段（seq 從 0 起）
        const it = dayItinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: cur });
        assert.isTrue(it.length >= 1 && it.length <= 4, `段數 ${it.length}`);
        assert.equals(4, it[0].slot, '第一段從目前時段開始，不列過去');
        assert.equals(7, it[it.length - 1].endSlot, '最後一段到第 7 時段');
        let current = 0;
        it.forEach((e, i) => {
            assert.isTrue(e.endSlot >= e.slot);
            if (i > 0) {
                assert.equals(it[i - 1].endSlot + 1, e.slot, '時段連續');
                assert.isTrue(it[i - 1].sceneId !== e.sceneId, '相鄰段地點不同（已合併）');
            }
            if (e.current) current++;
        });
        assert.equals(1, current, '只有一段標為目前');
        assert.isTrue(it[0].current, '第一段含目前時段');
    });

    suite.test('本日行程 includePast：走過的時段另外標 past，不和目前併段', () => {
        const cur = 7 * 2 + 3;
        const it = dayItinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: cur, includePast: true });
        assert.equals(1, it[0].slot, '從第 1 時段開始');
        assert.isTrue(!!it[0].past);
        assert.isTrue(it.every((e) => (e.past ? e.endSlot < 4 : e.slot >= 4)));
        assert.equals(1, it.filter((e) => e.current && !e.past).length);
    });

    suite.test('本日行程：目前時段用畫面正在用的地點（currentSceneId 覆蓋）', () => {
        const cur = 7 * 2 + 3;
        const it = dayItinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: cur, currentSceneId: 'zz_override' });
        assert.equals('zz_override', it[0].sceneId);
        assert.isTrue(it[0].current);
    });

    suite.test('本日行程不改到目前快照：前後 buildSnapshot 結果一致', () => {
        const base = buildSnapshot({ data, quarter: 1, slotSeq: 14, states });
        const before = JSON.stringify(base);
        dayItinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: 14 });
        assert.equals(before, JSON.stringify(buildSnapshot({ data, quarter: 1, slotSeq: 14, states })));
    });

    suite.test('找不到該人（不在名冊）回空陣列', () => {
        assert.equals(0, dayItinerary({ data, quarter: 1, states, personId: 'nobody_xyz', currentSlotSeq: 0 }).length);
    });

    suite.test('實際事件地點：只取同季、同一天、過去的時段；同時段取最後一件', () => {
        const m = actualPastScenes([
            { season: 5, slotSeq: 15, sceneId: 'zz_first' },
            { season: 5, slotSeq: 15, sceneId: 'zz_last' },
            { season: 4, slotSeq: 14, sceneId: 'zz_oldseason' },
            { season: 5, slotSeq: 7, sceneId: 'zz_otherday' },
            { season: 5, slotSeq: 17, sceneId: 'zz_now' },
            { season: 5, slotSeq: 16, sceneId: '' },
        ], 5, 17);
        assert.equals(1, m.size, '只留一格');
        assert.equals('zz_last', m.get(15) as string);
    });

    suite.test('本日行程：過去時段有實際地點就用它，目前時段與其他格不變', () => {
        const cur = 7 * 2 + 3; // seq 17：第 3 日第 4 時段
        const base = dayItinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: cur, includePast: true });
        const actualPast = new Map<number, string>([[15, 'zz_real']]);
        const it = dayItinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: cur, includePast: true, actualPast });
        const hit = it.find((e) => e.past && e.slot === 2 && e.endSlot === 2);
        assert.isTrue(!!hit, '第 2 時段單獨成段');
        assert.equals('zz_real', (hit as { sceneId: string }).sceneId);
        assert.equals(base.find((e) => e.current)?.sceneId, it.find((e) => e.current)?.sceneId, '目前時段不變');
    });

    return suite;
}
