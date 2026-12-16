import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { encounterTimeOfDay, enterStreetEncounter, playableEncounterData } from '../assets/scripts/core/life/StreetEncounterPlay';
import { createStreetEncounterState, dismissMinor } from '../assets/scripts/core/life/StreetEncounterRoller';
import type { StreetEncounterData } from '../assets/scripts/core/life/StreetEncounterRoller';

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'street-encounters.json'), 'utf8')) as StreetEncounterData;
const HOTSPOTS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-practice-hotspots.json'), 'utf8')).hotspots as { skillId: string }[];

export function createStreetEncounterPlaySuite(): TestSuite {
    const suite = new TestSuite('StreetEncounterPlay');
    const ctx = (season: number, first: boolean) => ({ sceneId: 'mkt_street', timeOfDay: 'day', season, firstStreetVisit: first });

    suite.test('只放接得起來的：每一件都有對應的技能小遊戲', () => {
        const playable = playableEncounterData(DATA).encounters;
        assert.isTrue(playable.length > 0);
        for (const e of playable) assert.isTrue(HOTSPOTS.some((h) => h.skillId === e.task.skill), `${e.id} 找不到小遊戲`);
    });

    suite.test('第一次逛街固定遇到馬車；沒做完再進來還是他', () => {
        const state = createStreetEncounterState();
        const first = enterStreetEncounter(DATA, state, ctx(0, true), () => 0.99);
        assert.equals(first?.id, 'broken_cart');
        assert.equals(enterStreetEncounter(DATA, state, ctx(0, false), () => 0)?.id, 'broken_cart');
        assert.equals(state.minorUsed, 1);
        dismissMinor(state, 'broken_cart');
        assert.equals(enterStreetEncounter(DATA, state, ctx(0, false), () => 0.99), null);
    });

    suite.test('時段換算', () => {
        assert.equals(encounterTimeOfDay(0), 'day');
        assert.equals(encounterTimeOfDay(4), 'dusk');
        assert.equals(encounterTimeOfDay(6), 'night');
    });

    return suite;
}
