/**
 * BattleSharedWeather.test.ts — 戰場改讀共用天氣：預設開；關掉時一個位元都不差；開著時劇本照舊、雪轉霧、與大街同一份
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import weatherJson from '../assets/resources/data/world-weather.v1.json';
import seasonJson from '../assets/resources/data/battle-weather-season.json';
import encountersJson from '../assets/resources/data/encounters.json';
import { Weather } from '../assets/scripts/shared/CommonEnums';
import { createSeededRng, rollBattleWeather, seasonWeatherSeed, type BattleWeatherSeasonTable, type WeatherRollEncounter } from '../assets/scripts/core/systems/BattleWeatherRoll';
import { battleSharedWeather, resolveBattleWeatherPreview, resolveEncounterWeather, setBattleWeatherPreview, sharedBattleWeatherOn } from '../assets/scripts/core/systems/BattleSharedWeather';
import { applyFirstYearEntry } from '../assets/scripts/ui/scenes/FirstYearEntry';
import { currentWorldWeather, type WorldWeatherTable } from '../assets/scripts/core/systems/WorldWeather';

const T = weatherJson as unknown as WorldWeatherTable;
const ON: WorldWeatherTable = { ...T, battleUsesSharedWeather: true };
const OFF: WorldWeatherTable = { ...T, battleUsesSharedWeather: false };
const DAY = 86400000;
const raw = encountersJson as unknown as { encounters?: unknown };
const encounters = Object.values((raw.encounters ?? raw) as Record<string, WeatherRollEncounter & { id: string }>);
const regions = Object.values(T.zones).reduce<string[]>((all, z) => all.concat(z.provinces), []);

/** 大廳 _resolveEncounterWeather 用的同一支 */
function resolve(table: WorldWeatherTable, e: WeatherRollEncounter & { id: string }, regionId: string, year: number, season: number, nowMs: number): Weather {
    return resolveEncounterWeather(table, { encounter: e, regionId, year, season, nowMs, seasonTable: seasonJson as unknown as BattleWeatherSeasonTable });
}

export function createBattleSharedWeatherSuite(): TestSuite {
    const suite = new TestSuite('BattleSharedWeather（戰場改讀共用天氣，預設開）');

    suite.test('資料檔預設開；網址參數只給預覽版', () => {
        assert.isTrue(T.battleUsesSharedWeather === true);
        assert.isTrue(resolveBattleWeatherPreview(true, '?battleWeatherShared=1'));
        assert.isFalse(resolveBattleWeatherPreview(false, '?battleWeatherShared=1'), '公開版帶參數＝無效');
        assert.isFalse(resolveBattleWeatherPreview(true, ''));
        const g = globalThis as { location?: unknown };
        const before = g.location;
        g.location = { search: '?battleWeatherShared=1' };
        // 測試環境的 PREVIEW 是 false，等同公開版
        try { applyFirstYearEntry(); assert.isFalse(sharedBattleWeatherOn(OFF)); } finally { g.location = before; }
        setBattleWeatherPreview(true);
        try { assert.isTrue(sharedBattleWeatherOn(OFF)); } finally { setBattleWeatherPreview(false); }
        assert.isTrue(sharedBattleWeatherOn(T), '資料檔開著');
    });

    suite.test('開關關著：每一關、每個州、每季每天都和原本抽的完全一樣', () => {
        const table = seasonJson as unknown as BattleWeatherSeasonTable;
        let checked = 0;
        for (const e of encounters) for (let year = 1; year <= 5; year++) for (let season = 1; season <= 4; season++) {
            const old = rollBattleWeather({ season, encounter: e, table, rng: createSeededRng(seasonWeatherSeed(year, season, e.id)) }).weather;
            for (const regionId of regions) assert.equals(old, resolve(OFF, e, regionId, year, season, DAY * 40000));
            checked++;
        }
        assert.equals(encounters.length * 20, checked);
    });

    suite.test('開著：劇本照舊；其他等於大街那份天氣，雪轉霧', () => {
        let snow = 0;
        for (const e of encounters) for (const regionId of regions) for (let d = 0; d < 90; d += 3) {
            const nowMs = DAY * (40000 + d);
            const got = resolve(ON, e, regionId, 2, 4, nowMs);
            if (e.weather) { assert.equals(resolve(OFF, e, regionId, 2, 4, nowMs), got); continue; }
            const street = currentWorldWeather(ON, { regionId, year: 2, season: 4 }, nowMs).weather;
            if (street === Weather.Snow) snow++;
            assert.equals(street === Weather.Snow ? Weather.Fog : street, got);
            assert.isTrue(got !== Weather.Snow);
        }
        assert.isTrue(snow > 0, '樣本裡要真的遇到雪');
    });

    suite.test('大廳取天氣走同一支 resolveEncounterWeather', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(src.includes('return resolveEncounterWeather(worldWeatherJson'));
    });

    suite.test('極限關用 difficulty 欄位給地獄難度，沒有殘留的舊欄位', () => {
        const rows = encounters as unknown as { id: string; difficulty?: string; aiDifficulty?: string }[];
        assert.equals(3, rows.filter((e) => e.id.startsWith('extreme-') && e.difficulty === 'hell').length);
        assert.equals(0, rows.filter((e) => e.aiDifficulty !== undefined).length);
    });

    return suite;
}
