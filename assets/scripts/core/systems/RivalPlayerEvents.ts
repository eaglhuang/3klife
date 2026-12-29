// @spec-source → 治理模式他國AI系統.md (doc_spec_0020) E-5 背叛判定、RAIDER 週期侵襲、§G-1 事件文案；PROG-2-1769
/**
 * RivalPlayerEvents — 每季他國對玩家的事件：盟友背叛、南蠻掠奪、國家滅亡，以及產生待回覆的提議（純邏輯，不依賴 cc）。
 *
 * 暫定（可逆）：
 * - 規格只寫南蠻每 6 季侵襲，沒寫損失量；暫定糧草 10%、兵力 5%。
 * - 只有 E-5 列出的 WARLORD 會背叛玩家；呂布沒有背叛台詞，文案省略台詞那一段。
 * - 領地歸零視為滅亡（規格沒寫條件）；殘餘武將流入傭兵市場沒有接，句子照規格顯示。
 *
 * Unity 對照：像回合結算的一個 System，吃世界狀態吐新狀態與待顯示訊息。
 */
import { aiDiplomacyIntents, applyRelationEvent } from './RivalAiDiplomacy';
import { nationDef, type NationState, type RivalProposal, type RivalWorld } from './RivalNations';
import { PROPOSAL_TUNING, formatRivalProposal } from './RivalProposals';
import { formatNationFallen, formatNationBetrayal, formatRaid } from './RivalRulerLines';
import type { LordAxis, LordPersonality } from './WorldStageTypes';

/** 提議通知的結尾；大廳認這個結尾改開有按鈕的小卡 */
export const PROPOSAL_REPLY_HINT = '（請到外交畫面回覆）';

export const RAID_TUNING = Object.freeze({
    intervalSeasons: 6,
    foodRate: 0.1,
    troopRate: 0.05,
});

/** 掠奪損失倍率：好戰軸 50 為 1，每高／低 100 軸值增減一倍，限制在 0.5～1.5 */
export function raidScaleOf(aggression: number | undefined): number {
    const axis = Math.max(0, Math.min(100, aggression ?? 50));
    return Math.max(0.5, Math.min(1.5, 1 + (axis - 50) / 100));
}

export interface RivalEventPlayer {
    readonly troops: number;
    readonly food: number;
}

export interface RivalPlayerEventsResult {
    readonly world: RivalWorld;
    readonly foodLost: number;
    readonly troopsLost: number;
    readonly notices: string[];
}

function nameOf(nation: NationState): string {
    return nationDef(nation.id)?.name ?? nation.id;
}

function withoutProposal(nation: NationState): NationState {
    if (!nation.proposal) return nation;
    const { proposal: _cancelled, ...rest } = nation;
    return rest;
}

function strongestOf(nations: readonly NationState[]): NationState {
    return nations.reduce((best, n) => (n.troops > best.troops ? n : best));
}

/**
 * 暫定（可逆）：同時可結盟又可交易時，貪婪明顯高於榮譽的諸侯這一季不出提議（商隊已砍，只佔本季名額；貪婪 - 榮譽 ≥ 門檻）。
 * 缺性格或軸值 50／50 時差為 0，維持原本優先結盟。
 */
export const PROPOSAL_CHOICE_TUNING = Object.freeze({ greedOverHonorMin: 20 });

export function prefersTradeOverAlliance(axes: Partial<Readonly<Record<LordAxis, number>>> | undefined): boolean {
    const greed = axes?.greed ?? 50;
    const honor = axes?.honor ?? 50;
    return greed - honor >= PROPOSAL_CHOICE_TUNING.greedOverHonorMin;
}

/**
 * 本季這國的提議結果：求盟、'SKIP'（商隊已砍：原本輪到交易的那次不出提議，但仍佔本季名額）、或沒有提議。
 * 條件與亂數順序同舊版，求盟出現的季別因此不變。
 */
function proposalFrom(kinds: readonly string[], player: RivalEventPlayer, axes?: Partial<Readonly<Record<LordAxis, number>>>): RivalProposal | 'SKIP' | null {
    const tradeTurn = kinds.includes('PROPOSE_TRADE') && player.food >= PROPOSAL_TUNING.tradeAskFood;
    if (kinds.includes('PROPOSE_ALLIANCE')) {
        return tradeTurn && prefersTradeOverAlliance(axes) ? 'SKIP' : { kind: 'ALLIANCE' };
    }
    return tradeTurn ? 'SKIP' : null;
}

export function resolveRivalPlayerEvents(
    world: RivalWorld,
    season: number,
    player: RivalEventPlayer,
    random: () => number,
    /** 諸侯個性（天下大勢資料）；不給或缺該勢力時退回預設軸值，行為同舊版 */
    personalities?: Readonly<Record<string, LordPersonality>>,
): RivalPlayerEventsResult {
    const notices: string[] = [];
    const strongest = strongestOf(world.nations);
    let proposed = false;
    let nations = world.nations.map((nation) => {
        const profile = nationDef(nation.id)?.profile;
        if (nation.fallen || nation.atWar || !profile) return withoutProposal(nation);
        const intents = aiDiplomacyIntents(
            { profile, troops: nation.troops, gold: nation.resources?.gold ?? 0, ...(personalities?.[nation.id] ? { axes: personalities[nation.id].axes } : {}) },
            { id: 'player', troops: player.troops, food: player.food },
            { value: nation.relation, allied: nation.allied },
            { id: strongest.id, troops: strongest.troops, isSelf: strongest.id === nation.id },
            random,
        );
        if (intents.some((intent) => intent.kind === 'BETRAY_ALLIANCE')) {
            notices.push(formatNationBetrayal(nation.id, nameOf(nation)));
            return { ...withoutProposal(nation), allied: false, relation: applyRelationEvent(nation.relation, 'BETRAY_ALLIANCE') };
        }
        const current = nation.allied && nation.proposal?.kind === 'ALLIANCE' ? withoutProposal(nation) : nation;
        if (proposed || current.proposal || season < (current.proposalBlockedUntil ?? 0)) return current;
        const proposal = proposalFrom(intents.map((intent) => intent.kind), player, personalities?.[nation.id]?.axes);
        if (!proposal) return current;
        proposed = true;
        if (proposal === 'SKIP') return { ...current, proposalBlockedUntil: season + PROPOSAL_TUNING.cooldownSeasons };
        notices.push(`${formatRivalProposal(current.id, proposal)}${PROPOSAL_REPLY_HINT}`);
        return { ...current, proposal };
    });

    nations = nations.map((nation) => {
        const fallen = nation.territories <= 0;
        if (fallen === (nation.fallen === true)) return nation;
        if (fallen) notices.push(formatNationFallen(nation.id, nameOf(nation)));
        const { fallen: _previous, ...rest } = withoutProposal(nation);
        return fallen ? { ...rest, fallen: true, allied: false, atWar: false } : rest;
    });

    let foodLost = 0;
    let troopsLost = 0;
    const raider = nations.find((nation) => nationDef(nation.id)?.profile === 'RAIDER' && !nation.fallen);
    if (raider && season > 0 && season % RAID_TUNING.intervalSeasons === 0) {
        const scale = raidScaleOf(personalities?.[raider.id]?.axes.aggression);
        foodLost = Math.floor(player.food * RAID_TUNING.foodRate * scale);
        troopsLost = Math.floor(player.troops * RAID_TUNING.troopRate * scale);
        if (foodLost > 0 || troopsLost > 0) notices.push(formatRaid(foodLost, troopsLost));
    }

    return { world: { nations }, foodLost, troopsLost, notices };
}
