/**
 * WorldMapAnimPlanner.test.ts — 天下大地圖事件 → 動畫工作（PROG-2-12195，provisional）
 *
 * geo 以測試內的假資料代替（WorldGeo.ts 由 geo 代理另寫，合併後結構相容）。
 */
import { assert, TestSuite } from '../TestRunner';
import {
    AnimJob,
    MapPt,
    WorldMapAnimTuning,
    WorldMapEventInput,
    WorldMapGeoLookup,
    parseWorldMapAnimTuning,
    planAnimJobs,
} from '../../assets/scripts/core/world/WorldMapAnimPlanner';

function loadJson<T>(rel: string): T {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8')) as T;
}

const POINTS: Record<string, MapPt> = {
    A: { x: 0.2, y: 0.3 },
    B: { x: 0.5, y: 0.5 },
    C: { x: 0.8, y: 0.2 },
};
const ROADS: [string, string][] = [['A', 'B'], ['B', 'C']];
const CAPITALS: Record<string, string> = { P1: 'A', P2: 'B' };
const SEATS: Record<string, string> = { N1: 'C' };

/** 假 geo：三座城、兩條路；只認這些 id。 */
function fakeGeo(): WorldMapGeoLookup {
    return {
        cityPoint: (id) => POINTS[id] ?? null,
        findPath(from, to) {
            if (!POINTS[from] || !POINTS[to]) return null;
            const linked = ROADS.some(([a, b]) => (a === from && b === to) || (a === to && b === from));
            if (!linked) return null;
            return { cityIds: [from, to], points: [POINTS[from], POINTS[to]] };
        },
        capitalOf: (p) => CAPITALS[p] ?? null,
        seatCityOf: (n) => SEATS[n] ?? null,
    };
}

function tuning(): WorldMapAnimTuning {
    return parseWorldMapAnimTuning(loadJson('assets/resources/data/world-map-anim.json'));
}

function baseEvent(over: Partial<WorldMapEventInput> = {}): WorldMapEventInput {
    return {
        provinceId: 'P2',
        label: '戰事',
        glyph: '戰',
        fx: 'clash',
        fxColor: '#2255AA',
        fromCityId: 'A',
        toCityId: 'B',
        ...over,
    };
}

function kinds(jobs: AnimJob[]): string {
    return jobs.map((j) => j.kind).join(',');
}

export function createWorldMapAnimPlannerSuite(): TestSuite {
    const suite = new TestSuite('WorldMapAnimPlanner');
    const geo = fakeGeo();
    const t = tuning();

    suite.test('war：有君主且兵力中等 → 軍隊（6 人）先行、抵達後君主對撞', () => {
        const jobs = planAnimJobs(baseEvent({ rulers: ['liu', 'cao'], attackPower: 50 }), geo, t);
        assert.equals('army,duel', kinds(jobs));
        const army = jobs[0];
        assert.equals(6, army.count ?? -1);
        assert.equals(t.durationSec.army, army.durationSec);
        assert.equals('#2255AA', army.colorHex);
        assert.equals(2, army.path.length);
        assert.equals(POINTS.B.x, army.path[army.path.length - 1].x);
        const duel = jobs[1];
        assert.equals('liu', duel.rulerA ?? '');
        assert.equals('cao', duel.rulerB ?? '');
        assert.equals(t.durationSec.duel, duel.durationSec);
        assert.equals(POINTS.B.x, duel.path[0].x, '對撞發生在抵達城');
    });

    suite.test('siege 無君主 → 只有軍隊，不產生對撞', () => {
        const jobs = planAnimJobs(baseEvent({ attackPower: 10 }), geo, t);
        assert.equals('army', kinds(jobs));
        assert.equals(5, jobs[0].count ?? -1, '兵力低於第二級取最低人數');
    });

    suite.test('campaign 兵力高 → 人數上限 8', () => {
        const jobs = planAnimJobs(baseEvent({ attackPower: 95 }), geo, t);
        assert.equals(8, jobs[0].count ?? -1);
        assert.isTrue((jobs[0].count ?? 0) <= t.maxArmyCount);
    });

    suite.test('捕城：capturedCityId 產生插旗，帶新舊顏色與城 id', () => {
        const jobs = planAnimJobs(
            baseEvent({ fx: 'festival', capturedCityId: 'C', newOwnerColor: '#AA2222', oldOwnerColor: '#2255AA' }),
            geo,
            t,
        );
        assert.equals('flag', kinds(jobs));
        assert.equals('C', jobs[0].cityId ?? '');
        assert.equals('#AA2222', jobs[0].colorHex);
        assert.equals('#2255AA', jobs[0].fromColorHex ?? '');
        assert.equals(POINTS.C.x, jobs[0].path[0].x);
    });

    suite.test('缺城市 id 時退回州首府（capitalOf）', () => {
        const jobs = planAnimJobs(
            baseEvent({ fromCityId: undefined, toCityId: undefined, fromProvinceId: 'P1', toProvinceId: 'P2' }),
            geo,
            t,
        );
        assert.equals('army', kinds(jobs));
        assert.equals(POINTS.A.x, jobs[0].path[0].x, '從 P1 首府 A 出發');
        assert.equals(POINTS.B.x, jobs[0].path[1].x, '到 P2 首府 B');
    });

    suite.test('缺城市且州也查不到首府 → 略過軍隊與對撞', () => {
        const jobs = planAnimJobs(
            baseEvent({ fromCityId: undefined, toCityId: undefined, fromProvinceId: 'PX', toProvinceId: 'PY', rulers: ['a', 'b'] }),
            geo,
            t,
        );
        assert.equals(0, jobs.length);
    });

    suite.test('路不通（findPath 為 null）→ 不產生軍隊與對撞', () => {
        const jobs = planAnimJobs(baseEvent({ fromCityId: 'A', toCityId: 'C', rulers: ['a', 'b'] }), geo, t);
        assert.equals(0, jobs.length);
    });

    suite.test('同一事件最多 3 個 job（war + 君主 + 捕城）', () => {
        const jobs = planAnimJobs(
            baseEvent({ rulers: ['liu', 'cao'], capturedCityId: 'B', newOwnerColor: '#AA2222' }),
            geo,
            t,
        );
        assert.equals('army,duel,flag', kinds(jobs));
        assert.isTrue(jobs.length <= 3);
    });

    suite.test('maxJobsPerEvent 可由資料縮小', () => {
        const small: WorldMapAnimTuning = { ...t, maxJobsPerEvent: 1 };
        const jobs = planAnimJobs(baseEvent({ rulers: ['liu', 'cao'], capturedCityId: 'B' }), geo, small);
        assert.equals('army', kinds(jobs));
    });

    suite.test('非 clash 的 fx 不出軍隊；只有 capturedCityId 仍會插旗', () => {
        const none = planAnimJobs(baseEvent({ fx: 'festival', rulers: ['a', 'b'] }), geo, t);
        assert.equals(0, none.length);
        const flagOnly = planAnimJobs(baseEvent({ fx: 'shadow', capturedCityId: 'A' }), geo, t);
        assert.equals('flag', kinds(flagOnly));
    });

    suite.test('舊版 HallMapEvent（無新欄位）→ 不產生任何動畫', () => {
        const old: WorldMapEventInput = { provinceId: 'P1', label: 'x', glyph: 'x', fx: 'clash' };
        assert.equals(0, planAnimJobs(old, geo, t).length);
    });

    suite.test('同樣輸入產出相同結果（純函式）', () => {
        const ev = baseEvent({ rulers: ['liu', 'cao'], attackPower: 50, capturedCityId: 'C' });
        assert.equals(JSON.stringify(planAnimJobs(ev, geo, t)), JSON.stringify(planAnimJobs(ev, geo, t)));
    });

    suite.test('world-map-anim.json 通過驗證，預算為事件 3／duel 1', () => {
        assert.equals(3, t.budget.eventConcurrent);
        assert.equals(1, t.budget.duelConcurrent);
        assert.equals('army,duel', (t.fxAnims.clash ?? []).join(','));
        const counts = t.armyTiers.map((x) => x.count);
        assert.equals(counts.slice().sort((a, b) => a - b).join(','), counts.join(','), '人數分級由低到高');
        assert.isTrue(Math.max(...counts) <= 8);
    });

    suite.test('parseWorldMapAnimTuning 對壞資料丟明確錯誤', () => {
        const good = loadJson<Record<string, unknown>>('assets/resources/data/world-map-anim.json');
        const bad = { ...good, durationSec: { army: 0, duel: 2.4, flag: 0.6 } };
        assert.throws(() => parseWorldMapAnimTuning(bad));
        const noTiers = { ...good, armyTiers: [] };
        assert.throws(() => parseWorldMapAnimTuning(noTiers));
        const overCap = { ...good, maxArmyCount: 9 };
        assert.throws(() => parseWorldMapAnimTuning(overCap));
    });

    return suite;
}
