/** 結業傳承接線：父母因子與世代表帶進結算、子嗣世代表與承姓出身欄位存回名冊 */
import { TestSuite, assert } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';
import { tallyYearRing, tallyYearTrain } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { resolveHeirOrigin } from '../assets/scripts/core/systems/nurture/AcademyHeirOrigin';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';

const base = { str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [] };
const TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'normal' } as unknown as GameTimeState;

function snap(): AcademyStateSnapshot {
    let t = createAcademySnapshot({
        worldSeed: 'inherit-wire', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { str: 150, lea: 150, int: 150, pol: 150, cha: 150 }, controlMode: AcademyControlMode.MANUAL,
    });
    for (let i = 0; i < 6; i++) t = tallyYearTrain(t, 'str');
    t = tallyYearRing(t, 'str');
    return { ...t, graduated: true };
}

export function createAcademyGraduationInheritWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationInheritWire');

    suite.test('結業：父母因子進子嗣、承姓出身欄位保留且 resolveHeirOrigin 取得', async () => {
        const roster = [
            { id: 'k', name: '少主', ...base, fatherId: 'dad', motherId: 'mom', surnameFromId: 'dad', surnameOriginId: 'noble', primaryOriginId: 'farmer' },
            { id: 'dad', name: '父', ...base, academyGraduationFactors: ['str', 'lea', 'int', 'pol', 'cha'].map((key) => ({ color: 'blue', key, stars: 5 })), academyFactorGenerations: { 'blue:str': 2, 'blue:lea': 2, 'blue:int': 2, 'blue:pol': 2, 'blue:cha': 2 } },
            { id: 'mom', name: '母', ...base },
        ] as unknown as GeneralConfig[];
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore(roster));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        session.setRandomSource(() => 0.4);
        const s = snap();
        const r = await session.graduateFromAcademy('k', s);
        assert.isTrue(r !== null, '結業成功');
        const kid = session.roster.find((g) => g.id === 'k') as GeneralConfig & { academyFactorGenerations?: Record<string, number> };
        assert.equals('noble', resolveHeirOrigin(kid) as string, '承姓者出身優先');
        const inherited = (r!.snapshot?.factorGenerations ?? {});
        assert.equals(JSON.stringify(inherited), JSON.stringify(kid.academyFactorGenerations ?? {}), '世代表存回子嗣');
        assert.isTrue(Object.keys(inherited).length > 0, '父親的藍色力量因子已傳下並記世代');
        assert.isTrue(Object.values(inherited).every((g) => g === 3), '父親第 2 代 → 子嗣第 3 代');
    });

    suite.test('沒有父母：不帶傳承，結業照舊', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([{ id: 'k', name: '少主', ...base } as unknown as GeneralConfig]));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        session.setRandomSource(() => 0.4);
        const r = await session.graduateFromAcademy('k', snap());
        assert.isTrue(r !== null);
        assert.isTrue(!r!.snapshot?.factorGenerations);
    });
    return suite;
}
