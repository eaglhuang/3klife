/** 城池上繳開著、清職務關著：被擒要不要卸職還沒裁，官職要留著（換季、存讀、改任別格都不能刪） */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { SeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import seasonPayroll from '../assets/resources/data/season-payroll.provisional.json';

const gen = (id: string): GeneralConfig => ({
    id, name: id, faction: 'player', gender: '男', age: 30, hp: 900, str: 80, int: 60, lea: 70, pol: 50, cha: 50, luk: 40, ep: 70,
    maxLifespan: 90, vitality: 100, maxVitality: 100, fatherId: 'father', templateId: `${id}-1`,
} as unknown as GeneralConfig);

export function createCaptivePostKeptSuite(): TestSuite {
    const suite = new TestSuite('CaptivePostKept（清職務關著時被擒者官職保留）');

    suite.test('換季、存讀、改任別格後仍在；放回來就復職', async () => {
        setV66Switch('cityTribute', true);
        setWorldTableOnForTest(true);
        try {
            const store = new MemoryStorageAdapter();
            const open = (roster: GeneralConfig[]): any => {
                const s = new GameSession(5);
                s.setRosterStore(new InMemoryRosterStore(roster));
                s.setSaveService(new PlayerSaveService(store));
                return s;
            };
            const a = open([gen('cap'), gen('other')]);
            a.setAutoSave(false);
            await a.setRivals(createRivalWorld());
            a.startNewGame(3);
            const [first, second] = a._playerCityList();
            assert.isTrue(a.setOfficerAppointment(first, 'taishou', 'cap').ok);
            a._roster.replaceAll(a.roster.map((g: GeneralConfig) => (g.id === 'cap' ? { ...g, captivity: { nationId: 'wei', sinceSeason: 0 } } : g)));
            assert.equals(undefined, a.officerAppointments[first], '被擒期間不算在任');

            await a.advanceSeason();
            await a.settleSeasonPayroll(seasonPayroll as unknown as SeasonPayrollConfig);
            assert.equals('cap', a._officerAppointments[first]?.taishou, '換季後');
            assert.isTrue(a.setOfficerAppointment(second, 'taishou', 'other').ok);
            assert.equals('cap', a._officerAppointments[first]?.taishou, '改任別城後');
            a.autoAppointOfficersRealm();
            assert.isTrue(!!a._officerAppointments[second]?.taishou);

            await a.setRivals(a.rivals);
            const b = open([]);
            assert.isTrue(await b.load());
            assert.equals('cap', b._officerAppointments[first]?.taishou, '存讀後');
            b._roster.replaceAll(b.roster.map(({ captivity: _gone, ...g }: GeneralConfig) => g));
            assert.equals('cap', b.officerAppointments[first]?.taishou, '放回來就復職');
        } finally { setV66Switch('cityTribute', null); setWorldTableOnForTest(null); }
    });

    return suite;
}
