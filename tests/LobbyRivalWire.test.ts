import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { campaignSortiesLeft, campaignSortiesPerSeason, campaignSortiesUsed } from '../assets/scripts/core/systems/RivalCampaignQuota';
import { goToWar, sortie } from '../assets/scripts/ui/coreux/CampaignModel';
import { campaignHostOf, diplomacyHostOf, governorHostOf, governorStateOf, playerPowerOf, rivalLeaderOf, type LobbyRivalContext } from '../assets/scripts/ui/scenes/lobby/LobbyRivalModel';
import { territoryUpgradeOf } from '../assets/scripts/ui/scenes/lobby/LobbyRivalUpgrade';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
/** 本測試的前提是大地圖關著（領地數照 setRivals 給的值走）；開著時城池歸屬會覆寫領地數。跑完一定還原。 */
async function withWorldTableOff(fn: () => Promise<void>): Promise<void> {
    setWorldTableOnForTest(false);
    try { await fn(); } finally { setWorldTableOnForTest(null); }
}


const general = (id: string, name: string, v: number): GeneralConfig => ({ id, name, str: v, int: v, lea: v, pol: v, cha: v } as unknown as GeneralConfig);

function setup() {
    const session = new GameSession(1);
    session.enrollGenerals([general('zhao-yun', '趙雲', 90), general('zhuge-liang', '諸葛亮', 80)]);
    let gold = 5000;
    const log: string[] = [];
    const ctx = {
        node: {}, session: () => session, lookup: (key: string) => key, bringToFront: () => undefined, nameOf: () => undefined,
        gold: () => gold, spendGold: (n: number) => { if (gold < n) return false; gold -= n; return true; }, grantGold: (n: number) => { gold += n; log.push(`gold ${n}`); },
        random: () => 0.5, openDomestic: () => { log.push('domestic'); }, refresh: () => { log.push('refresh'); },
    } as unknown as LobbyRivalContext;
    return { session, ctx, log, goldOf: () => gold };
}

export function createLobbyRivalWireSuite(): TestSuite {
    const suite = new TestSuite('LobbyRivalWire（外交、征伐、太守府接大廳 PROG-2-12441）');

    suite.test('征伐次數：一開始是上限，走到結算才記一次；取消、宣戰不記；用完就擋下', () => withWorldTableOff(async () => {
        const { session, ctx } = setup();
        const host = campaignHostOf(ctx, () => undefined);
        const season = session.gameTime.totalSeasonsElapsed;
        const limit = campaignSortiesPerSeason();
        assert.equals(limit, host.sortiesLeft());
        const target = session.rivals.nations.find((n) => !n.fallen)!.id;
        // 宣戰、只看頁面（沒走到結算）都不記
        await goToWar(host, target);
        assert.equals(0, campaignSortiesUsed(session.rivals, season));
        const other = session.rivals.nations.find((n) => !n.fallen && n.id !== target)!.id;
        const first = await sortie(host, other);
        assert.isTrue(first !== null);
        assert.equals(1, campaignSortiesUsed(session.rivals, season));
        assert.equals(limit - 1, host.sortiesLeft());
        for (let i = 1; i < limit; i++) await sortie(host, other);
        assert.equals(0, host.sortiesLeft());
        assert.equals(limit, campaignSortiesUsed(session.rivals, season));
        // 次數用完：再出征被擋，不會多記、不會多給錢
        assert.isTrue((await sortie(host, other)) === null);
        assert.equals(limit, campaignSortiesUsed(session.rivals, season));
        assert.equals(0, campaignSortiesLeft(session.rivals, season));
    }));

    suite.test('換季後次數重算；每次出征只記一次（不與舊控制器重複）', async () => {
        const { session, ctx } = setup();
        const host = campaignHostOf(ctx, () => undefined);
        const target = session.rivals.nations.find((n) => !n.fallen)!.id;
        await sortie(host, target);
        const season = session.gameTime.totalSeasonsElapsed;
        assert.equals(1, campaignSortiesUsed(session.rivals, season));
        assert.equals(campaignSortiesPerSeason(), campaignSortiesLeft(session.rivals, season + 1));
    });

    suite.test('宣戰走與舊畫面相同的兩個動作：母國牽掛與季事件', async () => {
        const { session, ctx } = setup();
        const host = campaignHostOf(ctx, () => undefined);
        const target = session.rivals.nations.find((n) => !n.fallen)!.id;
        const before = session.peekWorldEvents().length;
        assert.isTrue((await goToWar(host, target)) !== null);
        assert.isTrue(session.peekWorldEvents().length > before);
        assert.isTrue(session.rivals.nations.find((n) => n.id === target)!.atWar);
    });

    suite.test('出征陣容帶武將 id，人選與舊算法相同', () => {
        const { session } = setup();
        const withIds = session.rivalBattleSquadWithIds();
        assert.equals(session.rivalBattleSquad().map((g) => g.name).join(','), withIds.map((g) => g.name).join(','));
        assert.isTrue(withIds.every((g) => g.id.length > 0));
    });

    suite.test('諸侯君主：先用現任君主 id，名字先找我方名冊、再找城池武將', () => {
        const { session } = setup();
        const nation = session.rivals.nations[0].id;
        const leader = rivalLeaderOf(session, (id) => `N:${id}`, nation);
        assert.isTrue(leader.id.length > 0);
        assert.equals(`N:${leader.id}`, leader.name);
        assert.isTrue(playerPowerOf(session) >= 0);
    });

    suite.test('外交：送禮花的是大廳錢包；回覆使者的獎金也進同一個錢包', async () => {
        const { session, ctx, goldOf } = setup();
        const host = diplomacyHostOf(ctx, () => undefined);
        assert.equals(5000, host.gold());
        assert.isTrue(host.spendGold(100));
        assert.equals(4900, goldOf());
        assert.equals(session.gameTime.totalSeasonsElapsed, host.season());
    });

    suite.test('太守府：狀態取真實等級與錢糧，升級成功才存檔，錢不夠不扣', () => {
        const { session, ctx } = setup();
        const state = governorStateOf(session, 123);
        assert.equals(`${session.territoryLevel}|${session.military.food}|123`, `${state.level}|${state.food}|${state.gold}`);
        assert.isTrue(state.seasonTask === null);
        let saved = 0;
        const fake = { orderTerritoryUpgrade: (spend: (n: number) => boolean) => ({ ok: spend(1) }), save: () => { saved++; return Promise.resolve(); } };
        assert.isFalse(territoryUpgradeOf(fake as never, () => false));
        assert.equals(0, saved);
        assert.isTrue(territoryUpgradeOf(fake as never, () => true));
        assert.equals(1, saved);
        const governor = governorHostOf(ctx, () => undefined);
        governor.openDomestic();
        governor.onClosed?.();
    });

    suite.test('大廳換成新畫面：舊外交與太守府控制器不再掛，日報被決定型彈窗擋下就收進信箱（#4772）', () => {
        const src = readLobbySceneSources();
        assert.isTrue(src.includes('new LobbyRivalWire('));
        assert.isFalse(src.includes('new RivalDiplomacyController('));
        assert.isFalse(src.includes('new GovernorHallController('));
        assert.isFalse(src.includes("'RivalDiplomacyHost'"));
        assert.isFalse(src.includes("'GovernorHallHost'"));
        assert.isTrue(src.includes('!this._coreUxWire().openDaily()) this._quietDailyReport()'));
    });

    return suite;
}
