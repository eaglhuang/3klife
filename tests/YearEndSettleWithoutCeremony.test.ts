// @spec-source → 年終典禮沒播完就關遊戲：年榜歸零、榮譽牆、人生檔案、首年目標要在歲末結算當下做完
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { AnnualRankingManager } from '../assets/scripts/core/systems/annual_ranking/AnnualRankingManager';
import { AnnualRankingHook } from '../assets/scripts/core/systems/annual_ranking/AnnualRankingHook';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { readJson } from './FirstYearSpringStreet.test';

let opened = 0;

export function createYearEndSettleWithoutCeremonySuite(): TestSuite {
    const suite = new TestSuite('YearEndSettleWithoutCeremony 典禮沒看也要結清');

    async function withWorld(run: (w: any) => Promise<void>): Promise<void> {
        const panels = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
        services().initialize();
        const registry = services() as any;
        const shared = registry.session;
        const sharedApi = registry.localApi;
        const adapter = new MemoryStorageAdapter();
        const oldConfig = AnnualRankingManager.getInstance().getConfig();
        AnnualRankingManager.getInstance().setConfig(require('../assets/resources/data/annual-ranking-config.json'));
        const open = (): any => {
            const s = new GameSession(5) as any;
            s.setRosterStore(new InMemoryRosterStore());
            s.setSaveService(new PlayerSaveService(adapter));
            s.setGeneralTemplates(readJson('generals'));
            s.configureFamily(readJson('family-config'));
            // 每次開檔換一個家族識別：等同重開遊戲（結算暫存是模組層），也不跟別的套件相撞
            opened += 1;
            Object.defineProperty(s, 'clanUuid', { value: `cer-test-${opened}` });
            registry.session = s;
            // 賞賜入帳的權威要接到這一份存檔上（同 ServiceLoader 的接法）
            const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
            const gems = { balance: () => 0, spend: () => false, credit: () => undefined, snapshot: () => ({ gems: 0 }) };
            bundle.setWallet(new SilverRoutedWallet(gems as any, s.silverLedger));
            bundle.setItemAuthority(s.itemAuthority());
            bundle.setRewardAuthority(s.rewardAuthority());
            bundle.setRewardConfig(normalizeRewardConfig(require('../assets/resources/data/reward-config.json')));
            registry.localApi = bundle;
            return s;
        };
        const ctx: any = { panelT: (key: string) => key, generals: [{ id: 'npc-rival', name: 'rival', gender: '男' }], year1Goals: null };
        try {
            const session = open();
            await session.startNewGameWithStarters(5, readJson('generals'));
            await run({ panels, ctx, open, session, hero: session.roster[0].id });
        } finally {
            registry.session = shared;
            registry.localApi = sharedApi;
            AnnualRankingManager.getInstance().restoreSaveData(null);
            AnnualRankingManager.getInstance().setConfig(oldConfig as any);
        }
    }

    const kills = (id: string, n: number): void => AnnualRankingHook.recordBattle({ generalId: id, kills: n, enemyPower: 0 });
    const year = async (s: any): Promise<void> => { for (let i = 0; i < 4; i += 1) await s.advanceSeason(); };

    const scoreOf = (boards: any[], id: string): number =>
        boards.find((b) => b.id === 'kills')?.entries.find((e: any) => e.generalId === id)?.score ?? 0;
    const lifeCount = (s: any, id: string): number => s.lifeProfileOf(id)?.events.filter((e: any) => e.type === 'rewarded').length ?? 0;
    const spy = (s: any): any[] => {
        const writes: any[] = [];
        const service = s._save;
        const real = service.save.bind(service);
        service.save = async (snapshot: any) => { writes.push(JSON.parse(JSON.stringify(snapshot))); await real(snapshot); };
        return writes;
    };

    suite.test('四件事與賞賜同一筆存檔；典禮拿得到歸零前的風雲榜', async () => {
        await withWorld(async ({ panels, ctx, session, hero }) => {
            kills(hero, 4000);
            await year(session);
            const writes = spy(session);
            await panels.settleYearEndReward(ctx, 1).claim;
            assert.equals(1, writes.length, '整段只寫一次');
            const snap = writes[0];
            assert.equals(1, snap.honorWall.honorWallRecords.length);
            assert.equals(2, snap.annualRanking.ledger.year);
            assert.equals(1, snap.resources.lastCeremonyScore.year);
            assert.isTrue(snap.rewardMeta.grants.some((g: any) => g.key === 'yearEnd:1:rank'), '賞賜同一筆');
            assert.equals(1, lifeCount(session, hero));
            assert.isTrue(scoreOf(panels.ceremonyDisplayOf(session.clanUuid, 1).boards, hero) > 0);
        });
    });

    suite.test('進大廳補送賞賜時關遊戲：每一筆寫檔的年收入都已扣回賞賜', async () => {
        await withWorld(async ({ panels, ctx, session }) => {
            await year(session);
            // 只記了典禮分數、賞賜還沒入帳的狀態
            await session.recordYearEndCeremonyScore(session.gameTime.currentYear - 1, 9999);
            const writes: any[] = [];
            const service = session._save;
            const real = service.save.bind(service);
            service.save = async (snap: any, rev?: number) => { writes.push(JSON.parse(JSON.stringify(snap))); await real(snap, rev); };
            session.setAutoSave(true);
            const before = session.createSnapshot().resources?.yearSilverIncome ?? 0;
            const silver0 = session.silverLedger.silverBalance();
            await panels.retryYearEndReward(ctx);
            assert.isTrue(session.silverLedger.silverBalance() > silver0, '有入帳');
            const paid = writes.filter((w) => (w.rewardMeta?.grants ?? []).some((g: any) => String(g.key).startsWith('yearEnd:')));
            assert.isTrue(paid.length > 0, '有寫檔');
            assert.isTrue(paid.every((w) => (w.resources?.yearSilverIncome ?? 0) <= before), paid.map((w) => w.resources?.yearSilverIncome).join());
        });
    });

    suite.test('重複結算不重做、不清新年度戰功', async () => {
        await withWorld(async ({ panels, ctx, session, hero }) => {
            kills(hero, 4000);
            await year(session);
            await panels.settleYearEndReward(ctx, 1).claim;
            const score = scoreOf(panels.ceremonyDisplayOf(session.clanUuid, 1).boards, hero);
            const silver = session.silverLedger.silverBalance();
            kills(hero, 700);
            await panels.settleYearEndReward(ctx, 1).claim;
            assert.equals(700, AnnualRankingManager.getInstance().ledger.getMetric(hero, 'kills.total'));
            assert.equals(1, session.honorWallSlice().honorWallRecords.length);
            assert.equals(1, lifeCount(session, hero));
            assert.equals(score, scoreOf(panels.ceremonyDisplayOf(session.clanUuid, 1).boards, hero));
            assert.equals(silver, session.silverLedger.silverBalance());
        });
    });

    suite.test('結算後重開：不補播，紀錄都在', async () => {
        await withWorld(async ({ panels, ctx, open, session, hero }) => {
            kills(hero, 4000);
            await year(session);
            await panels.settleYearEndReward(ctx, 1).claim;
            const next = open();
            await next.load();
            assert.equals(0, panels.restoreUnfinishedCeremony(ctx));
            assert.equals(1, next.honorWallSlice().honorWallRecords.length);
            assert.equals(1, lifeCount(next, hero));
            assert.equals(2, AnnualRankingManager.getInstance().ledger.currentYear);
        });
    });

    suite.test('舊版存檔停在「有典禮分數、榮譽牆沒歸檔」：重開時補做', async () => {
        await withWorld(async ({ panels, ctx, open, session, hero }) => {
            kills(hero, 4000);
            await year(session);
            await session.recordYearEndCeremonyScore(1, 1100);
            await session.save();
            const next = open();
            await next.load();
            assert.equals(1, panels.restoreUnfinishedCeremony(ctx));
            assert.equals(2, AnnualRankingManager.getInstance().ledger.currentYear);
            assert.equals(1, next.honorWallSlice().honorWallRecords.length);
            assert.equals(1, lifeCount(next, hero));
            assert.isTrue(scoreOf(panels.ceremonyDisplayOf(next.clanUuid, 1).boards, hero) > 0);
        });
    });

    suite.test('結算後不開典禮、存檔重開、再過一年：去年的戰功不帶進來，其餘三件不漏', async () => {
        await withWorld(async ({ panels, ctx, open, session, hero }) => {
            kills(hero, 4000);
            await year(session);
            await panels.settleYearEndReward(ctx, 1).claim;
            await session.save();
            const next = open();
            await next.load();
            kills(hero, 700);
            kills('npc-rival', 3000);
            await year(next);
            const ledger = AnnualRankingManager.getInstance().ledger;
            const board = panels.buildCeremonyFameBoards(ctx, 2).find((b: any) => b.id === 'kills');
            const mine = board.entries.find((e: any) => e.generalId === hero);
            const got = {
                ledgerKills: ledger.getMetric(hero, 'kills.total'),
                fameRank: mine.rank,
                fameScore: mine.score,
                honorYears: next.honorWallSlice().honorWallRecords.map((r: any) => r.year),
                life: lifeCount(next, hero),
                sprint: JSON.stringify(next.year1Goals),
                silver: next.silverLedger.silverBalance(),
            };
            console.log('[cer-repro]', JSON.stringify(got));
            assert.equals(700, got.ledgerKills);
            assert.equals(2, got.fameRank);
            assert.equals('1', got.honorYears.join());
            assert.equals(1, got.life);
        });
    });

    // 以下兩條：舊檔補做上一年典禮（待總PM 點頭：本年已有戰功就不清帳本）
    const fight = (s: any, id: string, n: number): Promise<unknown> => s.recordBattle([id], 'player-win',
        { performance: { [id]: { kills: n, damageDealt: 0, damageTaken: 0, healing: 0 } } });
    const stuckSave = async (session: any, hero: string): Promise<void> => {
        await fight(session, hero, 4000);
        await year(session);
        await session.recordYearEndCeremonyScore(1, 1100);
        await session.advanceSeason();
    };

    suite.test('舊檔補做時第 2 年已有戰功：帳本不清，下一次歲末照常歸零、不帶到第 3 年', async () => {
        await withWorld(async ({ panels, ctx, open, session, hero }) => {
            await stuckSave(session, hero);
            await fight(session, hero, 700);
            await session.save();
            const next = open();
            await next.load();
            assert.equals(1, panels.restoreUnfinishedCeremony(ctx));
            await next.settleAnnualRankingYear(1); // 補播的典禮播完會再叫一次
            const ledger = (): any => AnnualRankingManager.getInstance().ledger;
            assert.equals(4700, ledger().getMetric(hero, 'kills.total'));
            assert.equals(2, ledger().currentYear);
            await next.advanceSeason();
            await next.advanceSeason();
            await next.advanceSeason();
            await panels.settleYearEndReward(ctx, 2).claim;
            assert.equals(3, ledger().currentYear);
            assert.equals(0, ledger().getMetric(hero, 'kills.total'));
        });
    });

    suite.test('舊檔補做時第 2 年只過了季、沒有戰功：照常歸零', async () => {
        await withWorld(async ({ panels, ctx, open, session, hero }) => {
            await stuckSave(session, hero);
            await session.save();
            const next = open();
            await next.load();
            assert.equals(1, panels.restoreUnfinishedCeremony(ctx));
            assert.equals(0, AnnualRankingManager.getInstance().ledger.getMetric(hero, 'kills.total'));
            assert.equals(2, AnnualRankingManager.getInstance().ledger.currentYear);
        });
    });

    return suite;
}
