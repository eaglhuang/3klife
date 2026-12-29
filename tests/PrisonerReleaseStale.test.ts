/**
 * PrisonerReleaseStale.test.ts — 放走紀錄過期（待歸隊）不復活、不重複入隊 headless 測試
 *
 * 鎖住：①釋放後待歸隊的人又被俘或已入冊，到期不再入隊；②待歸隊期間已故，到期不復活；
 * ③正常情況到期照常歸隊一次，之後不再重複。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function general(id: string, extra: Record<string, unknown> = {}): GeneralConfig {
    return { id, name: id, rarityTier: 'rare', cha: 30, luk: 20, int: 20, pol: 20, loyalty: 40, ...extra } as unknown as GeneralConfig;
}

function newSession(): GameSession {
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([general('lead')]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setGeneralTemplates([general('gao-shun', { name: '高順' })]);
    session.setRandomSource(() => 0);
    return session;
}

/** 放走一名敵將（同 PrisonerReturnWiring 寫法） */
async function releaseOne(session: GameSession, uid: string): Promise<void> {
    await session.capturePrisoner(general(uid, { name: uid, rarityTier: 'rare' }));
    await session.resolvePrisoner(uid, 'release');
}

function removeFromRoster(session: GameSession, uid: string): void {
    const store = (session as unknown as { _roster: { getAll(): GeneralConfig[]; replaceAll(list: GeneralConfig[]): void } })._roster;
    store.replaceAll(store.getAll().filter((g) => g.id !== uid));
}

export function createPrisonerReleaseStaleSuite(): TestSuite {
    const suite = new TestSuite('PrisonerReleaseStale (放走紀錄過期不復活 / 不重複入隊)');

    suite.test('① 放走後又入冊、之後離隊：到期不再重複入隊', async () => {
        const session = newSession();
        await releaseOne(session, 'gao-shun');
        session.enrollGenerals([general('gao-shun', { name: '高順' })]);
        removeFromRoster(session, 'gao-shun');
        await session.advanceSeason();
        assert.isTrue(!session.roster.some((g) => g.id === 'gao-shun'), '已再入冊的人到期不應被放回');
    });

    suite.test('① 放走後又被俘：到期不會因舊放走紀錄入隊', async () => {
        const session = newSession();
        await releaseOne(session, 'gao-shun');
        await session.capturePrisoner(general('gao-shun', { name: '高順', rarityTier: 'rare' }));
        await session.advanceSeason();
        assert.isTrue(!session.roster.some((g) => g.id === 'gao-shun'), '再被俘者到期不應因舊紀錄入隊');
    });

    suite.test('② 待歸隊期間已故：到期不復活', async () => {
        const session = newSession();
        await releaseOne(session, 'gao-shun');
        (session as unknown as { _localDeadIds: Set<string> })._localDeadIds = new Set(['gao-shun']);
        await session.advanceSeason();
        assert.isTrue(!session.roster.some((g) => g.id === 'gao-shun'), '已故者到期不應復活');
    });

    suite.test('③ 正常情況到期歸隊一次，之後不重複', async () => {
        const session = newSession();
        await releaseOne(session, 'gao-shun');
        await session.advanceSeason();
        assert.equals(1, session.roster.filter((g) => g.id === 'gao-shun').length, '到期照常歸隊一次');
        assert.equals(0, session.prison.released.length);
        await session.advanceSeason();
        assert.equals(1, session.roster.filter((g) => g.id === 'gao-shun').length, '不重複入隊');
    });

    return suite;
}
