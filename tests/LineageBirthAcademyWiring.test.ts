/**
 * LineageBirthAcademyWiring — GameSession 接線（PROG-2-11421）
 *
 * 鎖住：
 * - 季推進出生的親生子（經 recordNewbornFamilyArts）寫入家學奧義紀錄，存檔 JSON 往返後仍在；
 * - GameSession.graduateFromAcademy 把 snapshot.academyHintCandidates 當綠色因子候選傳入，
 *   S 評級結業時可產出綠因子，且綠因子只會是候選中未學會的戰法。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { recordNewbornFamilyArts, type BirthArtCandidate } from '../assets/scripts/core/systems/LineageBirthArtWiring';
import { queryFamilyArt } from '../assets/scripts/core/systems/LineageFamilyArtRecord';

function seedOf(i: number): string {
    return i.toString(16).padStart(64, '0');
}

const PARENT_ROSTER: BirthArtCandidate[] = [
    { id: 'dad_w', str: 90, int: 40, lea: 30, pol: 20, cha: 50, luk: 10 },
    { id: 'mom_w', str: 20, int: 95, lea: 60, pol: 70, cha: 40, luk: 30 },
];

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

export function createLineageBirthAcademyWiringSuite(): TestSuite {
    const suite = new TestSuite('LineageBirthAcademyWiring (GameSession 接線 PROG-2-11421)');

    suite.test('出生後家學紀錄存在，存檔 JSON 往返後讀得回來', () => {
        const slice = recordNewbornFamilyArts(undefined, [...PARENT_ROSTER, { id: 'kid_w', age: 0, fatherId: 'dad_w', motherId: 'mom_w' }], ['mom_w'], 210);
        assert.isTrue(queryFamilyArt(slice, 'kid_w') !== undefined);
        const back = JSON.parse(JSON.stringify(slice));
        assert.isTrue(queryFamilyArt(back, 'kid_w') !== undefined);
    });

    suite.test('結業時綠因子候選來自 academyHintCandidates：只出現候選中、未學會的戰法，且 S 評級會產出綠因子', async () => {
        const greenKeys = new Set<string>();
        for (let i = 1; i <= 200; i++) {
            const session = makeSession();
            const result = await session.graduateFromAcademy('child-w', graduatedSnapshot({
                inheritSeedHex: seedOf(i),
                academyHintCandidates: ['tac_known', 'tac_x', 'tac_y'],
            }));
            assert.isTrue(result !== null);
            for (const f of result!.graduationFactors ?? []) {
                if (f.color === 'green') greenKeys.add(f.key);
            }
        }
        assert.isTrue(greenKeys.size > 0, '綠因子應至少出現一次');
        assert.isTrue(!greenKeys.has('tac_known'), '已學會的戰法不得作綠因子');
        for (const key of greenKeys) assert.isTrue(key === 'tac_x' || key === 'tac_y', `綠因子不在候選中：${key}`);
    });

    suite.test('沒有 academyHintCandidates 時不產綠因子', async () => {
        for (let i = 1; i <= 50; i++) {
            const session = makeSession();
            const result = await session.graduateFromAcademy('child-w', graduatedSnapshot({ inheritSeedHex: seedOf(i) }));
            for (const f of result!.graduationFactors ?? []) assert.isTrue(f.color !== 'green', '無候選不應產綠');
        }
    });

    return suite;
}
