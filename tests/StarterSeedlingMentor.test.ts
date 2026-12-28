/** 開局幼苗：建立時的師承要和讀檔遷移後一致（全開關模擬發現：讀檔後才多出 mentorIds） */
import { buildStarterSeedling } from '../assets/scripts/core/services/StarterSeedlingService';
import { migrateLineageToShimen110 } from '../assets/scripts/core/storage/PlayerSaveMigrations';
import { TestSuite, assert } from './TestRunner';

export function createStarterSeedlingMentorSuite(): TestSuite {
    const suite = new TestSuite('StarterSeedlingMentor');
    suite.test('幼苗建立後過一次讀檔遷移，師承不變', () => {
        const starters = [{ id: 'sun-ce', name: '孫策', gender: '男' }] as any;
        const child = buildStarterSeedling(starters, { random: () => 0 } as any);
        const loaded = migrateLineageToShimen110({ roster: [JSON.parse(JSON.stringify(child))] }) as any;
        assert.equals(JSON.stringify(loaded.roster[0].mentorIds), JSON.stringify((child as any).mentorIds));
    });
    return suite;
}
