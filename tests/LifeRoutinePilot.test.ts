import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { defaultStatesFromRoster } from '../assets/scripts/core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../assets/scripts/core/life/LifeScheduleProvider';
import { createPilotScheduleProvider, pilotDaily, pilotFallbackTexts, pilotMeetSlot, pilotStep } from '../assets/scripts/core/life/LifeRoutinePilot';
import type { PilotData } from '../assets/scripts/core/life/LifeRoutinePilot';
import { filterStreetData } from '../assets/scripts/ui/life/LifeStreetModel';
import type { LifeData } from '../assets/scripts/core/life/types';

function load<T>(name: string): T {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/data', name), 'utf8')) as T;
}

const HEROES = ['zhang-fei', 'sun-lu-ban', 'cao-jie'];
const SLOTS = [1, 2, 3, 4, 5, 6, 7];

function pilot(): PilotData {
    return { config: load('life-routine-pilot.json'), routines: load('life-hero-routines-40.json'), days: load('life-ordinary-days-30.json') };
}

export function createLifeRoutinePilotSuite(): TestSuite {
    const suite = new TestSuite('LifeRoutinePilot');

    suite.test('任取十天：三人都在大街同一時段碰面', () => {
        const data = pilot();
        for (const season of [0, 1, 2, 3, 7, 11, 29, 40, 101, 9999]) {
            const slot = pilotMeetSlot(data, season);
            for (const id of HEROES) assert.equals(pilotStep(data, id, season, slot)?.place, 'mkt_street');
        }
    });

    suite.test('同一天重讀結果相同', () => {
        const run = (): string => {
            const data = pilot();
            return JSON.stringify(HEROES.map((id) => [SLOTS.map((s) => pilotStep(data, id, 12, s)), pilotDaily(data, id, 12)]));
        };
        assert.equals(run(), run());
    });

    suite.test('三人各時段地點、活動、小日常、表情都不同；會換地點', () => {
        const data = pilot();
        const heroes = HEROES.map((id) => data.config.heroes[id]);
        assert.equals(new Set(heroes.map((h) => h.emote)).size, 3);
        assert.equals(new Set(heroes.map((h) => h.clip)).size, 3);
        for (let season = 0; season < 40; season++) {
            const days = HEROES.map((id) => SLOTS.map((s) => pilotStep(data, id, season, s)!));
            days.forEach((day) => assert.isTrue(new Set(day.map((s) => s.place)).size >= 2));
            for (let i = 0; i < 6; i++) {
                if (i + 1 === pilotMeetSlot(data, season)) continue;
                assert.equals(new Set(days.map((d) => d[i].place)).size, 3, `季 ${season} 時段 ${i + 1}`);
            }
            assert.equals(new Set(days.map((d) => d[0].text)).size, 3);
            assert.equals(new Set(HEROES.map((id) => pilotDaily(data, id, season)?.text)).size, 3);
        }
    });

    suite.test('每個地點在該時段有開、個性對得上、活動都有備援文字', () => {
        const data = pilot();
        const scenes = load<LifeData['scenes']>('life-scenes.json').scenes;
        const venues = load<{ venues: string[] }>('life-proto-street.json').venues;
        for (const id of HEROES) {
            const hero = data.config.heroes[id];
            for (const rid of hero.routines) {
                assert.equals((data.routines.routines.find((r) => r.id === rid) as unknown as { trait: string }).trait, hero.trait);
                const one: PilotData = { ...data, config: { ...data.config, meet: { scene: 'mkt_street', slots: [0] }, heroes: { [id]: { ...hero, routines: [rid] } } } };
                for (const slot of SLOTS) {
                    const step = pilotStep(one, id, 1, slot)!;
                    const scene = scenes.find((s) => s.id === step.place)!;
                    assert.isTrue(venues.indexOf(step.place) >= 0 && scene.openSlots.indexOf(slot as 1) >= 0, `${rid} ${slot} ${step.place}`);
                    assert.isTrue(slot !== 7 || !!scene.lateNightKind, `${rid} 深夜 ${step.place}`);
                    assert.equals(pilotFallbackTexts(one, id)[step.textKey], step.text);
                }
            }
            for (const od of hero.ordinary) assert.equals(data.days.days.find((d) => d.id === od)?.trait, hero.trait);
        }
    });

    suite.test('只改試行武將，其他人照舊；占用中不動', () => {
        const data = pilot();
        const venues = load<{ venues: string[] }>('life-proto-street.json').venues;
        const life = filterStreetData({
            profiles: load('life-profile.json'), factors: load('life-factors.json'),
            scenes: load('life-scenes.json'), roster: load('life-roster.json'),
        } as LifeData, venues);
        const input = { data: life, quarter: 1, slotSeq: 0, states: defaultStatesFromRoster(life) };
        const base = DEFAULT_SCHEDULE_PROVIDER.snapshot(input);
        const out = createPilotScheduleProvider(DEFAULT_SCHEDULE_PROVIDER, data, () => 5, (id) => id.replace(/_/g, '-')).snapshot(input);
        Object.keys(base.choices).forEach((id) => {
            if (id === 'zhang_fei' && base.choices[id].reason !== 'occupied') assert.equals(out.choices[id].sceneId, pilotStep(data, 'zhang-fei', 5, 1)!.place);
            else assert.equals(JSON.stringify(out.choices[id]), JSON.stringify(base.choices[id]));
        });
        assert.isTrue(!!base.choices.zhang_fei);
    });

    return suite;
}
