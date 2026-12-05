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
import { applyAcademyGraduation, displayProwessOf } from '../assets/scripts/core/systems/nurture/AcademyGraduation';

// 資質 base 與揭曉（unveil）一致；缺 base 的項目學府結業不寫實力層與頂層五維
const CHILD = {
    id: 'child-a', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: ['TRT_OLD'],
    dualLayerStats: {
        str: { base: 30, current: 30 }, lea: { base: 30, current: 30 }, int: { base: 30, current: 30 },
        pol: { base: 30, current: 30 }, cha: { base: 30, current: 30 },
    },
} as unknown as GeneralConfig;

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

    suite.test('查無武將回傳 null；未結業拋錯且名冊不變', async () => {
        const session = makeSession(new MemoryStorageAdapter());
        assert.equals(null, await session.graduateFromAcademy('nobody', snapshot()));
        let threw = false;
        try { await session.graduateFromAcademy('child-a', snapshot({ graduated: false })); } catch { threw = true; }
        assert.isTrue(threw);
        assert.equals(30, session.roster.find((x) => x.id === 'child-a')!.str);
    });

    suite.test('PROG-2-10675 學府結業的五維寫入實力層 prowess，資質 base 不動', () => {
        const base = {
            ...CHILD,
            dualLayerStats: { str: { base: 34, current: 34, prowess: undefined }, int: { base: 75, current: 75 } },
        } as unknown as GeneralConfig;
        const result = applyAcademyGraduation(base, snapshot());
        const layers = result.general.dualLayerStats as Record<string, { base?: number; current?: number; prowess?: number }>;
        // 新刻度（PROG-2-10779）：str 資質 34，保底 578、上限 680；增益 210 → 夾到上限 680
        assert.equals(680, layers.str.prowess!);
        // int 資質 75：保底 1275，增益 150 → 1425（上限 1500）
        assert.equals(1425, layers.int.prowess!);
        assert.equals(34, layers.str.base!);
        assert.equals(75, layers.int.current!);
    });

    suite.test('PROG-2-10675 displayProwessOf：實力層優先；舊存檔已評級沿用頂層；未畢業回 undefined', () => {
        const explicit = { ...CHILD, str: 470, dualLayerStats: { str: { base: 34, prowess: 578 } } } as unknown as GeneralConfig;
        assert.equals(578, displayProwessOf(explicit, 'str')!);
        const legacyGraduated = { ...CHILD, str: 470, graduationRating: 'A' } as unknown as GeneralConfig;
        assert.equals(470, displayProwessOf(legacyGraduated, 'str')!);
        const notGraduated = { ...CHILD, str: 34 } as unknown as GeneralConfig;
        assert.equals(true, displayProwessOf(notGraduated, 'str') === undefined);
    });

    return suite;
}
