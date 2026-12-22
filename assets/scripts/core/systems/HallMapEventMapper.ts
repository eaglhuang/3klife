// @spec-source → UI-2-0123／UI-2-0126（換季時勢力圖逐州聚焦事件）；他國勢力季度行動見 RivalNations
/**
 * HallMapEventMapper — 把他國勢力的季度事件轉成大廳勢力圖的聚焦事件（純邏輯，不依賴 cc）。
 *
 * - 勢力在哪一州、事件用什麼字章與標籤，全部來自 hall-map-events.json；程式不認識任何勢力或州名。
 * - 查不到根據地的勢力、或沒設定的事件種類，直接略過，不丟錯（地圖少播一站，事件列表照樣顯示）。
 * - 同一州同一種事件只播一次，避免一季內地圖在同一處來回。
 *
 * Unity 對照：像把 GameEvent 透過 ScriptableObject 對照表轉成鏡頭標記，事件系統本身不知道鏡頭存在。
 */
import type { HallMapEvent } from './HallMapFocusPlanner';

export interface HallMapEventKindStyle {
    glyph: string;
    /** 季度演出效果（WORLD_STAGE_FX 之一）。 */
    fx?: string;
    /** 標籤樣板，可用 {nation}、{province}。 */
    label: string;
}

export interface HallMapEventCatalog {
    /** 勢力 id → 根據地州 id。 */
    nationSeats: Record<string, string>;
    /** 玩家根據地州 id（依開局出身，HallMapPlayerSeat.playerSeatForOrigin 算出，由呼叫端自 session 帶入）；沒給時玩家事件略過 */
    playerSeat?: string;
    eventKinds: Record<string, HallMapEventKindStyle>;
    /** 勢力／玩家 id → 州色（PROG-2-10479，暫定）；沒列的勢力不上色 */
    nationColors?: Record<string, string>;
}

/** 呼叫端給的最小事件形狀（RivalNations.SeasonEvent 相容）。 */
export interface HallMapSourceEvent {
    nationId: string;
    kind: string;
    /** 'player' = 玩家主動（攻方是玩家）；'ai' 或未設 = 他國主動。 */
    source?: string;
    /** 發動勢力在勢力圖上的州（天下大勢引擎提供）；有就優先當事件標記的位置。 */
    regionId?: string;
    /** 對象勢力 id；對玩家為 'player'。有就用它定兩地線的另一端。 */
    targetNationId?: string;
    /** 行動方指定的城 id；有就用它，沒有則退回州首府（PROG-2-12486 裁示：兩層，預設州首府）。 */
    fromCityId?: string;
    /** 對象方指定的城 id；有就用它，沒有則退回州首府。 */
    toCityId?: string;
}

/** 玩家在兩地演出線上的 id（與 hall-map-events.json 的 playerSeat 對應）。 */
export const HALL_MAP_PLAYER_ID = 'player';

export interface HallMapNameLookup {
    nationName(id: string): string | undefined;
    provinceName(id: string): string | undefined;
}

function seatOf(catalog: HallMapEventCatalog, id: string): string | undefined {
    if (id === HALL_MAP_PLAYER_ID) return catalog.playerSeat;
    return catalog.nationSeats[id];
}

function fillTemplate(template: string, values: Record<string, string>): string {
    return template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);
}

/** 兩方交戰的事件種類 */
const BATTLE_KINDS: ReadonlySet<string> = new Set(['attack', 'campaign', 'siege', 'victory', 'defeat', 'occupy']);

export function mapSeasonEventsToHallMap(
    events: ReadonlyArray<HallMapSourceEvent>,
    catalog: HallMapEventCatalog,
    names: HallMapNameLookup,
): HallMapEvent[] {
    const out: HallMapEvent[] = [];
    const seen = new Set<string>();
    for (const e of events) {
        const provinceId = e.regionId ?? catalog.nationSeats[e.nationId] ?? (e.nationId === HALL_MAP_PLAYER_ID ? catalog.playerSeat : undefined);
        const style = catalog.eventKinds[e.kind];
        if (!provinceId || !style) continue;
        // 兩端：行動方（攻方、來使）→ 對象方；沒給 targetNationId 時依 source 推玩家端；玩家端沒設 playerSeat 就不給
        let actorId = e.nationId;
        let targetId: string;
        if (e.targetNationId) {
            targetId = e.targetNationId;
        } else if (e.source === 'player') {
            actorId = HALL_MAP_PLAYER_ID;
            targetId = e.nationId;
        } else {
            targetId = HALL_MAP_PLAYER_ID;
        }
        const fromProvinceId = seatOf(catalog, actorId);
        const toProvinceId = seatOf(catalog, targetId);
        const key = `${provinceId}|${e.kind}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const label = fillTemplate(style.label, {
            nation: names.nationName(e.nationId) ?? e.nationId,
            province: names.provinceName(provinceId) ?? provinceId,
        });
        const fxColor = catalog.nationColors?.[e.nationId];
        out.push({
            provinceId,
            label,
            glyph: style.glyph,
            ...(style.fx ? { fx: style.fx } : {}),
            ...(fxColor ? { fxColor } : {}),
            ...(fromProvinceId ? { fromProvinceId } : {}),
            ...(toProvinceId ? { toProvinceId } : {}),
            ...(e.fromCityId ? { fromCityId: e.fromCityId } : {}),
            ...(e.toCityId ? { toCityId: e.toCityId } : {}),
            ...(BATTLE_KINDS.has(e.kind) ? { battle: true as const } : {}),
        });
    }
    return out;
}
