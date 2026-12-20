/**
 * RivalWorldEvents — 季事件總線的統一事件型別與佇列（純邏輯，不依賴 cc）
 *
 * PROG-2-10480（provisional，數值與文案暫定）：
 *   外交（alliance 結盟、war 宣戰、truce 停戰、marriage 通婚）與
 *   軍事（attack 他國來犯、campaign 出征、siege 攻城、victory／defeat 勝負、occupy 占領）
 *   統一推入同一個佇列；玩家操作與他國季結算都走這裡，供勢力圖演出（PROG-2-10481～10483）消費。
 *
 * 契約：
 *   - 只讀 autoResolveBattle 的結算結果，不改戰場核心規則。
 *   - 佇列是執行期狀態，不寫入存檔；舊存檔不需遷移。
 *   - seq 單調遞增（跨多次 drain 仍不重複）；超過 WORLD_EVENT_QUEUE_CAP 時丟最舊的。
 *   - 既有 RivalSeasonEvents（只帶 attack）格式不變，本佇列是它的超集。
 */
import type { AutoBattleResult } from './RivalNations';

export const WORLD_EVENT_KINDS = [
    'alliance', 'war', 'truce', 'marriage',
    'attack', 'campaign', 'siege', 'victory', 'defeat', 'occupy',
    // 天下大勢季度演出（WorldStageDirector）新增種類；規格與樣本見 world-stage 資料夾
    'trade', 'gift', 'diplomacy', 'summit', 'scheme', 'intel', 'assassination',
    'beauty_show', 'disaster', 'unrest', 'barbarian', 'domestic',
] as const;

export type WorldEventKind = typeof WORLD_EVENT_KINDS[number];
export type WorldEventGroup = 'diplomacy' | 'military' | 'intrigue' | 'world';
/** player = 玩家操作；ai = 他國季結算 */
export type WorldEventSource = 'player' | 'ai';

/** 事件種類歸屬：外交或軍事（供演出分流） */
export const WORLD_EVENT_GROUP: Readonly<Record<WorldEventKind, WorldEventGroup>> = {
    alliance: 'diplomacy',
    war: 'diplomacy',
    truce: 'diplomacy',
    marriage: 'diplomacy',
    attack: 'military',
    campaign: 'military',
    siege: 'military',
    victory: 'military',
    defeat: 'military',
    occupy: 'military',
    trade: 'diplomacy',
    gift: 'diplomacy',
    diplomacy: 'diplomacy',
    summit: 'diplomacy',
    scheme: 'intrigue',
    intel: 'intrigue',
    assassination: 'intrigue',
    beauty_show: 'world',
    disaster: 'world',
    unrest: 'world',
    barbarian: 'world',
    domestic: 'world',
};

/** 天下大勢事件的數值效果；factionId 為勢力 id 或 'player' */
export interface WorldEventEffect {
    readonly factionId: string;
    readonly stat: string;
    readonly delta: number;
}

/** 玩家可選的回應（involvesPlayer 的事件才有；選項效果由互動端套用） */
export interface WorldEventPlayerChoice {
    readonly id: string;
    readonly labelKey: string;
    readonly label?: string;
    readonly effects: readonly WorldEventEffect[];
}

/** 佇列上限（provisional） */
export const WORLD_EVENT_QUEUE_CAP = 50;

export interface WorldEvent {
    readonly seq: number;
    readonly season: number;
    readonly kind: WorldEventKind;
    readonly group: WorldEventGroup;
    readonly source: WorldEventSource;
    /** 事件主體的他國 id（玩家與他國之間的事件皆以他國為主體） */
    readonly nationId: string;
    readonly message: string;
    /** 軍事結算才有：true = 我方勝 */
    readonly playerWon?: boolean;
    // —— 以下為天下大勢演出的選填欄位（WorldStageDirector）；舊事件皆無 ——
    /** 事件唯一識別（天下大勢事件才有） */
    readonly id?: string;
    /** 對象勢力 id；對玩家時為 'player' */
    readonly targetNationId?: string;
    /** 地圖上演出的州 id */
    readonly regionId?: string;
    /** i18n 標題 key（白話） */
    readonly headlineKey?: string;
    /** 標題的佔位值（{actor}、{name}），日報重組四語系標題用；舊事件皆無 */
    readonly headlineVars?: Readonly<Record<string, string>>;
    /** 已套到勢力狀態的效果（含玩家效果，供演出顯示） */
    readonly effects?: readonly WorldEventEffect[];
    /** true 時互動端要彈出互動 */
    readonly involvesPlayer?: boolean;
    readonly playerChoices?: readonly WorldEventPlayerChoice[];
    /** 外族事件的部族 id（NANMAN／WUHUAN／XIANBEI／QIANG） */
    readonly tribeId?: string;
    /** 事件所屬目錄條目 id（演出分流用） */
    readonly entryId?: string;
    /** 結緣機會旗標（美女大會等）：只是旗標，不改傳承檔；由互動端決定要不要用 */
    readonly bondOpportunity?: { readonly playerGeneralId: string; readonly rivalNationId: string; readonly rivalGeneralId: string };
    /** 行動方指定的城 id（PROG-2-12560）；沒有則大廳地圖退回該州首府 */
    readonly fromCityId?: string;
    /** 對象方指定的城 id（PROG-2-12560）；沒有則大廳地圖退回該州首府 */
    readonly toCityId?: string;
}

/** 呼叫端提供的事件內容；seq 與 group 由佇列補上 */
export type WorldEventInput = Omit<WorldEvent, 'seq' | 'group'>;

export interface WorldEventQueue {
    readonly events: readonly WorldEvent[];
    readonly nextSeq: number;
}

export function createWorldEventQueue(): WorldEventQueue {
    return { events: [], nextSeq: 1 };
}

/** 依輸入順序加入佇列；空輸入回傳原佇列，超過上限丟最舊的 */
export function enqueueWorldEvents(queue: WorldEventQueue, inputs: readonly WorldEventInput[]): WorldEventQueue {
    if (inputs.length === 0) return queue;
    let seq = queue.nextSeq;
    const added: WorldEvent[] = inputs.map((input) => ({ ...input, seq: seq++, group: WORLD_EVENT_GROUP[input.kind] }));
    const all = [...queue.events, ...added];
    const events = all.length > WORLD_EVENT_QUEUE_CAP ? all.slice(all.length - WORLD_EVENT_QUEUE_CAP) : all;
    return { events, nextSeq: seq };
}

/** 取出全部事件並清空佇列（seq 不回頭） */
export function drainWorldEvents(queue: WorldEventQueue): { queue: WorldEventQueue; events: WorldEvent[] } {
    return { queue: { events: [], nextSeq: queue.nextSeq }, events: [...queue.events] };
}

export interface BattleWorldEventParams {
    readonly season: number;
    /** player = 我方出征；ai = 他國來犯 */
    readonly source: WorldEventSource;
    readonly nationId: string;
    readonly nationName: string;
    readonly battle: AutoBattleResult;
    /** 出征時目標國的領地數（攻城判定用；AI 來犯時傳 0） */
    readonly targetTerritories: number;
    /** 本場涉及的城（PROG-2-12560）：沒給就不帶城 id，大廳地圖退回州首府 */
    readonly cities?: { readonly fromCityId?: string; readonly toCityId?: string };
}

/**
 * 一場自動戰鬥產生的軍事事件（依序）：
 *   出征（player）或來犯（ai）→ 攻城（player 且目標有領地）→ 勝／敗 → 占領（autoResolveBattle 奪地時）。
 * 占領一律以我方為主體（autoResolveBattle 只會把領地給我方），source 固定為 player。
 */
export function battleWorldEvents(params: BattleWorldEventParams): WorldEventInput[] {
    const { season, source, nationId, nationName, battle, targetTerritories, cities } = params;
    // 城 id 只在有給時才帶上（舊呼叫端與既有測試的輸出形狀不變）
    const at = cities ? {
        ...(cities.fromCityId ? { fromCityId: cities.fromCityId } : {}),
        ...(cities.toCityId ? { toCityId: cities.toCityId } : {}),
    } : {};
    const out: WorldEventInput[] = [];
    if (source === 'player') {
        out.push({ season, kind: 'campaign', source, nationId, message: `出征 ${nationName}`, ...at });
        if (targetTerritories > 0) out.push({ season, kind: 'siege', source, nationId, message: `攻打 ${nationName} 城池`, ...at });
    } else {
        out.push({ season, kind: 'attack', source, nationId, message: `${nationName} 來犯`, ...at });
    }
    out.push({
        season,
        kind: battle.win ? 'victory' : 'defeat',
        source,
        nationId,
        message: battle.win ? `大勝 ${nationName}` : `敗於 ${nationName}`,
        playerWon: battle.win,
        ...at,
    });
    if (battle.territoryGained) {
        out.push({ season, kind: 'occupy', source: 'player', nationId, message: `奪下 ${nationName} 一塊領地`, playerWon: true, ...at });
    }
    return out;
}
