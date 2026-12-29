/**
 * CityExpR46Money — 錢糧與名聲入口的極端值（R46 ②）。
 * 紅測試：NaN 輸入會穿透 Math.min／Math.max，寫入糧、兵、名聲。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const gen = (id: string): GeneralConfig => ({ id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100, str: 70, int: 70, lea: 70, pol: 70, cha: 70, luk: 40, generalRank: 3, battleRecord: { wins: 0, losses: 0, draws: 0, merit: 0, kills: 0 } } as unknown as GeneralConfig);

function makeSession(): GameSession {
    const adapter = new MemoryStorageAdapter();
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([gen('a')]));
    s.setSaveService(new PlayerSaveService(adapter));
    s.setLifecycle(new LegacyService(adapter));
    s.setAutoSave(false);
    s.startNewGame(11);
    return s;
}

export function createCityExpR46MoneySuite(): TestSuite {
    const suite = new TestSuite('CityExpR46Money (錢糧名聲極端值)');

    suite.test('②1 creditFame(NaN) 不得把名聲寫成 NaN', () => {
        const s = makeSession();
        s.creditFame(NaN);
        assert.isTrue(Number.isFinite(s.fame), `名聲變成 ${s.fame}`);
    });

    suite.test('②2 creditMilitaryFood(NaN) 不得把糧寫成 NaN', () => {
        const s = makeSession();
        s.creditMilitaryFood(NaN);
        assert.isTrue(Number.isFinite(s.military.food), `糧變成 ${s.military.food}`);
    });

    suite.test('②3 creditCityTroops(NaN) 不得把兵源寫成 NaN', () => {
        const s = makeSession();
        s.creditCityTroops(NaN);
        assert.isTrue(Number.isFinite(s.military.cityTroops), `兵源變成 ${s.military.cityTroops}`);
    });

    suite.test('②4 adjustFood(Infinity) 不得把糧寫成無限大（應夾在上限內）', () => {
        const s = makeSession();
        s.adjustFood(Infinity);
        assert.isTrue(Number.isFinite(s.military.food), `糧變成 ${s.military.food}`);
    });

    return suite;
}
