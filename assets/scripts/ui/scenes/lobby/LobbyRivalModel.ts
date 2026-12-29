// @spec-source → 外交、征伐、太守府新畫面接大廳（PROG-2-12441）；征伐每季次數規格書
/**
 * LobbyRivalModel — 外交、征伐、太守府三組新畫面要的大廳資料與動作（純邏輯，不開畫面）；開畫面在 LobbyRivalWire。
 * 規則（交情、費用、結盟、輸贏）全部沿用既有系統，這裡只取值與轉接。
 * 征伐次數：sortiesLeft 回 campaignSortiesLeft(rivals, 季序)；走到結算才記一次（CampaignModel.sortie 內），
 * 取消、被擋、宣戰都不記；舊外交控制器不再掛在大廳，所以不會重複記。
 */
import { services } from '../../../core/managers/ServiceLoader';
import { intelEchoes } from '../../../core/systems/IntelEcho';
import { intelEchoFlagged, falseIntelFlagged, intelForecastFlagged, type IntelShopPort } from '../../coreux/IntelPurchaseModel';
import { PREVIEW } from 'cc/env';
import { moraleUnrestViewOf, moraleWarnMode } from '../../../core/systems/MoraleUnrestWarning';
import unrestRule from '../../../../resources/data/morale-unrest-warning.json';
import { moraleWarnLine } from '../../coreux/MoraleWarning';
import { worldTableCityCounts } from '../../../core/world/CityStartOwners';
import type { Node } from 'cc';
import type { GameSession } from '../../../core/managers/GameSession';
import { campaignSortiesLeft } from '../../../core/systems/RivalCampaignQuota';
import { nationDef } from '../../../core/systems/RivalNations';
import { diploLetterEnabled } from '../../../core/systems/RivalProposals';
import { ITEM_DIPLOMACY_LETTER } from '../../../core/systems/ItemDef';
import { personalSortieFlagged } from '../../../core/systems/PersonalSortie';
import { siegeCityName } from '../../../core/systems/SiegeText';
import { nationPowerScore } from '../../../core/systems/RivalRiseFall';
import { territoryUpgradeOf } from './LobbyRivalUpgrade';
import type { CampaignDeps } from '../../coreux/CampaignModel';
import type { DiplomacyDeps } from '../../coreux/DiplomacyModel';
import type { GovernorHallState } from '../../coreux/GovernorHallLayout';
import type { RivalLeader } from '../../coreux/RivalBoard';
import type { UxLookup } from '../../coreux/UxText';

export interface LobbyRivalContext {
    readonly node: Node;
    session(): GameSession;
    lookup: UxLookup;
    bringToFront(node: Node): void;
    /** 城中名字（不在我方名冊的君主） */
    nameOf(generalId: string): string | undefined;
    /** 大廳實際扣款的那個錢包 */
    gold(): number;
    spendGold(amount: number): boolean;
    grantGold(amount: number): void;
    random(): number;
    openDomestic(): void;
    /** 親自指揮出征：開編制準備進戰場；開不成回 false */
    commandSortie?(nationId: string): Promise<boolean>;
    /** 頁面關掉後：刷新上方資源與城池選單 */
    refresh(): void;
}

/** 以下三個 host 的形狀與各 Page 的 Host 相同；這裡不直接引 Page，免得純邏輯測試被拉進 cc 畫面碼 */
export interface DiplomacyHost extends DiplomacyDeps {
    intel?: IntelShopPort;
    /** 情報結果的「準備防守」：開內政畫面 */
    prepareDefense?: () => void;
    echoes?: () => Readonly<Record<string, 'hostile' | 'friendly'>>;
    leader: (nationId: string) => RivalLeader;
    openCampaign: (nationId: string) => void;
    lookup?: UxLookup;
    cityCounts?: () => Readonly<Record<string, number>> | undefined;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
}
export interface CampaignHost extends CampaignDeps {
    canCommand?: (nationId: string) => boolean;
    command?: (nationId: string) => Promise<boolean>;
    leader: (nationId: string) => RivalLeader;
    openDiplomacy: (nationId: string) => void;
    lookup?: UxLookup;
    cityCounts?: () => Readonly<Record<string, number>> | undefined;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
}
export interface GovernorHallHost {
    state: () => GovernorHallState;
    upgrade: () => void;
    openDomestic: () => void;
    openCampaign: () => void;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
}

type LeaderSession = Pick<GameSession, 'rivalRulerIds' | 'roster'>;

/** 勢力現任君主：在世的繼任者優先，其次初始君主；名字先找我方名冊，再找城池武將 */
export function rivalLeaderOf(session: LeaderSession, nameOf: (id: string) => string | undefined, nationId: string): RivalLeader {
    const id = session.rivalRulerIds[nationId] ?? nationDef(nationId)?.leaderId ?? '';
    return { id, name: session.roster.find((g) => g.id === id)?.name ?? nameOf(id) ?? id };
}

/** 玩家國力：與勢力興衰同一條公式，不算已故武將 */
export function playerPowerOf(session: Pick<GameSession, 'military' | 'roster' | 'territories'> & { readonly playerDomainCount?: number }): number {
    return nationPowerScore({
        troops: session.military.cityTroops,
        generalCount: session.roster.filter((g) => g.status !== 'dead').length,
        territories: session.playerDomainCount ?? session.territories.length,
        fame: 0,
    });
}

const seasonOf = (session: Pick<GameSession, 'gameTime'>): number => session.gameTime.totalSeasonsElapsed;

export function diplomacyHostOf(ctx: LobbyRivalContext, openCampaign: (nationId: string) => void): DiplomacyHost {
    const s = (): GameSession => ctx.session();
    return {
        world: () => s().rivals,
        cityCounts: () => worldTableCityCounts(s().playerHallMapSeat, s().rivals.nations),
        setWorld: (world) => s().setRivals(world),
        sieges: () => s().peekPlayerBesiegers(),
        cityName: (cityId) => siegeCityName(cityId, (key, zh) => { const found = ctx.lookup?.(key); return found && found !== key ? found : zh; }),
        gold: () => ctx.gold(),
        spendGold: (amount) => ctx.spendGold(amount),
        food: () => s().military.food,
        random: () => ctx.random(),
        season: () => seasonOf(s()),
        playerPower: () => playerPowerOf(s()),
        recordAlliance: (nationId, message) => { s().recordRivalDiplomacy('alliance', nationId, message); },
        respondProposal: (nationId, accept) => s().respondRivalProposal(nationId, accept, (amount) => { ctx.grantGold(amount); }),
        leader: (nationId) => rivalLeaderOf(s(), ctx.nameOf, nationId),
        openCampaign,
        lookup: ctx.lookup,
        bringToFront: (node) => ctx.bringToFront(node),
        onClosed: () => ctx.refresh(),
        ...(diploLetterEnabled() ? { letter: letterPortOf(ctx) } : {}),
        ...(intelEchoFlagged() ? { echoes: () => intelEchoes(s().intelMemo, s().nextSeasonIndex) } : {}),
        ...(intelForecastFlagged() ? { intel: intelPortOf(s), prepareDefense: () => ctx.openDomestic() } : {}),
    };
}

function letterPortOf(ctx: LobbyRivalContext): NonNullable<DiplomacyDeps['letter']> {
    let sending = false;
    return {
        count: () => ctx.session().itemCount(ITEM_DIPLOMACY_LETTER),
        send: async (nationId) => {
            if (sending) return false;
            sending = true;
            try {
                return (await ctx.session().sendRivalGiftWithLetter(nationId, { gold: ctx.gold(), spend: (n) => { ctx.spendGold(n); } })).ok;
            } finally {
                sending = false;
            }
        },
    };
}

/** 出征前提醒：本季打聽到的那一句、假消息的下場 */
export function campaignBriefing(session: Pick<GameSession, 'intelMemo' | 'nextSeasonIndex' | 'rumorAftermathOf'>, nationId: string,
    tr: (key: string, zhTW: string, ...args: string[]) => string = (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args)): string[] {
    const heard = session.intelMemo.get(`${session.nextSeasonIndex}|${nationId}`)?.own.slice(1) ?? [];
    const believed = session.rumorAftermathOf(nationId);
    // 畫面只有一行：假消息的下場（影響這次出征）排前面
    return [
        ...(believed === undefined ? [] : [believed ? tr('ui.campaign.rumor_believed_auto', '他們信了假消息，防備鬆了（親自指揮不受影響）。') : tr('ui.campaign.rumor_exposed_auto', '他們識破假消息，嚴陣以待（親自指揮不受影響）。')]),
        ...(heard.length ? [tr('ui.campaign.intel', '探子：{0}', heard.join('、'))] : []),
    ];
}

function intelPortOf(s: () => GameSession): IntelShopPort {
    return {
        tr: (key, zhTW, ...args) => services().i18n.tr(key, zhTW, ...args),
        bought: s().intelMemo,
        hold: () => s().holdActionSaves(),
        ...(falseIntelFlagged() ? { falseIntel: { unlocks: () => s().missionService?.getSnapshot().unlocks ?? [], planted: s().falseIntel, random: Math.random } } : {}),
        silver: async () => {
            const r = await services().api.query<Record<string, number>>('wallet.balance', { currency: 'silver' });
            return r.ok === true ? r.result.silver ?? 0 : 0;
        },
        pay: async (amount) => (await services().api.cmd('wallet.spend', { currency: 'silver', amount, reason: 'INTEL' })).ok,
        save: () => s().worldStageSave,
        nextSeason: () => s().nextSeasonIndex,
        raiders: () => s().previewLordRaiders(),
        locale: () => services().i18n.locale,
    };
}

export function campaignHostOf(ctx: LobbyRivalContext, openDiplomacy: (nationId: string) => void): CampaignHost {
    const s = (): GameSession => ctx.session();
    return {
        world: () => s().rivals,
        cityCounts: () => worldTableCityCounts(s().playerHallMapSeat, s().rivals.nations),
        setWorld: (world) => s().setRivals(world),
        squad: () => s().rivalBattleSquadWithIds(),
        ...(falseIntelFlagged() ? { enemyFactor: (nationId: string) => s().rumorEnemyFactor(nationId) } : {}),
        ...(intelForecastFlagged() ? { briefing: (nationId: string) => campaignBriefing(s(), nationId) } : {}),
        gold: () => ctx.gold(),
        grantGold: (amount) => { ctx.grantGold(amount); },
        random: () => ctx.random(),
        season: () => seasonOf(s()),
        sortiesLeft: () => campaignSortiesLeft(s().rivals, seasonOf(s())),
        lostCities: (nationId) => s().citiesToRetake(nationId).map((id) => ({ id, name: siegeCityName(id, (key, zh) => { const found = ctx.lookup?.(key); return found && found !== key ? found : zh; }) })),
        recordBattle: (squad, nationId, battle) => { s().recordRivalCampaign(squad, nationId, battle); },
        // 宣戰：配偶母國牽掛（心情、忠誠下降並擋出征）與季事件，與舊外交畫面同一組動作
        recordWar: (nationId, message) => { s().beginHomeWar(nationId); s().recordRivalDiplomacy('war', nationId, message); },
        ...(personalSortieFlagged() && ctx.commandSortie ? {
            canCommand: (nationId: string) => s().planPersonalSortie(nationId) !== null,
            command: (nationId: string) => ctx.commandSortie!(nationId),
        } : {}),
        leader: (nationId) => rivalLeaderOf(s(), ctx.nameOf, nationId),
        openDiplomacy,
        lookup: ctx.lookup,
        bringToFront: (node) => ctx.bringToFront(node),
        onClosed: () => ctx.refresh(),
    };
}

export function governorStateOf(session: GameSession, gold: number, lookup?: UxLookup): GovernorHallState {
    const log = session.domesticLog;
    const mode = moraleWarnMode(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search);
    // 沒有存歷季民心，連續季數推不出來（history 傳 null）；demo 用假資料看第 2 季的樣子
    const real = session.governorSnapshot();
    const snapshot = mode === 'demo' ? { ...real, morale: 45 } : real;
    const view = mode === 'off' ? null : moraleUnrestViewOf(snapshot.morale, mode === 'demo' ? [50, 45] : null, unrestRule, mode === 'demo');
    return {
        unrest: view ? { view, line: moraleWarnLine(view, lookup) } : null,
        snapshot,
        level: session.territoryLevel,
        pendingLevel: session.pendingTerritoryLevel,
        gold,
        food: session.military.food,
        seasonTask: log.lastSeason === seasonOf(session) ? log.lastTask : null,
    };
}

export function governorHostOf(ctx: LobbyRivalContext, openCampaign: () => void): GovernorHallHost {
    return {
        state: () => governorStateOf(ctx.session(), ctx.gold(), ctx.lookup),
        // 黃金由大廳錢包扣，糧草與待生效狀態由 GameSession 處理；成功才存檔
        upgrade: () => { territoryUpgradeOf(ctx.session(), (amount) => ctx.spendGold(amount), (message) => { services().event.emit('SHOW_TOAST', { message, duration: 2.5 }); }, (key, zh) => services().i18n.tr(key, zh)); },
        openDomestic: () => ctx.openDomestic(),
        openCampaign,
        lookup: ctx.lookup,
        bringToFront: (node) => ctx.bringToFront(node),
        onClosed: () => ctx.refresh(),
    };
}
