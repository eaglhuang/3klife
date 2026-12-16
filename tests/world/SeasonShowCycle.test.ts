/**
 * 季序呼叫端整合測試（PROG-2-12278）：GameSession 換季 → SeasonShowCycle 依序產生事件 → buildShowScript 帶 seasonIndex。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { createSeasonCycle, createSeasonCycleSink, toShowScriptInput, type SeasonCycleStep } from '../../assets/scripts/core/world/SeasonShowCycle';
import { normalizeGenParams } from '../../assets/scripts/core/world/SeasonEventGenerator';
import { buildShowScript, type ShowScriptInput } from '../../assets/scripts/core/world/SeasonShowStage';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data');
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8'));

function realWorld() {
    const geo = readJson('world-geo.v1.json') as { cities: Array<{ id: string; province: string; tier?: string; capital?: boolean }>; roads: Array<{ from: string; to: string }> };
    const seats = (readJson('hall-map/hall-map-events.json') as { nationSeats: Record<string, string> }).nationSeats;
    const overrides = (readJson('world-city-owner.v1.json') as { overrides: Record<string, string> }).overrides;
    const pn: Record<string, string> = {};
    Object.keys(seats).forEach((n) => { if (!pn[seats[n]]) pn[seats[n]] = n; });
    const startOwners: Record<string, string> = {};
    geo.cities.forEach((c) => { const n = overrides[c.id] ?? pn[c.province]; if (n) startOwners[c.id] = n; });
    return { cities: geo.cities, roads: geo.roads, startOwners };
}
const params = normalizeGenParams(readJson('season-event-gen.provisional.json'));
const tuning = readJson('season-show-tuning.json') as ShowScriptInput['tuning'];

export function createSeasonShowCycleSuite(): TestSuite {
    const suite = new TestSuite('SeasonShowCycle');

    suite.test('一年四季依序呼叫：季序 0～3、事件 id 帶對應季、seasonIndex 傳進演出腳本', () => {
        const cycle = createSeasonCycle({ world: realWorld(), params, seed: 7 });
        const steps: SeasonCycleStep[] = [];
        const scripts: Array<number | undefined> = [];
        const sink = createSeasonCycleSink(cycle, (st) => {
            steps.push(st);
            const input = toShowScriptInput({ tuning }, st);
            scripts.push(buildShowScript(input).seasonIndex);
        });
        for (let s = 0; s < 4; s++) sink({ seasonIndex: s });
        assert.equals(4, steps.length);
        assert.equals('0,1,2,3', steps.map((x) => x.seasonIndex).join(','));
        assert.equals('0,1,2,3', scripts.join(','));
        steps.forEach((st) => st.graded.forEach((g) => assert.isTrue(g.event.id.startsWith(`gen:${st.seasonIndex}:`), `事件 ${g.event.id} 屬於季 ${st.seasonIndex}`)));
        assert.equals(4, cycle.nextSeason);
        assert.isTrue(steps.reduce((n, x) => n + x.graded.length, 0) > 0, '一年內應有事件');
    });

    suite.test('同一季重複呼叫回同一份結果，世界不多走一步；舊季不倒退；沒帶 seasonIndex 的輸入維持 undefined', () => {
        const cycle = createSeasonCycle({ world: realWorld(), params, seed: 7 });
        const a = cycle.step(0);
        const again = cycle.step(0);
        assert.isTrue(a === again, '同季同物件');
        cycle.step(1);
        assert.equals(0, cycle.step(0).graded.length);
        assert.equals(2, cycle.nextSeason);
        assert.equals(undefined, buildShowScript({ tuning, graded: [] }).seasonIndex);
    });

    suite.test('固定種子重跑結果相同；sink 內丟例外不外洩', () => {
        const run = (): string => {
            const c = createSeasonCycle({ world: realWorld(), params, seed: 3 });
            let out = '';
            for (let s = 0; s < 4; s++) out += c.step(s).graded.map((g) => g.event.id + g.event.kind + (g.event.cityId ?? '')).join('|') + ';';
            return out;
        };
        assert.equals(run(), run());
        const sink = createSeasonCycleSink(createSeasonCycle({ world: realWorld(), params, seed: 1 }), () => { throw new Error('boom'); });
        sink({ seasonIndex: 0 });
    });

    suite.test('GameSession 接線：每次 advanceSeason 呼叫 sink，季序依序 0～3；不掛 sink 時照常換季', async () => {
        services().initialize();
        const s = new GameSession(23);
        s.setRosterStore(new InMemoryRosterStore([]));
        s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
        s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        s.setAutoSave(false);
        s.startNewGame(31);
        await s.advanceSeason(); // 沒掛 sink：不應丟例外
        const cycle = createSeasonCycle({ world: realWorld(), params, seed: 9, startSeason: 1 });
        const got: number[] = [];
        s.setSeasonWorldSink(createSeasonCycleSink(cycle, (st) => { got.push(st.seasonIndex); }));
        for (let i = 0; i < 4; i++) await s.advanceSeason();
        assert.equals('1,2,3,4', got.join(','));
        s.setSeasonWorldSink(null);
        await s.advanceSeason();
        assert.equals(4, got.length);
    });

    return suite;
}
