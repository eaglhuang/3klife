/**
 * WorldStageDirector — 天下大勢季度演出的薄層導演（純邏輯，不依賴 cc）。
 *
 * 掛在 GameSession.advanceSeason 的他國結算（_tickRivals，含 resolveRivalPlayerEvents）之後：
 * 依諸侯個性（七軸＋偏好）與事件目錄算權重，抽出每季 3～6 件事件，輸出為季事件總線的 WorldEvent，
 * 並把效果套到各勢力狀態。亂數只用「季＋種子」自備的 SeededRandom，不消耗局內亂數流，既有結算結果不變。
 *
 * 契約：
 *   - 勢力 id 沿用 NATION id；對玩家的事件 targetNationId 為 'player'。
 *   - 每季至少 1 件 involvesPlayer；前幾季保證種類（調校檔 guarantees，例如南蠻首年出現一次）。
 *   - 效果 factionId 為 'player' 的不由本檔套用（金糧等玩家資源由呼叫端／互動端處理），只寫在事件上。
 *   - 資料全在 world-stage 資料夾的 JSON；缺欄位一律容錯，正式資料合併後自動生效。
 *
 * Unity 對照：像一個每回合呼叫一次的 EventDirector，吃 ScriptableObject 權重表，吐出事件清單。
 */
import type { NationState } from './RivalNations';
import { AI_STARTING_RESOURCES } from './RivalGovernance';
import { SeededRandom } from './SeededRandom';
import type { WorldEvent, WorldEventEffect, WorldEventInput, WorldEventPlayerChoice } from './RivalWorldEvents';
import {
    EMPTY_WORLD_STAGE_SAVE, LORD_AXES, WORLD_ACTION_KINDS,
    type CatalogEffect, type LordAxis, type LordPersonality, type SeasonWorldReport, type WorldActionKind,
    type WorldEventCatalogEntry, type WorldStageEvent, type WorldStageSave, type WorldStageTuning,
} from './WorldStageTypes';
import tuningJson from '../../../resources/data/world-stage/world-stage-tuning.json';
import personalityJson from '../../../resources/data/world-stage/lord-personality.json';
import catalogJson from '../../../resources/data/world-stage/world-event-catalog.json';

const KIND_SET: ReadonlySet<string> = new Set(WORLD_ACTION_KINDS);
const isKind = (v: unknown): v is WorldActionKind => typeof v === 'string' && KIND_SET.has(v);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface WorldStageData {
    readonly tuning: WorldStageTuning;
    readonly personalities: Readonly<Record<string, LordPersonality>>;
    readonly catalog: readonly WorldEventCatalogEntry[];
}

function normalizeEffects(raw: unknown): CatalogEffect[] {
    if (!Array.isArray(raw)) return [];
    const out: CatalogEffect[] = [];
    for (const e of raw) {
        if (!isRecord(e)) continue;
        const factionId = str(e.factionId) || str(e.target);
        const stat = str(e.stat);
        if (!factionId || !stat) continue;
        out.push({ factionId, stat, delta: num(e.delta, 0) });
    }
    return out;
}

export function normalizeTuning(raw: unknown): WorldStageTuning {
    const r = isRecord(raw) ? raw : {};
    const min = Math.max(1, Math.floor(num(r.minEventsPerSeason, 3)));
    const max = Math.max(min, Math.floor(num(r.maxEventsPerSeason, 6)));
    const kindAxisWeights: Record<string, Partial<Record<LordAxis, number>>> = {};
    if (isRecord(r.kindAxisWeights)) {
        for (const [kind, w] of Object.entries(r.kindAxisWeights)) {
            if (!isRecord(w)) continue;
            const entry: Partial<Record<LordAxis, number>> = {};
            for (const axis of LORD_AXES) if (typeof w[axis] === 'number') entry[axis] = w[axis] as number;
            kindAxisWeights[kind] = entry;
        }
    }
    const guarantees = Array.isArray(r.guarantees)
        ? r.guarantees.filter(isRecord).filter((g) => isKind(g.kind)).map((g) => ({ kind: g.kind as WorldActionKind, bySeason: Math.floor(num(g.bySeason, 3)), ...(str(g.actorId) ? { actorId: str(g.actorId) } : {}) }))
        : [];
    return {
        minEventsPerSeason: min,
        maxEventsPerSeason: max,
        favoriteMultiplier: num(r.favoriteMultiplier, 2),
        dislikedMultiplier: num(r.dislikedMultiplier, 0.25),
        minWeightFactor: Math.max(0.001, num(r.minWeightFactor, 0.05)),
        defaultCooldownSeasons: Math.max(0, Math.floor(num(r.defaultCooldownSeasons, 2))),
        defaultAxisValue: num(r.defaultAxisValue, 50),
        guarantees,
        kindAxisWeights,
    };
}

/** 個性檔可以是 { lords: { id: {...} } } 或 { lords: [ { nationId, ... } ] }；extraLords 不參與抽事件 */
export function normalizePersonalities(raw: unknown, defaultAxis = 50): Record<string, LordPersonality> {
    const out: Record<string, LordPersonality> = {};
    const lords = isRecord(raw) ? raw.lords : undefined;
    const entries: [string, unknown][] = Array.isArray(lords)
        ? lords.filter(isRecord).map((l) => [str(l.nationId) || str(l.id), l] as [string, unknown])
        : isRecord(lords) ? Object.entries(lords) : [];
    for (const [id, value] of entries) {
        if (!id || !isRecord(value)) continue;
        const axesRaw = isRecord(value.axes) ? value.axes : value;
        const axes = {} as Record<LordAxis, number>;
        for (const axis of LORD_AXES) axes[axis] = Math.max(0, Math.min(100, num(axesRaw[axis], defaultAxis)));
        const kinds = (v: unknown): WorldActionKind[] => (Array.isArray(v) ? v.filter(isKind) : []);
        out[id] = {
            nationId: id,
            ...(str(value.rulerName) ? { rulerName: str(value.rulerName) } : {}),
            axes,
            favoriteActions: kinds(value.favoriteActions),
            dislikedActions: kinds(value.dislikedActions),
            ...(typeof value.attitudeToPlayer === 'number' ? { attitudeToPlayer: value.attitudeToPlayer } : {}),
            ...(str(value.catchphraseKey) ? { catchphraseKey: str(value.catchphraseKey) } : {}),
        };
    }
    return out;
}

export function normalizeCatalog(raw: unknown): WorldEventCatalogEntry[] {
    const r = isRecord(raw) ? raw : {};
    const list = Array.isArray(r.events) ? r.events : Array.isArray(r.entries) ? r.entries : [];
    const out: WorldEventCatalogEntry[] = [];
    for (const item of list) {
        if (!isRecord(item) || !isKind(item.kind) || !str(item.id)) continue;
        const choices = Array.isArray(item.playerChoices) ? item.playerChoices.filter(isRecord).map((c) => ({
            id: str(c.id), labelKey: str(c.labelKey), ...(str(c.label) ? { label: str(c.label) } : {}), effects: normalizeEffects(c.effects),
        })).filter((c) => c.id) : [];
        out.push({
            id: str(item.id),
            kind: item.kind,
            headlineKey: str(item.headlineKey) || `world.event.${str(item.id)}`,
            headline: str(item.headline),
            weight: Math.max(0, num(item.weight, 1)),
            involvesPlayer: item.involvesPlayer === true,
            actors: Array.isArray(item.actors) ? item.actors.filter((a): a is string => typeof a === 'string') : [],
            effects: normalizeEffects(item.effects),
            playerChoices: choices,
            ...(typeof item.cooldownSeasons === 'number' ? { cooldownSeasons: item.cooldownSeasons } : {}),
        });
    }
    return out;
}

let cachedData: WorldStageData | null = null;

/** 讀 world-stage 資料夾的三個 JSON（loader）；結果快取 */
export function loadWorldStageData(): WorldStageData {
    if (!cachedData) {
        const tuning = normalizeTuning(tuningJson);
        cachedData = { tuning, personalities: normalizePersonalities(personalityJson, tuning.defaultAxisValue), catalog: normalizeCatalog(catalogJson) };
    }
    return cachedData;
}

export function normalizeWorldStageSave(raw: unknown): WorldStageSave {
    if (!isRecord(raw)) return EMPTY_WORLD_STAGE_SAVE;
    const rec = (v: unknown): Record<string, number> => {
        const out: Record<string, number> = {};
        if (isRecord(v)) for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && Number.isFinite(n)) out[k] = n;
        return out;
    };
    const report = isRecord(raw.lastReport) && Array.isArray(raw.lastReport.events)
        ? { lastReport: { season: num(raw.lastReport.season, -1), events: raw.lastReport.events as WorldStageEvent[] } } : {};
    return { lastSeason: Math.floor(num(raw.lastSeason, -1)), kindLast: rec(raw.kindLast), entryLast: rec(raw.entryLast), ...report };
}

/** 個性對種類的權重倍率：1 + Σ(軸權重 × (軸值-50)/50)，再套偏好／厭惡，下限 minWeightFactor */
export function kindFactor(kind: WorldActionKind, lord: LordPersonality | undefined, tuning: WorldStageTuning): number {
    const weights = tuning.kindAxisWeights[kind] ?? {};
    let factor = 1;
    for (const axis of LORD_AXES) {
        const w = weights[axis];
        if (w === undefined) continue;
        const value = lord ? lord.axes[axis] : tuning.defaultAxisValue;
        factor += w * ((value - 50) / 50);
    }
    if (lord?.favoriteActions.includes(kind)) factor *= tuning.favoriteMultiplier;
    if (lord?.dislikedActions.includes(kind)) factor *= tuning.dislikedMultiplier;
    return Math.max(tuning.minWeightFactor, factor);
}

function pickWeighted<T>(items: readonly T[], weightOf: (item: T) => number, rng: SeededRandom): T | undefined {
    let total = 0;
    for (const item of items) total += Math.max(0, weightOf(item));
    if (items.length === 0 || total <= 0) return undefined;
    let roll = rng.next() * total;
    for (const item of items) {
        roll -= Math.max(0, weightOf(item));
        if (roll < 0) return item;
    }
    return items[items.length - 1];
}

export interface WorldStageInput {
    readonly season: number;
    readonly nations: readonly NationState[];
    /** 額外的亂數種子（預設 0）；同季同種子結果必定相同 */
    readonly seed?: number;
    readonly nationNames?: Readonly<Record<string, string>>;
    /** 勢力 id → 地圖州 id（演出位置）；可不給 */
    readonly regionOf?: (nationId: string) => string | undefined;
    readonly save?: WorldStageSave;
    readonly data?: WorldStageData;
}

export interface WorldStageResult {
    readonly events: readonly WorldEventInput[];
    readonly save: WorldStageSave;
}

const PLAYER = 'player';

function resolveEffect(effect: CatalogEffect, actorId: string, targetId: string | undefined): WorldEventEffect | undefined {
    const factionId = effect.factionId === 'actor' ? actorId : effect.factionId === 'target' ? targetId : effect.factionId;
    return factionId ? { factionId, stat: effect.stat, delta: effect.delta } : undefined;
}

const usesTarget = (entry: WorldEventCatalogEntry): boolean => entry.involvesPlayer
    || entry.headline.includes('{target}')
    || entry.effects.some((e) => e.factionId === 'target')
    || entry.playerChoices.some((c) => c.effects.some((e) => e.factionId === 'target'));

/** 抽出本季事件（不改輸入；效果由 applyWorldEffects 套用） */
export function directWorldStage(input: WorldStageInput): WorldStageResult {
    const data = input.data ?? loadWorldStageData();
    const { tuning, personalities, catalog } = data;
    const save = input.save ?? EMPTY_WORLD_STAGE_SAVE;
    const season = input.season;
    const alive = input.nations.filter((n) => !n.fallen);
    const empty: WorldStageResult = { events: [], save: { ...save, lastSeason: season } };
    if (alive.length === 0 || catalog.length === 0) return empty;

    const rng = new SeededRandom(((season + 1) * 2654435761 + (input.seed ?? 0) * 40503) >>> 0);
    const entryLast: Record<string, number> = { ...save.entryLast };
    const kindLast: Record<string, number> = { ...save.kindLast };
    const nameOf = (id: string): string => input.nationNames?.[id] ?? alive.find((n) => n.id === id)?.id ?? id;
    const count = tuning.minEventsPerSeason + Math.floor(rng.next() * (tuning.maxEventsPerSeason - tuning.minEventsPerSeason + 1));
    const events: WorldEventInput[] = [];
    const usedThisSeason = new Set<string>();

    const ready = (entry: WorldEventCatalogEntry): boolean => {
        if (usedThisSeason.has(entry.id)) return false;
        const last = entryLast[entry.id];
        return last === undefined || season - last > (entry.cooldownSeasons ?? tuning.defaultCooldownSeasons);
    };

    const emit = (entry: WorldEventCatalogEntry, actorId: string): void => {
        let targetId: string | undefined;
        if (entry.involvesPlayer) targetId = PLAYER;
        else if (usesTarget(entry)) {
            const others = alive.filter((n) => n.id !== actorId);
            targetId = pickWeighted(others, () => 1, rng)?.id ?? PLAYER;
        }
        const fill = (text: string): string => text.split('{actor}').join(nameOf(actorId)).split('{target}').join(targetId === PLAYER ? '你' : nameOf(targetId ?? ''));
        const effects = entry.effects.map((e) => resolveEffect(e, actorId, targetId)).filter((e): e is WorldEventEffect => !!e);
        const playerChoices: WorldEventPlayerChoice[] = entry.playerChoices.map((c) => ({
            id: c.id, labelKey: c.labelKey, ...(c.label ? { label: c.label } : {}),
            effects: c.effects.map((e) => resolveEffect(e, actorId, targetId)).filter((e): e is WorldEventEffect => !!e),
        }));
        const regionId = input.regionOf?.(actorId);
        events.push({
            season, kind: entry.kind, source: 'ai', nationId: actorId,
            id: `ws-${season}-${events.length + 1}-${entry.id}`,
            message: fill(entry.headline) || entry.headlineKey,
            headlineKey: entry.headlineKey,
            ...(targetId ? { targetNationId: targetId } : {}),
            ...(regionId ? { regionId } : {}),
            effects, involvesPlayer: entry.involvesPlayer,
            ...(playerChoices.length > 0 ? { playerChoices } : {}),
        });
        usedThisSeason.add(entry.id);
        entryLast[entry.id] = season;
        kindLast[entry.kind] = season;
    };

    /** 在指定候選條目中，依「發起勢力個性」同時抽出勢力與條目 */
    const drawFrom = (entries: readonly WorldEventCatalogEntry[], actorOnly?: string): boolean => {
        const pairs: { entry: WorldEventCatalogEntry; actorId: string; w: number }[] = [];
        for (const entry of entries) {
            if (!ready(entry)) continue;
            for (const nation of alive) {
                if (actorOnly && nation.id !== actorOnly) continue;
                if (entry.actors.length > 0 && !entry.actors.includes(nation.id)) continue;
                pairs.push({ entry, actorId: nation.id, w: entry.weight * kindFactor(entry.kind, personalities[nation.id], tuning) });
            }
        }
        const chosen = pickWeighted(pairs, (p) => p.w, rng);
        if (!chosen) return false;
        emit(chosen.entry, chosen.actorId);
        return true;
    };

    // 1) 保證種類（例如南蠻首年至少出現一次）
    for (const g of tuning.guarantees) {
        if (events.length >= count) break;
        if (season <= g.bySeason && kindLast[g.kind] === undefined && season === g.bySeason) {
            drawFrom(catalog.filter((e) => e.kind === g.kind), g.actorId);
        }
    }
    // 2) 至少 1 件涉及玩家
    if (!events.some((e) => e.involvesPlayer)) drawFrom(catalog.filter((e) => e.involvesPlayer));
    // 3) 其餘依個性權重抽
    let guard = count * 4;
    while (events.length < count && guard-- > 0) drawFrom(catalog);

    return { events, save: { lastSeason: season, kindLast, entryLast } };
}

const RESOURCE_STATS = new Set(['food', 'gold', 'fame', 'intel']);

/** 把效果套到勢力狀態（回傳新陣列）；對象為 'player' 的效果略過；數值下限 0（邦交 -100～100） */
export function applyWorldEffects(nations: readonly NationState[], effects: readonly WorldEventEffect[]): NationState[] {
    return nations.map((nation) => {
        let next = nation;
        for (const e of effects) {
            if (e.factionId !== nation.id || !Number.isFinite(e.delta)) continue;
            if (e.stat === 'troops') next = { ...next, troops: Math.max(0, Math.round(next.troops + e.delta)) };
            else if (e.stat === 'territories') next = { ...next, territories: Math.max(0, Math.round(next.territories + e.delta)) };
            else if (e.stat === 'relation') next = { ...next, relation: Math.max(-100, Math.min(100, Math.round(next.relation + e.delta))) };
            else if (RESOURCE_STATS.has(e.stat)) {
                const base = next.resources ?? AI_STARTING_RESOURCES;
                const key = e.stat as 'food' | 'gold' | 'fame' | 'intel';
                next = { ...next, resources: { ...base, [key]: Math.max(0, base[key] + e.delta) } };
            }
        }
        return next;
    });
}

/** 組季度報告（事件需已帶 id、effects 等必填欄位；總線佇列補上 seq 後的事件亦可） */
export function buildSeasonReport(season: number, events: readonly WorldStageEvent[]): SeasonWorldReport {
    return { season, events };
}

export interface WorldStageSeasonInput {
    readonly season: number;
    readonly nations: readonly NationState[];
    readonly nationNames: Readonly<Record<string, string>>;
    /** 地圖州歸屬（州 id → 持有者勢力 id）；用來決定演出位置 */
    readonly mapOwners: Readonly<Record<string, string>>;
    readonly save: WorldStageSave;
}

export interface WorldStageSeasonOutput {
    /** 效果套用後的勢力狀態 */
    readonly nations: NationState[];
    /** 要推進季事件總線的事件 */
    readonly inputs: readonly WorldEventInput[];
    /** 更新後的存檔切片（尚未含 lastReport，由 finishWorldStageSeason 補） */
    readonly save: WorldStageSave;
}

/** GameSession 的單一接入點（前半）：抽事件並把效果套到勢力 */
export function runWorldStageSeason(input: WorldStageSeasonInput): WorldStageSeasonOutput {
    const regionByNation = new Map<string, string>();
    for (const [provinceId, ownerId] of Object.entries(input.mapOwners)) if (!regionByNation.has(ownerId)) regionByNation.set(ownerId, provinceId);
    const directed = directWorldStage({ season: input.season, nations: input.nations, nationNames: input.nationNames, regionOf: (id) => regionByNation.get(id), save: input.save });
    return { nations: applyWorldEffects(input.nations, directed.events.flatMap((e) => e.effects ?? [])), inputs: directed.events, save: directed.save };
}

/** GameSession 的單一接入點（後半）：事件入佇列後組報告並寫回存檔切片 */
export function finishWorldStageSeason(season: number, save: WorldStageSave, queued: readonly WorldEvent[]): { save: WorldStageSave; report: SeasonWorldReport } {
    const report = buildSeasonReport(season, queued as readonly WorldStageEvent[]);
    return { save: { ...save, lastReport: report }, report };
}
