import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { defaultStatesFromRoster } from '../assets/scripts/core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../assets/scripts/core/life/LifeScheduleProvider';
import { createRoutineScheduleProvider, pickRoutine, routineAgeOf, routineBandOf, routineStepOf } from '../assets/scripts/core/life/LifeRoutine';
import type { RoutineFacts, RoutineFile } from '../assets/scripts/core/life/LifeRoutine';
import { filterStreetData } from '../assets/scripts/ui/life/LifeStreetModel';
import { LIFE_ROUTINE_ZH } from '../assets/scripts/ui/life/cocos/LifeRoutineText';
import type { LifeData, LifeSnapshot } from '../assets/scripts/core/life/types';

function load<T>(name: string): T {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/data', name), 'utf8')) as T;
}

function setup() {
    const file = load<RoutineFile>('life-hero-routines.json');
    const venues = load<{ venues: string[] }>('life-proto-street.json').venues;
    const data = filterStreetData({
        profiles: load('life-profile.json'), factors: load('life-factors.json'),
        scenes: load('life-scenes.json'), roster: load('life-roster.json'),
    } as LifeData, venues);
    const ages = load<{ id: string; age?: number }[]>('generals.json');
    const factsOf = (id: string): RoutineFacts => ({ age: ages.find((g) => g.id === id.replace(/_/g, '-'))?.age });
    return { file, data, venues, factsOf, provider: createRoutineScheduleProvider(DEFAULT_SCHEDULE_PROVIDER, file, factsOf) };
}

const countOf = (snap: LifeSnapshot): Record<string, number> => {
    const out: Record<string, number> = {};
    Object.keys(snap.choices).forEach((id) => { const s = snap.choices[id].sceneId; out[s] = (out[s] || 0) + 1; });
    return out;
};

export function createLifeRoutineSuite(): TestSuite {
    const suite = new TestSuite('LifeRoutine');

    suite.test('時段與年齡分段', () => {
        assert.equals(JSON.stringify(['morning', 'morning', 'noon', 'noon', 'evening', 'evening', 'lateNight']), JSON.stringify([1, 2, 3, 4, 5, 6, 7].map(routineBandOf)));
        assert.equals(JSON.stringify(['幼年', '少年', '少年', '壯年', '壯年', '老年', '壯年']), JSON.stringify([12, 13, 19, 20, 49, 50, undefined].map(routineAgeOf)));
    });

    suite.test('同一武將固定同一套，且年紀相符', () => {
        const { file } = setup();
        const traits = { sociability: 20, stubbornness: 65, chronotype: 'day' };
        const a = pickRoutine(file, 'x', traits, { age: 60 });
        assert.equals(a?.id, pickRoutine(file, 'x', traits, { age: 60 })?.id);
        assert.equals(a?.age, '老年');
        assert.equals(a?.personality, '孤僻');
    });

    suite.test('改道只在條件成立的那一段', () => {
        const { file } = setup();
        const item = file.items.find((i) => i.id === 'rt_prime_01')!;
        assert.equals(routineStepOf(item, 5, {}).place, 'mkt_tavern');
        assert.equals(routineStepOf(item, 5, { quarrel: true }).place, 'mil_arena');
        assert.equals(routineStepOf(item, 1, { quarrel: true }).textKey, 'life.routine.rt_prime_01.morning');
    });

    suite.test('每個活動鍵都有備援文字', () => {
        const { file } = setup();
        file.items.forEach((i) => ['morning', 'noon', 'evening', 'lateNight', 'alt'].forEach((b) =>
            assert.isTrue(!!LIFE_ROUTINE_ZH[`life.routine.${i.id}.${b}`], `${i.id}.${b}`)));
    });

    suite.test('分布：只去有的店、不超量、原本有人的店不會變空', () => {
        const { data, venues, provider } = setup();
        const states = defaultStatesFromRoster(data);
        let moved = 0;
        for (let slot = 0; slot < 7; slot++) {
            const input = { data, quarter: 0, slotSeq: slot, states };
            const base = countOf(DEFAULT_SCHEDULE_PROVIDER.snapshot(input));
            const snap = provider.snapshot(input);
            const now = countOf(snap);
            Object.keys(base).forEach((s) => assert.isTrue((now[s] || 0) >= 1, `slot ${slot + 1} ${s} 變空`));
            Object.keys(snap.choices).forEach((id) => {
                const c = snap.choices[id];
                if (!c.activityKey) return;
                moved++;
                assert.isTrue(venues.indexOf(c.sceneId) >= 0, c.sceneId);
            });
            console.log(`slot ${slot + 1} base ${JSON.stringify(base)} routine ${JSON.stringify(now)}`);
        }
        assert.isTrue(moved > 0, '沒有任何人套到作息');
    });

    suite.test('行程與快照同一層，活動鍵只跟著作息地點', () => {
        const { data, provider } = setup();
        const states = defaultStatesFromRoster(data);
        const personId = states[0].generalId;
        const list = provider.itinerary({ data, quarter: 0, states, personId, currentSlotSeq: 0, currentSceneId: 'mkt_pawn' });
        assert.equals(list[0].sceneId, 'mkt_pawn');
        const choice = provider.snapshot({ data, quarter: 0, slotSeq: 0, states }).choices[personId];
        if (choice.sceneId !== 'mkt_pawn') assert.equals(list[0].activityKey, undefined);
    });

    return suite;
}
