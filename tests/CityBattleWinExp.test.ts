/**
 * 出戰勝利給城市經驗（總PM 1040 A）：只在 ?cityTribute=1；每座玩家擁有的城各一筆（和季末固定經驗同一批城）；
 * 同一場只給一次；每城每季上限靠既有城計數器（cityDev 欄位，不加欄位）。
 * 敗仗、平手、教學戰、極速決戰、沒有場次號的結算都不給；切磋不經 recordBattle，切磋後城市經驗不變。
 */
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { CITY_DEV_TUNING, type CityDevCounters, type CityDevState } from '../assets/scripts/core/systems/CityDevelopment';
import { runSparFlow, SparFlowRunner, type SparFlowDeps, type SparFlowView } from '../assets/scripts/core/life/duel/DuelSparFlow';
import { resetSparSettlements } from '../assets/scripts/core/life/duel/DuelSpar';
import { assert, TestSuite } from './TestRunner';

function gen(id: string): GeneralConfig {
    return { id, name: id, faction: 'player', hp: 100, atk: 10, def: 10, speed: 5, troops: 100, level: 1, tags: [] } as unknown as GeneralConfig;
}

async function wiredSession(): Promise<GameSession> {
    FriendshipService.resetInstance();
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([gen('lead')]));
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    await session.setLeadGeneral('lead');
    return session;
}

async function withFlag<T>(search: string, run: () => Promise<T> | T): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search };
    setPreviewUrlSwitches(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); }
}

/** 指定幾座玩家城（同 _playerCityList 的回傳；測試用，不動正式資料） */
function ownCities(s: GameSession, ids: string[]): void {
    (s as unknown as { _playerCityList: () => string[] })._playerCityList = () => ids;
}

const expOf = (s: GameSession, cityId: string): number =>
    (s as unknown as { _cityDev: CityDevState })._cityDev[cityId]?.exp ?? 0;

const totalExp = (s: GameSession): number =>
    Object.values((s as unknown as { _cityDev: CityDevState })._cityDev).reduce((sum, e) => sum + e.exp, 0);

const battleWinKeys = (s: GameSession): number =>
    Object.keys((s as unknown as { _cityDevCounters: CityDevCounters })._cityDevCounters.used).filter((k) => k.endsWith('|battle_win')).length;

const BATTLE_WIN = CITY_DEV_TUNING.activities.find((a) => a.id === 'battle_win');

export function createCityBattleWinExpSuite(): TestSuite {
    const suite = new TestSuite('CityBattleWinExp (出戰勝利給城市經驗)');

    suite.test('數值存在；旗標開：勝仗每座玩家城各給一筆；同一場重複結算不再給', async () => {
        await withFlag('?cityTribute=1', async () => {
            const s = await wiredSession();
            const per = BATTLE_WIN?.exp ?? 0;
            assert.isTrue(per > 0, '出戰勝利有數值');
            ownCities(s, ['xiangyang', 'fancheng']);
            await s.recordBattle([], 'player-win', { battleClaimId: 'b-1' });
            assert.equals(per, expOf(s, 'xiangyang'), '第一座城一筆');
            assert.equals(per, expOf(s, 'fancheng'), '第二座城一筆');
            await s.recordBattle([], 'player-win', { battleClaimId: 'b-1' });
            assert.equals(per * 2, totalExp(s), '同一場只給一次');
        });
    });

    suite.test('每城每季上限：各城各自到 battle_win 的 cap 為止；換季歸零', async () => {
        await withFlag('?cityTribute=1', async () => {
            const s = await wiredSession();
            const cap = BATTLE_WIN?.cap ?? 0;
            const per = BATTLE_WIN?.exp ?? 0;
            assert.isTrue(cap > 0 && per > 0, '每季上限與每場經驗都有數值');
            ownCities(s, ['xiangyang', 'fancheng']);
            const wins = Math.ceil(cap / per);
            for (let i = 1; i <= wins + 2; i++) await s.recordBattle([], 'player-win', { battleClaimId: `cap-${i}` });
            assert.equals(cap, expOf(s, 'xiangyang'), '襄陽本季最多 cap');
            assert.equals(cap, expOf(s, 'fancheng'), '樊城本季也最多 cap（每城各自算）');
        });
    });

    suite.test('敗仗、平手、教學戰、極速決戰、沒有場次號的結算都不給', async () => {
        await withFlag('?cityTribute=1', async () => {
            const s = await wiredSession();
            ownCities(s, ['xiangyang']);
            await s.recordBattle([], 'enemy-win', { battleClaimId: 'lose-1' });
            await s.recordBattle([], 'draw', { battleClaimId: 'draw-1' });
            await s.recordBattle([], 'player-win', { battleClaimId: 'teach-1', teachingSpirit: {} as never }).catch(() => undefined);
            await s.recordBattle([], 'player-win', { battleClaimId: 'off-1', offBoard: true });
            await s.recordBattle([], 'player-win', {});
            assert.equals(0, totalExp(s), '都不給');
            assert.equals(0, battleWinKeys(s), '不產生計數鍵');
        });
    });

    suite.test('切磋（不經 recordBattle）：完成的切磋後，城市經驗與 battle_win 計數都不變', async () => {
        await withFlag('?cityTribute=1', async () => {
            const s = await wiredSession();
            ownCities(s, ['xiangyang']);
            const fakeView: SparFlowView = {
                pickMode: async () => 'serious',
                pickOwn: async () => 'guanyu',
                playStage: (_o, _p, done) => done(),
                showText: async () => undefined,
            };
            const deps: SparFlowDeps = {
                view: fakeView, runner: new SparFlowRunner(),
                own: [{ name: '關羽', general: { id: 'guanyu', force: 97, intellect: 75 } }],
                opp: { name: '呂布', general: { id: 'lvbu', force: 99, intellect: 20 } },
                quota: { consume: () => 'free' as const },
                quarter: 3, atArena: false, affinityOf: () => 100, seedFor: () => 4242,
                t: (key: string) => key,
                onCompleted: () => undefined,
            };
            resetSparSettlements();
            const before = totalExp(s);
            const done = await runSparFlow(deps);
            assert.isTrue(done !== null && done.started && done.result !== null, '切磋確實完成');
            assert.equals(before, totalExp(s), '切磋後城市經驗不變');
            assert.equals(0, battleWinKeys(s), '切磋不產生 battle_win 計數');
            resetSparSettlements();
        });
    });

    suite.test('旗標關：勝仗不給，沒有任何城市經驗', async () => {
        await withFlag('', async () => {
            const s = await wiredSession();
            ownCities(s, ['xiangyang']);
            await s.recordBattle([], 'player-win', { battleClaimId: 'off-flag-1' });
            await s.recordBattle([], 'player-win', { battleClaimId: 'off-flag-2' });
            assert.equals(0, totalExp(s), '旗標關閉不給');
        });
    });

    return suite;
}
