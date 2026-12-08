/**
 * AcademyGraduationSave — 學府結業寫回名冊並存檔（PROG-2-1909）
 *
 * Unity 對照：EditMode Test 驗證存檔往返。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { applyAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { academySeasonEndFor, readGraduateLedger } from '../assets/scripts/core/systems/nurture/AcademyGraduateLedger';

const CHILD = { id: 'child-a', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: ['TRT_OLD'] } as unknown as GeneralConfig;

function snapshot(overrides: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    return {
        graduated: true, childId: 'child-a',
        stats: { str: 210, lea: 180, int: 150, pol: 120, cha: 140 },
        learnedTactics: ['TAC_LIAODI_JIXIAN'], learnedTraits: ['TRT_GANGYI_GUOGAN', 'TRT_OLD', 'TRT_GANGYI_GUOGAN'],
        ...overrides,
    } as unknown as AcademyStateSnapshot;
}

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setRandomSource(() => 0.4);
    return session;
}

export function createAcademyGraduationSaveSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationSave (結業特質落存檔 PROG-2-1909)');

    suite.test('結業特質寫進 learnedTraits，重複與既有的不再加', () => {
        const result = applyAcademyGraduation(CHILD, snapshot());
        assert.equals('TRT_GANGYI_GUOGAN', result.traits.join(','));
        assert.equals('TRT_OLD,TRT_GANGYI_GUOGAN', result.general.learnedTraits!.join(','));
        assert.equals('TRT_OLD', CHILD.learnedTraits!.join(','));
    });

    suite.test('GameSession 結業後自動存檔，讀檔仍保有五維、戰法、特質', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        const result = await first.graduateFromAcademy('child-a', snapshot());
        assert.isTrue(result !== null);
        const second = makeSession(new MemoryStorageAdapter());
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        const g = second.roster.find((x) => x.id === 'child-a')!;
        assert.equals(210, g.str);
        assert.isTrue((g.learnedTactics ?? []).indexOf('TAC_LIAODI_JIXIAN') >= 0);
        assert.equals('TRT_OLD,TRT_GANGYI_GUOGAN', (g.learnedTraits ?? []).join(','));
    });

    suite.test('期末加點：買到的戰法發給武將，點數與本季計數隨存檔保存，不重複扣', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = makeSession(adapter);
        const result = await session.graduateFromAcademy('child-a', snapshot({
            academyPoints: { balance: 100, earned: 100, spent: 0 },
            academyHintCandidates: ['tactic-fire-scheme'],
        }));
        const seasonEnd = result!.seasonEnd!;
        assert.equals(100, seasonEnd.state().ledger.balance, '結業後點數留在武將身上');
        const commit = { tacticId: 'tactic-fire-scheme', price: 30, ledger: { balance: 70, earned: 100, spent: 30 }, purchasesThisSeason: 1, spentThisSeason: 30 };
        assert.equals(true, await seasonEnd.commit(commit));
        assert.equals(false, await seasonEnd.commit(commit), '同一戰法重送不再扣');

        const reloaded = makeSession(new MemoryStorageAdapter());
        reloaded.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await reloaded.load());
        const g = reloaded.roster.find((x) => x.id === 'child-a')!;
        assert.isTrue((g.learnedTactics ?? []).indexOf('tactic-fire-scheme') >= 0, '戰法已發放並存檔');
        assert.equals(70, g.academyLedger!.points.balance);
        assert.equals(1, g.academyLedger!.purchasesThisSeason);
        assert.equals(30, g.academyLedger!.spentThisSeason);
    });

    suite.test('舊快照沒有學識點：不新增帳本欄位，加點讀為 0 點、空池', async () => {
        const session = makeSession(new MemoryStorageAdapter());
        const result = await session.graduateFromAcademy('child-a', snapshot());
        assert.equals(undefined, session.roster.find((x) => x.id === 'child-a')!.academyLedger);
        assert.equals(0, result!.seasonEnd!.state().ledger.balance);
        assert.equals(0, result!.seasonEnd!.state().poolIds.length);
    });

    suite.test('帳本：跨季本季計數歸零、點數保留；授予失敗不扣點', async () => {
        const stored = { points: { balance: 50, earned: 60, spent: 10 }, season: 3, purchasesThisSeason: 2, spentThisSeason: 10, hintCounts: {}, poolIds: ['t'] };
        const next = readGraduateLedger(stored, 4);
        assert.equals(50, next.points.balance);
        assert.equals(0, next.purchasesThisSeason);
        assert.equals(0, next.spentThisSeason);
        assert.equals(2, readGraduateLedger(stored, 3).purchasesThisSeason);

        let general = { ...CHILD, academyLedger: stored } as unknown as GeneralConfig;
        const deps = academySeasonEndFor({
            find: () => general,
            replace: (g) => { general = g; },
            grant: async () => { throw new Error('grant failed'); },
            season: () => 3,
            persist: async () => {},
        }, 'child-a');
        let threw = false;
        try { await deps.commit({ tacticId: 't', price: 20, ledger: { balance: 30, earned: 60, spent: 30 }, purchasesThisSeason: 3, spentThisSeason: 30 }); } catch { threw = true; }
        assert.isTrue(threw);
        assert.equals(50, general.academyLedger!.points.balance, '授予失敗不扣點');
    });

    suite.test('查無武將回傳 null；未結業拋錯且名冊不變', async () => {
        const session = makeSession(new MemoryStorageAdapter());
        assert.equals(null, await session.graduateFromAcademy('nobody', snapshot()));
        let threw = false;
        try { await session.graduateFromAcademy('child-a', snapshot({ graduated: false })); } catch { threw = true; }
        assert.isTrue(threw);
        assert.equals(30, session.roster.find((x) => x.id === 'child-a')!.str);
    });

    return suite;
}
