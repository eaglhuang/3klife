/**
 * LifeScheduleProvider.test.ts — 「某武將某時段在哪」的單一入口
 * 鎖住：預設實作與現行 buildSnapshot／dayItinerary 結果一致（含 previous 串接）、
 * 注入假 provider 時行程跟著變、呼叫端（大街、行程、找人、招賢館、路人傳聞）都經過入口、
 * 玩家指派與需求改道的覆寫仍排在作息之前。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { buildSnapshot, defaultStatesFromRoster, activeRosterIds } from '../assets/scripts/core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../assets/scripts/core/life/LifeScheduleProvider';
import type { ScheduleProvider } from '../assets/scripts/core/life/LifeScheduleProvider';
import { dayItinerary } from '../assets/scripts/core/life/LifeWhereabouts';
import type { LifeData, LifeSlot, LifeSnapshot } from '../assets/scripts/core/life/types';

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'assets', 'resources', 'data');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadData(): LifeData {
    const load = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));
    return {
        profiles: load('life-profile.json'),
        factors: load('life-factors.json'),
        scenes: load('life-scenes.json'),
        roster: load('life-roster.json'),
    };
}

export function createLifeScheduleProviderSuite(): TestSuite {
    const suite = new TestSuite('LifeScheduleProvider (作息單一入口)');

    suite.test('預設實作的快照與 buildSnapshot 完全一致（含 previous 串接、換季）', () => {
        const data = loadData();
        const states = defaultStatesFromRoster(data);
        let prevA: LifeSnapshot | null = null;
        let prevB: LifeSnapshot | null = null;
        for (let seq = 0; seq < 8; seq++) {
            const quarter = seq < 5 ? 1 : 2;
            const a = buildSnapshot({ data, quarter, slotSeq: seq, states, previous: prevA });
            const b = DEFAULT_SCHEDULE_PROVIDER.snapshot({ data, quarter, slotSeq: seq, states, previous: prevB });
            assert.equals(JSON.stringify(a), JSON.stringify(b), `時段 ${seq} 應一致`);
            prevA = a;
            prevB = b;
        }
    });

    suite.test('預設 sceneOf 讀快照的 choices；沒有快照或查無此人回 undefined', () => {
        const data = loadData();
        const snap = DEFAULT_SCHEDULE_PROVIDER.snapshot({ data, quarter: 1, slotSeq: 3, states: defaultStatesFromRoster(data) });
        const who = activeRosterIds(data)[0];
        assert.equals(snap.choices[who].sceneId, DEFAULT_SCHEDULE_PROVIDER.sceneOf(snap, who));
        assert.equals(undefined, DEFAULT_SCHEDULE_PROVIDER.sceneOf(null, who));
        assert.equals(undefined, DEFAULT_SCHEDULE_PROVIDER.sceneOf(snap, 'nobody-here'));
    });

    suite.test('預設行程與 dayItinerary 結果一致', () => {
        const data = loadData();
        const states = defaultStatesFromRoster(data);
        const who = activeRosterIds(data)[0];
        const cur = 4;
        const direct = dayItinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: cur });
        const viaProvider = DEFAULT_SCHEDULE_PROVIDER.itinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: cur });
        assert.equals(JSON.stringify(direct), JSON.stringify(viaProvider));
    });

    suite.test('注入假 provider：行程的逐時段快照改走注入的 snapshot，目前段仍用玩家覆寫的地點', () => {
        const data = loadData();
        const states = defaultStatesFromRoster(data);
        const who = activeRosterIds(data)[0];
        const fake = (input: Parameters<typeof buildSnapshot>[0]): LifeSnapshot => {
            const base = buildSnapshot(input);
            return { ...base, choices: { ...base.choices, [who]: { generalId: who, sceneId: 'FAKE_VENUE', reason: 'chosen' } } };
        };
        const it = dayItinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: 4, snapshot: fake });
        assert.isTrue(it.length >= 1, '應有行程');
        it.forEach((e) => assert.equals('FAKE_VENUE', e.sceneId, '行程地點應來自注入的 provider'));
        const withOverride = dayItinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: 4, currentSceneId: 'PLAYER_PICK', snapshot: fake });
        assert.equals('PLAYER_PICK', withOverride[0].sceneId, '目前這一段仍以玩家覆寫為準');
    });

    suite.test('假 provider 的 sceneOf 與 snapshot 可替換：呼叫端只看介面', () => {
        const data = loadData();
        const states = defaultStatesFromRoster(data);
        const who = activeRosterIds(data)[0];
        const fake: ScheduleProvider = {
            snapshot: (input) => ({ ...buildSnapshot(input), choices: { [who]: { generalId: who, sceneId: 'ALT', reason: 'chosen' } } }),
            itinerary: () => [{ slot: 0 as LifeSlot, endSlot: 0 as LifeSlot, sceneId: 'ALT', current: true }],
            sceneOf: (snap, id) => (snap ? snap.choices[id]?.sceneId : undefined),
        };
        const snap = fake.snapshot({ data, quarter: 1, slotSeq: 0, states });
        assert.equals('ALT', fake.sceneOf(snap, who) as string);
        assert.equals('ALT', fake.itinerary({ data, quarter: 1, states, personId: who, currentSlotSeq: 0 })[0].sceneId);
    });

    suite.test('接線守衛：大街只經過 this.schedule；不再直接呼叫 buildSnapshot／dayItinerary', () => {
        const scene = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
        assert.isFalse(/[^.\w]buildSnapshot\(/.test(scene), '大街不直接算快照');
        assert.isFalse(/[^.\w]dayItinerary\(/.test(scene), '大街不直接算行程');
        assert.isTrue(scene.indexOf('this.scheduleProvider.snapshot({') >= 0, '快照經排程入口');
        assert.isTrue(scene.indexOf('this.scheduleProvider.itinerary({') >= 0, '行程經排程入口');
        assert.isTrue(scene.indexOf('options.schedule ?? DEFAULT_SCHEDULE_PROVIDER') >= 0, 'init 可注入替換');
        assert.isFalse(/choices\[[^\]]+\]\?\.sceneId/.test(scene), '場景查詢一律走 sceneOf');
    });

    suite.test('覆寫順序：玩家指令 > 社交改道 > 補位 > 作息入口', () => {
        const scene = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
        const start = scene.indexOf('private venueChoiceOf(');
        const body = scene.slice(start, scene.indexOf('\n    }', start));
        const cmd = body.indexOf('venueCommands.venueOf(id)');
        const social = body.indexOf('this.social?.venueOverrideOf(id)');
        const fill = body.indexOf('this.streetFillSet.has(id)');
        const sched = body.indexOf('this.scheduleProvider.sceneOf(snap, id)');
        assert.isTrue(cmd >= 0 && cmd < social && social < fill && fill < sched, '覆寫仍排在作息之前');
    });

    suite.test('其他呼叫端（招賢館路人傳聞、大街示範）也經過預設入口', () => {
        const recruit = read('assets/scripts/ui/coreux/RecruitAreas.ts');
        assert.isTrue(recruit.indexOf('schedule.snapshot(') >= 0, '招賢館快照經入口');
        assert.isFalse(/[^.\w]buildSnapshot\(/.test(recruit), '招賢館不直接算快照');
        const proto = read('assets/scripts/ui/life/cocos/StreetQHeadProto.ts');
        assert.isFalse(/[^.\w]buildSnapshot\(/.test(proto), '大街示範不直接算快照');
        assert.isTrue(proto.indexOf('DEFAULT_SCHEDULE_PROVIDER.snapshot(') >= 0, '示範快照經入口');
    });

    return suite;
}
