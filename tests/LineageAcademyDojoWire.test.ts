/**
 * LineageAcademyDojoWire — 學府結業因子接進道場傳承池（graddojo，PROG-2-11714）
 *
 * 鎖住：
 * - 結業後的武將（學府結業因子寫在 academyGraduationFactors）當父母時，3 星以上藍／紅因子會進道場傳承池；
 * - 父母沒有結業因子（舊存檔）時，傳承輸出與原本完全相同。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { inheritFactors, AncestorFactorSource } from '../assets/scripts/core/systems/FactorInheritance';
import { buildLineageAcademyPoolInput } from '../assets/scripts/core/systems/LineageAcademyBridge';

function sequence(values: number[]): () => number {
    const queue = [...values];
    return () => (queue.length > 0 ? queue.shift()! : 0.99);
}

function seedOf(i: number): string {
    return i.toString(16).padStart(64, '0');
}

const CHILD = { id: 'child-w', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTactics: ['tac_known'] } as unknown as GeneralConfig;

function graduatedSnapshot(extra: Partial<AcademyStateSnapshot>): AcademyStateSnapshot {
    return {
        graduated: true, childId: 'child-w',
        stats: { str: 300, lea: 300, int: 300, pol: 300, cha: 300 },
        learnedTactics: [], learnedTraits: [], gimmickStatePayload: {}, chronicles: [],
        ...extra,
    } as unknown as AcademyStateSnapshot;
}

function makeSession(): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0.4);
    return session;
}

function isPoolCandidate(f: { color: string; stars: number }): boolean {
    return (f.color === 'blue' || f.color === 'red') && f.stars >= 3;
}

export function createLineageAcademyDojoWireSuite(): TestSuite {
    const suite = new TestSuite('LineageAcademyDojoWire (學府結業因子進道場傳承池 PROG-2-11714)');

    suite.test('父母沒有結業因子：傳承輸入為空，結果與不傳時完全相同', () => {
        const source: AncestorFactorSource = {
            uid: 'anc-1', generation: 2, factorIds: ['f_blue'],
            genes: [{ id: 'f_blue', type: 'blue', displayName: '藍', isLocked: false } as never],
        };
        const input = buildLineageAcademyPoolInput([{ id: 'dad' }, { id: 'mom', academyGraduationFactors: null }, null]);
        assert.isTrue(!input.active);
        const base = inheritFactors([source], { random: sequence([0.52, 0.0]) });
        const wired = inheritFactors([source], { random: sequence([0.52, 0.0]), academyInput: input });
        assert.equals(JSON.stringify(base), JSON.stringify(wired));
    });

    suite.test('兩位父母的結業因子合併：只留 3 星以上藍／紅，同色同鍵取最高星，依星數排序', () => {
        const input = buildLineageAcademyPoolInput([
            { id: 'dad', academyGraduationFactors: [{ color: 'blue', key: 'f_a', stars: 4 }, { color: 'green', key: 'f_g', stars: 5 }] },
            { id: 'mom', academyGraduationFactors: [{ color: 'blue', key: 'f_a', stars: 5 }, { color: 'red', key: 'f_r', stars: 3 }, { color: 'red', key: 'f_low', stars: 2 }] },
        ]);
        assert.isTrue(input.active);
        assert.equals(JSON.stringify(['f_a', 'f_r']), JSON.stringify(input.poolFactors.map((f) => f.key)));
        assert.equals(5, input.poolFactors[0].stars);
        assert.equals('mom', input.poolFactors[0].sourceId);
        assert.equals(0, input.teacherRateBonus);
    });

    suite.test('結業後的武將當父母：結業因子真的進傳承池（端到端，走 GameSession.graduateFromAcademy）', async () => {
        let found: { id: string; stars: number } | null = null;
        for (let i = 1; i <= 200 && !found; i++) {
            const session = makeSession();
            const result = await session.graduateFromAcademy('child-w', graduatedSnapshot({ inheritSeedHex: seedOf(i) }));
            assert.isTrue(result !== null);
            const factor = (result!.general.academyGraduationFactors ?? []).find(isPoolCandidate);
            if (factor) {
                const input = buildLineageAcademyPoolInput([result!.general]);
                const hit = input.poolFactors.find((f) => f.key === factor.key);
                assert.isTrue(hit !== undefined, '結業 3 星以上藍／紅因子應進傳承池');
                assert.equals('child-w', hit!.sourceId);
                found = { id: factor.key, stars: factor.stars };
            }
        }
        assert.isTrue(found !== null, '200 局內應至少結出一個 3 星以上藍／紅因子');
        const dojo = inheritFactors([], { random: sequence([]), academyInput: buildLineageAcademyPoolInput([{ id: 'child-w', academyGraduationFactors: [{ color: 'blue', key: found!.id, stars: found!.stars }] }]) });
        assert.isTrue(dojo.some((f) => f.id === found!.id), '道場傳承結果應看得到結業因子');
    });

    return suite;
}
