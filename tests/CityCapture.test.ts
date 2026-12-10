// @spec-source → 治理模式他國AI系統.md (doc_spec_0020) 末節「諸侯宣戰打玩家與失城（12/09 使用者裁決）」、實作卡 PROG-2-11529
/**
 * CityCapture.test.ts — 諸侯宣戰打玩家的失城與奪回純邏輯。
 * 涵蓋：首年只騷擾、挑最邊境＋守備最弱（不挑主城）、駐將撤回最近城且不死、失城紀錄、奪回等待與判定、奪回成功套用。
 * 數值以 city-capture-tuning.json 為準。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    CityCaptureCity,
    CityCaptureTuning,
    applyRecaptureWin,
    canAttemptRecapture,
    createDefaultCityCaptureSave,
    resolvePlayerDefeat,
    rollRecapture,
    selectCityToLose,
    yearOfSeason,
} from '../assets/scripts/core/systems/world/CityCapture';

const TUNING_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'world-stage', 'city-capture-tuning.json');
const T = JSON.parse(fs.readFileSync(TUNING_PATH, 'utf8')) as CityCaptureTuning;

function city(over: Partial<CityCaptureCity> & { cityId: string }): CityCaptureCity {
    return {
        ownerId: T.playerId,
        isCapital: false,
        frontierDistance: 3,
        defense: 1000,
        x: 0,
        y: 0,
        garrisonGeneralIds: [],
        ...over,
    };
}

/** 預設地圖：主城 capital 在原點，邊境城 edge_a（距離 0、守備 500）、edge_b（距離 0、守備 800）、內地 inland（距離 3）。 */
function sampleMap(): CityCaptureCity[] {
    return [
        city({ cityId: 'capital', isCapital: true, frontierDistance: 0, defense: 100, x: 0, y: 0, garrisonGeneralIds: ['g_main'] }),
        city({ cityId: 'edge_a', frontierDistance: 0, defense: 500, x: 10, y: 0, garrisonGeneralIds: ['g_a1', 'g_a2'] }),
        city({ cityId: 'edge_b', frontierDistance: 0, defense: 800, x: 12, y: 0, garrisonGeneralIds: ['g_b1'] }),
        city({ cityId: 'inland', frontierDistance: 3, defense: 200, x: 4, y: 0, garrisonGeneralIds: ['g_i1'] }),
        city({ cityId: 'rival_city', ownerId: 'nation_wei', frontierDistance: 0, defense: 300, x: 30, y: 0 }),
    ];
}

function generalIds(cities: CityCaptureCity[]): string[] {
    return cities.flatMap((c) => c.garrisonGeneralIds).slice().sort();
}

export function createCityCaptureSuite(): TestSuite {
    const suite = new TestSuite('CityCapture (諸侯宣戰打玩家失城與奪回純邏輯)');

    suite.test('首年（season 1～4）戰敗只騷擾，城池與存檔都不動', () => {
        const map = sampleMap();
        const save = createDefaultCityCaptureSave();
        const r = resolvePlayerDefeat({ cities: map, save, holderNationId: 'nation_wei', season: 2, tuning: T });
        assert.equals('harass', r.outcome.kind, '首年只騷擾');
        assert.equals('player', map.find((c) => c.cityId === 'edge_a')!.ownerId, '城池未易主');
        assert.equals(0, r.save.lost.length, '無失城紀錄');
    });

    suite.test('第二年起才會失城（season 5 為第二年第一季）', () => {
        assert.equals(2, yearOfSeason(5, T), 'season 5 屬第二年');
        const r = resolvePlayerDefeat({ cities: sampleMap(), save: createDefaultCityCaptureSave(), holderNationId: 'nation_wei', season: 5, tuning: T });
        assert.equals('lost', r.outcome.kind, '第二年可失城');
    });

    suite.test('挑城：邊境（frontierDistance 小）優先，同距離取守備最弱', () => {
        const picked = selectCityToLose(sampleMap(), T);
        assert.equals('edge_a', picked!.cityId, 'edge_a 守備 500 低於 edge_b 800');
    });

    suite.test('挑城：主城永不被選，即使它守備最弱且在邊境', () => {
        const map = [city({ cityId: 'capital', isCapital: true, frontierDistance: 0, defense: 1 }), city({ cityId: 'x', frontierDistance: 5, defense: 9999 })];
        assert.equals('x', selectCityToLose(map, T)!.cityId, '不選主城');
    });

    suite.test('只剩主城時回傳 no_target，不失城', () => {
        const map = [city({ cityId: 'capital', isCapital: true })];
        const r = resolvePlayerDefeat({ cities: map, save: createDefaultCityCaptureSave(), holderNationId: 'nation_wei', season: 9, tuning: T });
        assert.equals('no_target', r.outcome.kind, '無可失城');
        assert.equals('player', r.cities[0].ownerId, '主城仍屬玩家');
    });

    suite.test('失城：城易主給諸侯，寫入失城紀錄', () => {
        const r = resolvePlayerDefeat({ cities: sampleMap(), save: createDefaultCityCaptureSave(), holderNationId: 'nation_wei', season: 9, tuning: T });
        assert.equals('lost', r.outcome.kind);
        if (r.outcome.kind !== 'lost') return;
        assert.equals('edge_a', r.outcome.cityId, '失去 edge_a');
        assert.equals('nation_wei', r.cities.find((c) => c.cityId === 'edge_a')!.ownerId, '易主');
        assert.equals(1, r.save.lost.length, '一筆紀錄');
        assert.equals('nation_wei', r.save.lost[0].holderNationId, '紀錄持有者');
        assert.equals(9, r.save.lost[0].lostSeason, '紀錄季序');
    });

    suite.test('駐將不死：失城後武將 id 總數與原本相同，且都還在玩家城內', () => {
        const map = sampleMap();
        const before = generalIds(map);
        const r = resolvePlayerDefeat({ cities: map, save: createDefaultCityCaptureSave(), holderNationId: 'nation_wei', season: 9, tuning: T });
        assert.equals(before.join(','), generalIds(r.cities).join(','), '武將一個不少');
        const playerGenerals = r.cities.filter((c) => c.ownerId === T.playerId).flatMap((c) => c.garrisonGeneralIds);
        assert.equals(before.length, playerGenerals.length, '全數仍在玩家城');
    });

    suite.test('撤回最近的玩家城：失城 edge_a 的駐將撤到最近的剩餘玩家城（edge_b 距 2 勝過主城距 10）', () => {
        const r = resolvePlayerDefeat({ cities: sampleMap(), save: createDefaultCityCaptureSave(), holderNationId: 'nation_wei', season: 9, tuning: T });
        if (r.outcome.kind !== 'lost') throw new Error('expected lost');
        assert.lengthEquals(2, r.outcome.relocations, '兩位駐將都撤回');
        for (const m of r.outcome.relocations) assert.equals('edge_b', m.toCityId, `${m.generalId} 撤到 edge_b`);
        assert.equals('g_a1,g_a2,g_b1', r.cities.find((c) => c.cityId === 'edge_b')!.garrisonGeneralIds.slice().sort().join(','), 'edge_b 駐軍含撤回者');
    });

    suite.test('失城原本無駐將時不產生撤回', () => {
        const map = sampleMap();
        map.find((c) => c.cityId === 'edge_a')!.garrisonGeneralIds = [];
        const r = resolvePlayerDefeat({ cities: map, save: createDefaultCityCaptureSave(), holderNationId: 'nation_wei', season: 9, tuning: T });
        if (r.outcome.kind !== 'lost') throw new Error('expected lost');
        assert.lengthEquals(0, r.outcome.relocations, '無撤回');
    });

    suite.test('不修改傳入的城池與存檔（純函式）', () => {
        const map = sampleMap();
        const save = createDefaultCityCaptureSave();
        resolvePlayerDefeat({ cities: map, save, holderNationId: 'nation_wei', season: 9, tuning: T });
        assert.equals('player', map.find((c) => c.cityId === 'edge_a')!.ownerId, '原陣列不變');
        assert.equals(0, save.lost.length, '原存檔不變');
    });

    suite.test('奪回等待：失城後未滿 minSeasonsAfterLoss 季不可判定', () => {
        const rec = { cityId: 'edge_a', lostSeason: 9, holderNationId: 'nation_wei' };
        assert.isFalse(canAttemptRecapture(rec, 10, T), '僅過 1 季');
        assert.isTrue(canAttemptRecapture(rec, 11, T), '過 2 季可判定');
    });

    suite.test('奪回判定：機率夾在 pMin～pMax，亂數低於機率即成功', () => {
        const strong = rollRecapture({ ourStrength: 10000, holderStrength: 1, seasonsHeld: 50, tuning: T, rng: () => 0.5 });
        assert.equals(T.recapture.pMax, strong.chance, '上限夾住');
        const weak = rollRecapture({ ourStrength: 1, holderStrength: 10000, seasonsHeld: 0, tuning: T, rng: () => 0.5 });
        assert.equals(T.recapture.pMin, weak.chance, '下限夾住');
        assert.isFalse(weak.won, '亂數 0.5 > pMin 0.05 失敗');
        const lucky = rollRecapture({ ourStrength: 1000, holderStrength: 1000, seasonsHeld: 0, tuning: T, rng: () => 0.0 });
        assert.isTrue(lucky.won, '亂數 0 必成功');
    });

    suite.test('奪回成功：城回到玩家、駐軍清空、移除紀錄；失敗或無紀錄則原樣', () => {
        const map = sampleMap();
        const lost = resolvePlayerDefeat({ cities: map, save: createDefaultCityCaptureSave(), holderNationId: 'nation_wei', season: 9, tuning: T });
        const won = applyRecaptureWin({ cities: lost.cities, save: lost.save, cityId: 'edge_a' }, T);
        assert.isTrue(won.recaptured, '奪回成功');
        assert.equals('player', won.cities.find((c) => c.cityId === 'edge_a')!.ownerId, '城回到玩家');
        assert.equals(0, won.save.lost.length, '紀錄移除');
        const none = applyRecaptureWin({ cities: map, save: createDefaultCityCaptureSave(), cityId: 'edge_a' }, T);
        assert.isFalse(none.recaptured, '無紀錄不可奪回');
    });

    suite.test('調校檔載入後可直接用於失城流程（欄位齊全）', () => {
        assert.equals('player', T.playerId, 'playerId');
        assert.equals(4, T.seasonsPerYear, '每年 4 季');
        assert.equals(1, T.protectedYears, '首年受保護');
        assert.isTrue(T.textKeys.lost.indexOf('CITYCAP.') === 0, '文案鍵為 CITYCAP 前綴');
    });

    return suite;
}
