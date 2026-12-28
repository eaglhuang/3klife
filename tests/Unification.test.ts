import { GameSession, GAME_SESSION_EVENTS } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { isUnified, unificationLines, unificationSummary } from '../assets/scripts/core/systems/Unification';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { backfillWorldCities } from '../assets/scripts/core/world/WorldLordSeason';
import type { WorldCity, WorldWar } from '../assets/scripts/shared/lords/WorldTruth';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { assert, TestSuite } from './TestRunner';

const tr = (_k: string, zh: string, ...a: string[]) => a.reduce((s, v, i) => s.replace(`{${i}}`, v), zh);
const owned = (owners: string[]): Record<string, WorldCity> => Object.fromEntries(owners.map((ownerId, i) => [`c${i}`, { ownerId, garrison: 0 }]));
const war = (id: string, over: Partial<WorldWar>): WorldWar => ({ warId: id, attackerId: 'wei', defenderId: 'player', cityId: 'c0', startSeason: 9, endSeason: 10, attackerTroops: 0, officerIds: [], allies: [], rounds: [{ season: 10, attackerLoss: 100, defenderLoss: 50 }], outcome: 'repelled', ...over });

export function createUnificationSuite(): TestSuite {
    const suite = new TestSuite('Unification');

    suite.test('歸一：諸侯一座城都沒有（無主城不算）', () => {
        assert.isTrue(isUnified(owned(['player', 'player', ''])));
        assert.isTrue(!isUnified(owned(['player', 'wei'])));
        assert.isTrue(!isUnified(owned([''])) && !isUnified(undefined));
    });

    suite.test('結局只列現有紀錄，沒有的整段不列', () => {
        const empty = unificationLines(unificationSummary({ seasonsElapsed: 40, roster: [{ name: '甲' }], wars: [], journal: [] }), tr);
        assert.equals('歷經 11 年，天下歸一。', empty.join('|'));
        const full = unificationSummary({
            seasonsElapsed: 40,
            roster: [{ name: '甲', battleRecord: { merit: 5, wins: 1, kills: 2 } }, { name: '乙', battleRecord: { merit: 9, wins: 3, kills: 8 } }, { name: '丙' }],
            wars: [war('a', {}), war('b', { attackerId: 'wei', defenderId: 'shu' }), war('c', { rounds: [] })],
            journal: [{ category: 'BATTLE', timestamp: '2', summary: '出征得勝' }, { category: 'SYSTEM', timestamp: '3', summary: '雜事' }],
        });
        assert.equals('乙,甲', full.heroes.map((h) => h.name).join());
        assert.equals(1, full.wars.length);
        const text = unificationLines(full, tr).join('|');
        assert.isTrue(text.includes('【功臣】') && text.includes('擋下') && text.includes('出征得勝') && !text.includes('雜事'), text);
    });

    suite.test('打下最後一城：通知一次，看過就不再跳；重開遊戲補看得到', async () => {
        setWorldTableOnForTest(true);
        try {
            const session = new GameSession();
            session.setAutoSave(false);
            await session.setRivals(createRivalWorld());
            const inner = session as unknown as { _worldSave: { worldCities: Record<string, WorldCity> }; _emit(name: string, p: unknown): void };
            const ids = Object.keys(backfillWorldCities('sili', createRivalWorld().nations));
            const all = Object.fromEntries(ids.map((id) => [id, { ownerId: 'player', garrison: 0 }]));
            inner._worldSave = { ...inner._worldSave, worldCities: { ...all, [ids[0]]: { ownerId: 'wei', garrison: 0 } } };
            assert.isTrue(session.pendingUnification() === null);
            inner._worldSave = { ...inner._worldSave, worldCities: all };
            assert.isTrue(session.pendingUnification() !== null);
            assert.isTrue(session.pendingUnification() !== null, '沒看到就一直等著');
            session.markUnificationSeen();
            assert.isTrue(session.pendingUnification() === null);
            assert.isTrue(GAME_SESSION_EVENTS.Unified.length > 0);
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('看過結局存進存檔：讀回不再跳；重新開始後可以再跳', async () => {
        setWorldTableOnForTest(true);
        try {
            const store = new MemoryStorageAdapter();
            const open = async (load: boolean) => {
                const session = new GameSession();
                session.setSaveService(new PlayerSaveService(store));
                if (load) assert.isTrue(await session.load());
                else { session.startNewGame(); await session.setRivals(createRivalWorld()); }
                return session;
            };
            const unify = (session: GameSession) => {
                const inner = session as unknown as { _worldSave: { worldCities: Record<string, WorldCity> } };
                const ids = Object.keys(backfillWorldCities('sili', createRivalWorld().nations));
                inner._worldSave = { ...inner._worldSave, worldCities: Object.fromEntries(ids.map((id) => [id, { ownerId: 'player', garrison: 0 }])) };
            };
            const first = await open(false);
            unify(first);
            assert.isTrue(first.pendingUnification() !== null);
            await first.markUnificationSeen();
            assert.equals(true, (await new PlayerSaveService(store).load())?.unificationSeen);
            const again = await open(true);
            assert.isTrue(again.pendingUnification() === null, '讀回不再跳');
            assert.isTrue((await new PlayerSaveService(store).restartWithBackup()).ok);
            const fresh = await open(false);
            unify(fresh);
            assert.equals(undefined, fresh.createSnapshot().unificationSeen);
            assert.isTrue(fresh.pendingUnification() !== null, '重開後可再跳');
        } finally { setWorldTableOnForTest(null); }
    });

    return suite;
}
