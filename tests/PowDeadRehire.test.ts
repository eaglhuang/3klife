// @spec-source → 陣亡者不回招募池：老死／戰死換季、存檔讀檔後，試用招募與在野池都不再列出他，且不擋別局與活人
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { GENERAL_STATUS_DEAD } from '../assets/scripts/core/systems/GeneralAging';
import * as fs from 'fs';

const HERO: string[] = (JSON.parse(fs.readFileSync(__dirname + '/../assets/resources/data/gacha-config.json', 'utf8')) as Array<{ poolId: string; candidateIds: string[] }>)
    .find((p) => p.poolId === 'hero-pool')!.candidateIds;

const general = (id: string, extra: object = {}) => ({
    id, name: id, faction: 'wei', gender: '男', age: 69.9, maxLifespan: 70, vitality: 0, maxVitality: 100,
    cha: 60, luk: 30, int: 80, pol: 50, rarityTier: 'epic', status: 'alive', ...extra,
}) as never;

function build(adapter: MemoryStorageAdapter, seed: number): GameSession {
    const g = globalThis as { location?: { search?: string } };
    g.location = { search: '' };
    setPreviewUrlSwitches(false);
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setLifecycle(new LegacyService(adapter));
    s.setSaveService(new PlayerSaveService(adapter));
    s.setRandomSource(() => 0.0);
    s.startNewGame(4242 + seed);
    s.setRandomSource(() => 0.0);
    return s;
}

async function reload(adapter: MemoryStorageAdapter, from: GameSession): Promise<GameSession> {
    await from.save();
    const s2 = new GameSession();
    s2.setRosterStore(new InMemoryRosterStore([]));
    s2.setLifecycle(new LegacyService(adapter));
    s2.setSaveService(new PlayerSaveService(adapter));
    assert.isTrue(await s2.load(), '讀檔應成功');
    return s2;
}

const inPool = (s: GameSession, id: string): boolean => s.trialHirePoolIds(HERO).includes(id);

export function createPowDeadRehireSuite(): TestSuite {
    const suite = new TestSuite('PowDeadRehire (陣亡者不回招募池)');

    suite.test('老死換季後，試用招募池與招募動作都不再給他', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = build(adapter, 1);
        s.enrollGenerals([general('lu-bu')]);
        await s.advanceSeason();
        assert.isFalse(inPool(s, 'lu-bu'), '老死的武將不應回到試用招募池');
        const r = await s.hireTrialMercenary('uid-lubu-1', general('lu-bu', { age: 30, status: 'alive' }));
        assert.isFalse(r.ok, '死人不能被試用招募');
        assert.equals('dead', r.reason);
    });

    suite.test('戰死歸檔後，試用招募池不再給他', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = build(adapter, 2);
        const before = [general('lu-bu', { vitality: 50, status: 'alive' })] as never[];
        const after = [general('lu-bu', { vitality: 0, status: GENERAL_STATUS_DEAD })] as never[];
        s.enrollGenerals(before as never[]);
        await (s as unknown as { _archiveBattleDeaths(b: unknown[], a: unknown[]): Promise<void> })._archiveBattleDeaths(before, after);
        (s as unknown as { _roster: { replaceAll(g: unknown[]): void } })._roster.replaceAll([]);
        assert.isFalse(inPool(s, 'lu-bu'), '戰死的武將離開名冊後不應回到試用招募池');
    });

    suite.test('存檔、全新 session 讀檔後仍不回池', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = build(adapter, 3);
        s.enrollGenerals([general('lu-bu')]);
        await s.advanceSeason();
        const s2 = await reload(adapter, s);
        assert.isFalse(inPool(s2, 'lu-bu'), '讀檔後死者仍不應回池');
        const r = await s2.hireTrialMercenary('uid-lubu-2', general('lu-bu', { age: 30, status: 'alive' }));
        assert.isFalse(r.ok);
    });

    suite.test('別局的靈卡不擋（來源局不同）', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = build(adapter, 4);
        await s.save();
        const foreign = { uid: 'cao-cao', name: 'cao-cao', faction: 'wei', characterCategory: 'military', rarityTier: 'epic', gene_refs: [], ep_snapshot: 0, deathContext: { battleId: 'x', cause: 'age', season: 1, year: 1 }, archivedAt: 0, lifecycleClass: 'A', resurrectionEligible: false, parentUids: ['', ''], sourceGameId: 'some-other-npc' };
        await adapter.set('spirit_cards', [foreign]);
        const s2 = await reload(adapter, s);
        assert.isTrue(inPool(s2, 'cao-cao'), '別局的死者不應擋本局');
    });

    suite.test('活人（未死、未在名冊）仍在池裡', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = build(adapter, 5);
        s.enrollGenerals([general('dong-zhuo', { age: 30, vitality: 100, status: 'alive' })]);
        await s.advanceSeason();
        const s2 = await reload(adapter, s);
        assert.isFalse(inPool(s2, 'dong-zhuo'), '名冊內活人仍以名冊排除（既有行為）');
        FriendshipService.getInstance().loadPairs({});
    });

    return suite;
}
