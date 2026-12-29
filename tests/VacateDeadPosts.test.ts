/**
 * VacateDeadPosts.test.ts — 陣亡、退役、離隊的人卸下縣令等職務（vacateDeadPosts 公開預設開）；
 * 被擒者保留原行為；vacatePosts 開時被擒也清。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function makeRoster(): GeneralConfig[] {
    const base = {
        faction: 'shu', gender: '男', age: 30, hp: 1000, ep: 10, vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40,
    };
    return [
        { id: 'lead-1', name: 'lead-1', ...base },
        { id: 'dead-1', name: 'dead-1', ...base, status: 'dead' },
        { id: 'cap-1', name: 'cap-1', ...base, captivity: { captorFaction: 'enemy', captorGeneralId: 'lu-bu', seasonsLeft: 3, cause: 'troop' } },
    ] as unknown as GeneralConfig[];
}

function open(): GameSession {
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore(makeRoster()));
    session.setRandomSource(() => 0.5);
    return session;
}

/** 直接指定縣令，並呼叫換季時的卸職（私有方法，和 YearEndDefense 測試一樣用轉型） */
function magistrateAfterVacate(session: GameSession, uid: string): { uid: string | null; bonus: number; before: number } {
    (session as unknown as { _magistrateUid: string | null })._magistrateUid = uid;
    const before = session.magistrateGoldBonus;
    (session as unknown as { _vacateGonePosts: () => void })._vacateGonePosts();
    return { uid: session.magistrateUid, bonus: session.magistrateGoldBonus, before };
}

export function createVacateDeadPostsSuite(): TestSuite {
    const suite = new TestSuite('VacateDeadPosts');

    suite.test('公開預設：死人的縣令卸職、不再有黃金加成；被擒的縣令照舊', () => {
        const dead = magistrateAfterVacate(open(), 'dead-1');
        assert.isTrue(dead.before > 0, '先確認死人縣令確實有加成');
        assert.equals(null, dead.uid, '陣亡的縣令要卸職');
        assert.equals(0, dead.bonus, '死人不再有黃金加成');

        const captive = magistrateAfterVacate(open(), 'cap-1');
        assert.isTrue(captive.before > 0, '先確認被擒縣令有加成');
        assert.equals('cap-1', captive.uid, '被擒者保留縣令（原行為）');
        assert.isTrue(captive.bonus > 0, '被擒縣令的加成照舊');
    });

    suite.test('vacatePosts 開：被擒的縣令也卸職', () => {
        setV66Switch('vacatePosts', true);
        try {
            const captive = magistrateAfterVacate(open(), 'cap-1');
            assert.equals(null, captive.uid, '開了 vacatePosts 被擒也清');
            assert.equals(0, captive.bonus);
        } finally {
            setV66Switch('vacatePosts', null);
        }
    });

    return suite;
}
