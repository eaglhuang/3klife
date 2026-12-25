import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { dayOfSeq, slotOfSeq } from '../assets/scripts/core/life/LifeClock';
import { routineBandOf } from '../assets/scripts/core/life/LifeRoutine';
import { resolveProfile } from '../assets/scripts/core/life/LifeFactors';
import { defaultStatesFromRoster } from '../assets/scripts/core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../assets/scripts/core/life/LifeScheduleProvider';
import { applyPilot, pilotDaily, pilotFallbackTexts, pilotMeetSlot, pilotRoutinesOf, pilotStartDayOffset, pilotStep } from '../assets/scripts/core/life/LifeRoutinePilot';
import type { PilotData, PilotStep } from '../assets/scripts/core/life/LifeRoutinePilot';
import { filterStreetData } from '../assets/scripts/ui/life/LifeStreetModel';
import type { LifeData } from '../assets/scripts/core/life/types';

function load<T>(name: string): T {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/data', name), 'utf8')) as T;
}

const HEROES = ['zhang-fei', 'sun-lu-ban', 'cao-jie'];
const SLOTS = [1, 2, 3, 4, 5, 6, 7];
const ROLES = ['warrior', 'strategist', 'official', 'female_general'];

/** 句子裡提到這些地方，人就得在那裡 */
const PLACE_WORDS: Record<string, string> = {
    大街: 'mkt_street', 茶館: 'mkt_teahouse', 茶攤: 'mkt_teahouse', 茶棚: 'mkt_teahouse', 酒館: 'mkt_tavern', 酒肆: 'mkt_tavern',
    客棧: 'mkt_inn', 鐵匠鋪: 'mkt_smithy', 藥鋪: 'mkt_pharmacy', 當鋪: 'mkt_pawn', 書坊: 'mkt_bookshop', 澡堂: 'mkt_bath',
    衙門: 'gov_office', 校場: 'mil_arena', 道場: 'mil_arena', 城樓: 'mil_city', 書齋: 'gov_library',
};

function pilot(): PilotData {
    const scenes = load<LifeData['scenes']>('life-scenes.json').scenes;
    const venues = load<{ venues: string[] }>('life-proto-street.json').venues;
    const routines = load<PilotData['routines']>('life-hero-routines-40.json');
    return {
        config: load('life-routine-pilot.json'), routines, days: load('life-ordinary-days-30.json'),
        openSlots: Object.fromEntries(scenes.filter((s) => venues.indexOf(s.id) >= 0).map((s) => [s.id, s.openSlots])),
        // 測試用編號：「個性:職務」
        personOf: (id) => {
            const [trait, roleCat] = id.split(':');
            const stats = routines.meta.traitStats[trait];
            return stats ? { ...stats, roleCat } : { soc: 50, stub: 40, roleCat: 'warrior' };
        },
    };
}

/** 依翻譯鍵反查這句標的地點 */
function labeledPlace(data: PilotData, key: string): string {
    const [, , id, band] = key.split('.');
    if (id === 'place') return band;
    if (band === 'streetGreet') return 'mkt_street';
    const routine = data.routines.routines.find((r) => r.id === id)!;
    return data.config.textPlace[`${id}.${band}`] ?? routine.slots[band as 'noon'].place;
}

function checkStep(data: PilotData, step: PilotStep, slot: number, who: string): void {
    assert.equals(labeledPlace(data, step.textKey), step.place, `${who} ${slot} ${step.text}`);
    assert.isTrue(data.openSlots[step.place].indexOf(slot) >= 0, `${who} ${slot} ${step.place} 沒開`);
    Object.keys(PLACE_WORDS).forEach((w) => {
        if (step.text.indexOf(w) >= 0) assert.equals(PLACE_WORDS[w], step.place, `${who} ${slot} ${step.text}`);
    });
}

export function createLifeRoutinePilotSuite(): TestSuite {
    const suite = new TestSuite('LifeRoutinePilot');

    suite.test('40 組每個時段：文字標的地點＝實際地點、有開', () => {
        const data = pilot();
        assert.equals(data.routines.routines.length, 40);
        for (const r of data.routines.routines) {
            const hero = { trait: r.trait, routines: [r.id], ordinary: [], emote: '', clip: null };
            const one: PilotData = { ...data, config: { ...data.config, heroes: { x: hero } } };
            for (const slot of SLOTS) {
                const step = pilotStep(one, 'x', 1, slot)!;
                checkStep(one, step, slot, r.id);
                assert.equals(pilotFallbackTexts(one, 'x')[step.textKey], step.text);
                assert.equals(step.textKey.indexOf('life.routine.'), 0);
                assert.isTrue(routineBandOf(slot) !== undefined);
            }
        }
    });

    suite.test('每種個性×職務至少 3 種不同的一天輪著出；40 組都用得到', () => {
        const data = pilot();
        const used = new Set<string>();
        for (const trait of Object.keys(data.routines.meta.traitStats)) {
            for (const role of ROLES) {
                const id = `${trait}:${role}`;
                pilotRoutinesOf(data, id).forEach((r) => used.add(r.id));
                const days = [0, 1, 2].map((d) => JSON.stringify(SLOTS.map((s) => pilotStep(data, id, 5, s, d)!.textKey)));
                assert.equals(new Set(days).size, 3, id);
            }
        }
        assert.equals(used.size, 40);
    });

    suite.test('同一天重讀結果相同', () => {
        const run = (): string => {
            const data = pilot();
            return JSON.stringify(HEROES.map((id) => [SLOTS.map((s) => pilotStep(data, id, 12, s, 2)), pilotDaily(data, id, 12, 2)]));
        };
        assert.equals(run(), run());
    });

    suite.test('指定三人個性對得上、表情動作各異', () => {
        const data = pilot();
        const heroes = HEROES.map((id) => data.config.heroes[id]);
        assert.equals(new Set(heroes.map((h) => h.emote)).size, 3);
        assert.equals(new Set(heroes.map((h) => h.clip)).size, 3);
        HEROES.forEach((id) => {
            const hero = data.config.heroes[id];
            assert.equals(pilotRoutinesOf(data, id).length, 3);
            pilotRoutinesOf(data, id).forEach((r) => assert.equals(r.trait, hero.trait));
            hero.ordinary.forEach((od) => assert.equals(data.days.days.find((d) => d.id === od)?.trait, hero.trait));
        });
    });

    suite.test('名單全員照作息；街上不超過上限、三人碰面、每人都輪得到上街、占用中不動', () => {
        const data = pilot();
        const venues = load<{ venues: string[] }>('life-proto-street.json').venues;
        const life = filterStreetData({
            profiles: load('life-profile.json'), factors: load('life-factors.json'),
            scenes: load('life-scenes.json'), roster: load('life-roster.json'),
        } as LifeData, venues);
        const real = (id: string): string => id.replace(/_/g, '-');
        data.personOf = (id) => {
            const p = resolveProfile(life.profiles, id.replace(/-/g, '_'));
            return { soc: p.sociability, stub: p.stubbornness, roleCat: 'warrior' };
        };
        const states = defaultStatesFromRoster(life);
        const walked = new Set<string>();
        let ids: string[] = [];
        for (let seq = 0; seq < 140; seq++) {
            const base = DEFAULT_SCHEDULE_PROVIDER.snapshot({ data: life, quarter: 1, slotSeq: seq, states });
            const out = applyPilot(base, data, 5, real, { max: 5, canStand: () => true });
            ids = Object.keys(out.choices);
            const street = ids.filter((id) => out.choices[id].sceneId === 'mkt_street');
            assert.isTrue(street.length <= 5, `seq ${seq} 街上 ${street.length}`);
            street.forEach((id) => walked.add(id));
            ids.forEach((id) => {
                const c = out.choices[id];
                if (base.choices[id].reason === 'occupied') assert.equals(JSON.stringify(c), JSON.stringify(base.choices[id]));
                else checkStep(data, { place: c.sceneId, textKey: c.activityKey!, text: pilotFallbackTexts(data, real(id))[c.activityKey!] }, slotOfSeq(seq), id);
            });
            if (slotOfSeq(seq) === pilotMeetSlot(data, 5, dayOfSeq(seq))) {
                HEROES.map((h) => h.replace(/-/g, '_')).filter((h) => base.choices[h] && base.choices[h].reason !== 'occupied')
                    .forEach((h) => {
                        assert.equals(out.choices[h].sceneId, 'mkt_street', h);
                        assert.isTrue(/\.streetGreet$/.test(out.choices[h].activityKey!), h);
                    });
            }
        }
        assert.equals(walked.size, ids.length);
    });

    suite.test('讀檔起始日偏移：用已存的本季打工次數；同一份存檔讀兩次相同；換季歸零', () => {
        const saved = { season: '1-2', counts: { 'zhang-fei': 2, 'sun-lu-ban': 1 } };
        assert.equals(pilotStartDayOffset(saved, '1-2'), 3);
        assert.equals(pilotStartDayOffset(saved, '1-2'), pilotStartDayOffset(JSON.parse(JSON.stringify(saved)), '1-2'));
        assert.equals(pilotStartDayOffset({ season: '1-2', counts: { a: 1 } }, '1-2') !== pilotStartDayOffset({ season: '1-2', counts: { a: 2 } }, '1-2'), true);
        assert.equals(pilotStartDayOffset(saved, '1-3'), 0);
        assert.equals(pilotStartDayOffset({ season: '', counts: {} }, '1-2'), 0);
        assert.equals(pilotStartDayOffset({ season: '1-2', counts: { a: -3, b: 0.9 } }, '1-2'), 0);
    });

    suite.test('起始日偏移是整數生活日：時段不變、日序號照數；每天都有碰面時段', () => {
        const data = pilot();
        for (const k of [0, 1, 4, 12]) {
            const seq = 2 + k * 7;
            assert.equals(dayOfSeq(seq), k);
            assert.equals(slotOfSeq(seq), slotOfSeq(2));
            for (let d = k; d < k + 3; d++) {
                assert.isTrue(SLOTS.indexOf(pilotMeetSlot(data, 5, d)) >= 0, `day ${d}`);
            }
        }
    });

    return suite;
}
