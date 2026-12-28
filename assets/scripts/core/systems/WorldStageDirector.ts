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
import { AI_STARTING_RESOURCES, INTEL_CAP } from './RivalGovernance';
import { clampResource } from './ResourceCap';
import { SeededRandom } from './SeededRandom';
import type { WorldEvent, WorldEventEffect, WorldEventInput, WorldEventPlayerChoice } from './RivalWorldEvents';
import { beautyShowText, drawBeautyShow, isBeautyShowSeason, loadBeautyShowData, type BeautyCandidate, type BeautyRivalEntry } from './BeautyShowContest';
import {
    EMPTY_WORLD_STAGE_SAVE, LORD_AXES, WORLD_ACTION_KINDS,
    type CatalogEffect, type CatalogStrength, type LordAxis, type LordPersonality, type SeasonWorldReport, type WorldActionKind,
    type WorldEventCatalogEntry, type WorldStageEvent, type WorldStageSave, type WorldStageTuning,
    type NationGenerals, type WarDeclarationTuning, WAR_DECLARATION_KEY,
} from './WorldStageTypes';
import { marriageRandomFor, rollLordMarriageProposal } from './LordMarriageProposal';
import tuningJson from '../../../resources/data/world-stage/world-stage-tuning.json';
import personalityJson from '../../../resources/data/world-stage/lord-personality.json';
import catalogJson from '../../../resources/data/world-stage/world-event-catalog.json';
import stringsJson from '../../../resources/data/world-stage/world-event-strings.json';
import generalsJson from '../../../resources/data/world-stage/nation-generals.json';
import { WORLD_EVENT_PENDING_ZH } from './WorldEventPendingText';
import { lateWorldEntriesFor, lateWorldEventsFlagged } from './LateWorldEvents';

/** 刺殺致死的文字 key（內文含 {name}） */
/** 陣亡的白話句（輕鬆寫法，不血腥）：告老還鄉／下落不明二選一 */
export const ASSASSINATION_DEATH_KEYS: readonly string[] = [
    'world.event.assassination_death.headline',
    'world.event.assassination_death_missing.headline',
];

const KIND_SET: ReadonlySet<string> = new Set(WORLD_ACTION_KINDS);
const isKind = (v: unknown): v is WorldActionKind => typeof v === 'string' && KIND_SET.has(v);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface WorldStageData {
    readonly tuning: WorldStageTuning;
    readonly personalities: Readonly<Record<string, LordPersonality>>;
    readonly catalog: readonly WorldEventCatalogEntry[];
    /** 諸侯名冊（天下層）；缺省時不會有武將陣亡 */
    readonly generals?: Readonly<Record<string, NationGenerals>>;
}

const DEFAULT_WAR_DECLARATION: WarDeclarationTuning = { startSeason: 4, cooldownSeasons: 4, baseChance: 0.08, aggressionWeight: 0.1, ambitionWeight: 0.06, hostilityWeight: 0.12, maxChance: 0.6 };

function normalizeWarDeclaration(raw: unknown): WarDeclarationTuning {
    const r = isRecord(raw) ? raw : {};
    return {
        startSeason: Math.max(0, Math.floor(num(r.startSeason, DEFAULT_WAR_DECLARATION.startSeason))),
        cooldownSeasons: Math.max(0, Math.floor(num(r.cooldownSeasons, DEFAULT_WAR_DECLARATION.cooldownSeasons))),
        baseChance: Math.max(0, num(r.baseChance, DEFAULT_WAR_DECLARATION.baseChance)),
        aggressionWeight: num(r.aggressionWeight, DEFAULT_WAR_DECLARATION.aggressionWeight),
        ambitionWeight: num(r.ambitionWeight, DEFAULT_WAR_DECLARATION.ambitionWeight),
        hostilityWeight: num(r.hostilityWeight, DEFAULT_WAR_DECLARATION.hostilityWeight),
        maxChance: Math.min(1, Math.max(0, num(r.maxChance, DEFAULT_WAR_DECLARATION.maxChance))),
    };
}

/** 諸侯名冊：nations 物件，每位諸侯 lord／main／minor；缺欄位容錯 */
export function normalizeGenerals(raw: unknown): Record<string, NationGenerals> {
    const out: Record<string, NationGenerals> = {};
    const nations = isRecord(raw) && isRecord(raw.nations) ? raw.nations : {};
    const names = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : []);
    for (const [id, value] of Object.entries(nations)) {
        if (!isRecord(value)) continue;
        out[id] = { lord: str(value.lord), main: names(value.main), minor: names(value.minor) };
    }
    return out;
}

function normalizeEffects(raw: unknown): CatalogEffect[] {
    if (!Array.isArray(raw)) return [];
    const out: CatalogEffect[] = [];
    for (const e of raw) {
        if (!isRecord(e)) continue;
        const role = str(e.role) || str(e.factionId);
        const stat = str(e.stat);
        if (!role || !stat) continue;
        out.push({ role, stat, delta: num(e.delta, 0) });
    }
    return out;
}

const DEFAULT_STAT_MAP: Readonly<Record<string, string>> = { money: 'gold', grain: 'food', prestige: 'fame', troops: 'troops', relation: 'relation', morale: 'morale' };
const DEFAULT_TRIBE_NATIONS: Readonly<Record<string, readonly string[]>> = { NANMAN: ['nanman'], WUHUAN: ['yuan'], XIANBEI: ['yuan', 'mateng'], QIANG: ['mateng', 'liuzhang'] };

export function normalizeTuning(raw: unknown): WorldStageTuning {
    const r = isRecord(raw) ? raw : {};
    const min = Math.max(1, Math.floor(num(r.minEventsPerSeason, 3)));
    const max = Math.max(min, Math.floor(num(r.maxEventsPerSeason, 6)));
    const guarantees = Array.isArray(r.guarantees)
        ? r.guarantees.filter(isRecord).filter((g) => isKind(g.kind)).map((g) => ({ kind: g.kind as WorldActionKind, bySeason: Math.floor(num(g.bySeason, 3)), ...(str(g.actorId) ? { actorId: str(g.actorId) } : {}) }))
        : [];
    const statMap: Record<string, string> = { ...DEFAULT_STAT_MAP };
    if (isRecord(r.statMap)) for (const [k, v] of Object.entries(r.statMap)) if (typeof v === 'string') statMap[k] = v;
    const tribeNations: Record<string, readonly string[]> = { ...DEFAULT_TRIBE_NATIONS };
    if (isRecord(r.tribeNations)) for (const [k, v] of Object.entries(r.tribeNations)) if (Array.isArray(v)) tribeNations[k] = v.filter((x): x is string => typeof x === 'string');
    return {
        minEventsPerSeason: min,
        maxEventsPerSeason: max,
        favoriteMultiplier: num(r.favoriteMultiplier, 2),
        dislikedMultiplier: num(r.dislikedMultiplier, 0.25),
        minWeightFactor: Math.max(0.001, num(r.minWeightFactor, 0.05)),
        defaultCooldownSeasons: Math.max(0, Math.floor(num(r.defaultCooldownSeasons, 2))),
        defaultAxisValue: num(r.defaultAxisValue, 50),
        guarantees,
        statMap,
        tribeNations,
        assassinationDeathChance: Math.min(1, Math.max(0, num(r.assassinationDeathChance, 0.25))),
        warDeclaration: normalizeWarDeclaration(r.warDeclaration),
    };
}

/** 個性檔可以是 { lords: { id: {...} } } 或 { lords: [ { nationId, ... } ] }；extraLords 不參與抽事件 */
export function normalizePersonalities(raw: unknown, defaultAxis = 50): Record<string, LordPersonality> {
    const out: Record<string, LordPersonality> = {};
    const lords = isRecord(raw) ? (raw.lords ?? raw.nations) : undefined;
    const entries: [string, unknown][] = Array.isArray(lords)
        ? lords.filter(isRecord).map((l) => [str(l.nationId) || str(l.id), l] as [string, unknown])
        : isRecord(lords) ? Object.entries(lords) : [];
    for (const [id, value] of entries) {
        if (!id || !isRecord(value)) continue;
        const axesRaw = isRecord(value.axes) ? value.axes : isRecord(value.personality) ? value.personality : value;
        const axes = {} as Record<LordAxis, number>;
        for (const axis of LORD_AXES) axes[axis] = Math.max(0, Math.min(100, num(axesRaw[axis], defaultAxis)));
        const kinds = (v: unknown): WorldActionKind[] => (Array.isArray(v) ? v.filter(isKind) : []);
        out[id] = {
            nationId: id,
            ...(str(value.rulerName) ? { rulerName: str(value.rulerName) } : {}),
            axes,
            favoriteActions: kinds(value.favoriteActions),
            dislikedActions: kinds(value.dislikedActions),
            ...(typeof value.attitudeToPlayer === 'number' || typeof value.attitudeToPlayer === 'string' ? { attitudeToPlayer: value.attitudeToPlayer } : {}),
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
            id: str(c.id), labelKey: str(c.labelKey), effects: normalizeEffects(c.effects),
        })).filter((c) => c.id) : [];
        const trig = isRecord(item.trigger) ? item.trigger : {};
        const rel = Array.isArray(trig.relation) && trig.relation.length === 2 ? [num(trig.relation[0], -100), num(trig.relation[1], 100)] as const : [-100, 100] as const;
        const strength: CatalogStrength = trig.strength === 'stronger' || trig.strength === 'weaker' ? trig.strength : 'any';
        const coef: Partial<Record<LordAxis, number>> = {};
        if (isRecord(item.personalityCoef)) for (const axis of LORD_AXES) if (typeof item.personalityCoef[axis] === 'number') coef[axis] = item.personalityCoef[axis] as number;
        out.push({
            id: str(item.id),
            kind: item.kind,
            headlineKey: str(item.headlineKey) || `world.event.${str(item.id)}.headline`,
            baseWeight: Math.max(0, num(item.baseWeight, num(item.weight, 1))),
            personalityCoef: coef,
            trigger: {
                seasons: Array.isArray(trig.seasons) ? trig.seasons.filter((x): x is string => typeof x === 'string') : [],
                strength,
                relation: rel,
                needsTarget: trig.needsTarget === true,
            },
            involvesPlayer: item.involvesPlayer === true,
            declaration: item.declaration === true,
            harassment: item.harassment === true,
            ...(str(item.tribeId) ? { tribeId: str(item.tribeId) } : {}),
            effects: normalizeEffects(item.effects),
            playerChoices: choices,
        });
    }
    return out;
}

const SEASON_NAMES = ['spring', 'summer', 'autumn', 'winter'] as const;

type StringTable = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** 天下大勢事件文字（四語系）；直接查 world-event-strings.json，缺譯時顯示待收錄的繁中原文，再查不到回 key 本身 */
export function worldEventText(key: string, locale: string = 'zh-TW', table: StringTable = stringsJson as unknown as StringTable): string {
    return table[locale]?.[key] ?? table['zh-TW']?.[key] ?? WORLD_EVENT_PENDING_ZH[key] ?? key;
}

let cachedData: WorldStageData | null = null;

/** 讀 world-stage 資料夾的三個 JSON（loader）；結果快取 */
export function loadWorldStageData(): WorldStageData {
    if (!cachedData) {
        const tuning = normalizeTuning(tuningJson);
        cachedData = { tuning, personalities: normalizePersonalities(personalityJson, tuning.defaultAxisValue), catalog: normalizeCatalog(catalogJson), generals: normalizeGenerals(generalsJson) };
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
    const dead: Record<string, string[]> = {};
    if (isRecord(raw.deadGenerals)) for (const [k, v] of Object.entries(raw.deadGenerals)) if (Array.isArray(v)) dead[k] = v.filter((x): x is string => typeof x === 'string');
    return { lastSeason: Math.floor(num(raw.lastSeason, -1)), kindLast: rec(raw.kindLast), entryLast: rec(raw.entryLast), deadGenerals: dead };
}

/** 條目的個性倍率：max(下限, 1 + Σ coef × (軸值-50)/50)，再套偏好／厭惡種類 */
export function entryFactor(entry: WorldEventCatalogEntry, lord: LordPersonality | undefined, tuning: WorldStageTuning): number {
    let factor = 1;
    for (const axis of LORD_AXES) {
        const coef = entry.personalityCoef[axis];
        if (coef === undefined) continue;
        factor += coef * (((lord ? lord.axes[axis] : tuning.defaultAxisValue)) - 50) / 50;
    }
    if (lord?.favoriteActions.includes(entry.kind)) factor *= tuning.favoriteMultiplier;
    if (lord?.dislikedActions.includes(entry.kind)) factor *= tuning.dislikedMultiplier;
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
    /** 美女大會參賽名冊（每年一季）；不給就本季不辦賽 */
    readonly beauty?: { readonly rivals: readonly BeautyRivalEntry[]; readonly player?: BeautyCandidate };
}

export interface WorldStageResult {
    readonly events: readonly WorldEventInput[];
    readonly save: WorldStageSave;
}

const PLAYER = 'player';

/** 目錄效果 → 實際效果：role 換勢力 id，stat 換遊戲內名稱；對象不是玩家時 relation 只是雙方交情，不動「對玩家邦交」 */
function resolveEffect(effect: CatalogEffect, actorId: string, targetId: string | undefined, tuning: WorldStageTuning): WorldEventEffect | undefined {
    const factionId = effect.role === 'actor' ? actorId : effect.role === 'target' ? targetId : effect.role === 'player' ? PLAYER : effect.role;
    if (!factionId) return undefined;
    let stat = tuning.statMap[effect.stat] ?? effect.stat;
    if (stat === 'relation' && targetId !== PLAYER) stat = 'peerRelation';
    return { factionId, stat, delta: effect.delta };
}

const usesTarget = (entry: WorldEventCatalogEntry): boolean => entry.involvesPlayer || entry.trigger.needsTarget
    || entry.effects.some((e) => e.role === 'target')
    || entry.playerChoices.some((c) => c.effects.some((e) => e.role === 'target'));

/** 第 2 年春、夏（season 4、5） */
const NEWCOMER_BUFFER_SEASONS: readonly number[] = [4, 5];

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
    const deadGenerals: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(save.deadGenerals)) deadGenerals[k] = [...v];
    const kindLast: Record<string, number> = { ...save.kindLast };
    const count = tuning.minEventsPerSeason + Math.floor(rng.next() * (tuning.maxEventsPerSeason - tuning.minEventsPerSeason + 1));
    const events: WorldEventInput[] = [];
    const usedThisSeason = new Set<string>();

    /** 新手緩衝（第 2 年春、夏）：不抽「玩家還沒選就扣交情」的事件（下戰書、問罪、邊境挑釁、行刺） */
    const buffered = NEWCOMER_BUFFER_SEASONS.includes(season);
    const costsRelationUnasked = (entry: WorldEventCatalogEntry): boolean => entry.involvesPlayer
        && entry.effects.some((e) => e.role === 'actor' && e.stat === 'relation' && e.delta < 0);
    /** 本季未用過、且不在冷卻中（緩衝期另排除自動扣交情的事件） */
    const freeToUse = (entry: WorldEventCatalogEntry): boolean => {
        if (usedThisSeason.has(entry.id) || (buffered && costsRelationUnasked(entry))) return false;
        const last = entryLast[entry.id];
        return last === undefined || season - last > tuning.defaultCooldownSeasons;
    };
    /** 一般抽事件：宣戰條目只由宣戰規則抽；宣戰開始前，以玩家為對象的 war 只允許騷擾類 */
    const ready = (entry: WorldEventCatalogEntry): boolean => {
        if (entry.declaration) return false;
        if (entry.kind === 'war' && entry.involvesPlayer && !entry.harassment && season < tuning.warDeclaration.startSeason) return false;
        return freeToUse(entry);
    };
    const seasonName = SEASON_NAMES[season % SEASON_NAMES.length];

    /** 非玩家對象的候選勢力（依 strength 條件過濾） */
    const targetsFor = (entry: WorldEventCatalogEntry, actor: NationState): NationState[] => alive.filter((n) => n.id !== actor.id
        && (entry.trigger.strength === 'any' || (entry.trigger.strength === 'stronger' ? actor.troops > n.troops : actor.troops < n.troops)));
    /** 條目對該發起勢力是否成立（季節、部族、邦交範圍、有無對象） */
    const eligible = (entry: WorldEventCatalogEntry, actor: NationState): boolean => {
        if (entry.trigger.seasons.length > 0 && !entry.trigger.seasons.includes(seasonName)) return false;
        const tribe = entry.tribeId ? tuning.tribeNations[entry.tribeId] : undefined;
        if (tribe && tribe.length > 0 && !tribe.includes(actor.id)) return false;
        if (entry.involvesPlayer) return actor.relation >= entry.trigger.relation[0] && actor.relation <= entry.trigger.relation[1];
        return !usesTarget(entry) || targetsFor(entry, actor).length > 0;
    };

    /** 文字插值：{name} 等佔位，查不到的保留原樣 */
    const fill = (key: string, vars: Readonly<Record<string, string>>): string => worldEventText(key).replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
    const nameOf = (id: string): string => input.nationNames?.[id] ?? id;

    /** 刺殺成功後的陣亡判定：只會是諸侯名冊中的非主要武將（minor），君主與 main 永不陣亡 */
    const rollGeneralDeath = (nationId: string): string | undefined => {
        if (rng.next() >= tuning.assassinationDeathChance) return undefined;
        const roster = data.generals?.[nationId];
        if (!roster) return undefined;
        const dead = new Set(deadGenerals[nationId] ?? []);
        const protectedNames = new Set([roster.lord, ...roster.main]);
        const pool = roster.minor.filter((n) => !dead.has(n) && !protectedNames.has(n));
        const victim = pickWeighted(pool, () => 1, rng);
        if (victim === undefined) return undefined;
        deadGenerals[nationId] = [...(deadGenerals[nationId] ?? []), victim];
        return victim;
    };

    const emit = (entry: WorldEventCatalogEntry, actorId: string): void => {
        let targetId: string | undefined;
        if (entry.involvesPlayer) targetId = PLAYER;
        else if (usesTarget(entry)) {
            const actor = alive.find((n) => n.id === actorId)!;
            targetId = pickWeighted(targetsFor(entry, actor), () => 1, rng)?.id ?? PLAYER;
        }
        // 刺殺成功：可能有非主要武將陣亡，事件文字改成白話的陣亡句（只寫天下層）
        let headlineKey = entry.headlineKey;
        let headlineVars: Readonly<Record<string, string>> = { actor: nameOf(actorId) };
        let message = fill(entry.headlineKey, headlineVars);
        if (entry.kind === 'assassination' && targetId && targetId !== PLAYER) {
            const dead = rollGeneralDeath(targetId);
            if (dead) {
                headlineKey = ASSASSINATION_DEATH_KEYS[Math.floor(rng.next() * ASSASSINATION_DEATH_KEYS.length)];
                headlineVars = { name: dead };
                message = fill(headlineKey, headlineVars);
            }
        }
        const effects = entry.effects.map((e) => resolveEffect(e, actorId, targetId, tuning)).filter((e): e is WorldEventEffect => !!e);
        const playerChoices: WorldEventPlayerChoice[] = entry.playerChoices.map((c) => ({
            id: c.id, labelKey: c.labelKey, label: worldEventText(c.labelKey),
            effects: c.effects.map((e) => resolveEffect(e, actorId, targetId, tuning)).filter((e): e is WorldEventEffect => !!e),
        }));
        const regionId = input.regionOf?.(actorId);
        events.push({
            season, kind: entry.kind, source: 'ai', nationId: actorId,
            id: `ws-${season}-${events.length + 1}-${entry.id}`,
            message,
            entryId: entry.id,
            ...(entry.tribeId ? { tribeId: entry.tribeId } : {}),
            headlineKey,
            headlineVars,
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
                if (!eligible(entry, nation)) continue;
                pairs.push({ entry, actorId: nation.id, w: entry.baseWeight * entryFactor(entry, personalities[nation.id], tuning) });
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
    // 1.5) 宣戰（第二年起）：每位諸侯依好戰、野心與對玩家敵意算機率，先中者宣戰；宣戰後進冷卻
    const decl = tuning.warDeclaration;
    const lastDeclared = kindLast[WAR_DECLARATION_KEY];
    if (season >= decl.startSeason && events.length < count && (lastDeclared === undefined || season - lastDeclared > decl.cooldownSeasons)) {
        let declarer: NationState | undefined;
        for (const nation of alive) {
            const lord = personalities[nation.id];
            const axis = (a: LordAxis): number => (lord ? lord.axes[a] : tuning.defaultAxisValue);
            const chance = Math.min(decl.maxChance, Math.max(0, decl.baseChance
                + decl.aggressionWeight * (axis('aggression') - 50) / 50
                + decl.ambitionWeight * (axis('ambition') - 50) / 50
                + decl.hostilityWeight * Math.max(0, -nation.relation) / 100));
            if (rng.next() < chance) {
                declarer = nation;
                break;
            }
        }
        if (declarer) {
            const actor = declarer;
            const pool = catalog.filter((e) => e.declaration && freeToUse(e) && eligible(e, actor));
            const picked = pickWeighted(pool, (e) => e.baseWeight * entryFactor(e, personalities[actor.id], tuning), rng);
            if (picked) {
                emit(picked, actor.id);
                kindLast[WAR_DECLARATION_KEY] = season;
            }
        }
    }
    // 1.6) 美女大會（每年一季，由 beauty_show 事件帶出結果；佔一件名額）
    const beautyData = loadBeautyShowData();
    if (input.beauty && isBeautyShowSeason(season, beautyData) && events.length < count) {
        const show = drawBeautyShow({ season, ...(input.seed !== undefined ? { seed: input.seed } : {}), rivals: input.beauty.rivals, ...(input.beauty.player ? { player: input.beauty.player } : {}), data: beautyData });
        if (show) {
            const regionId = input.regionOf?.(show.nationId);
            events.push({
                season, kind: 'beauty_show', source: 'ai', nationId: show.nationId,
                id: `ws-${season}-${events.length + 1}-beauty_show_annual`,
                message: beautyShowText(beautyData.headlineKey),
                entryId: 'beauty_show_annual',
                headlineKey: beautyData.headlineKey,
                ...(show.playerEntered ? { targetNationId: PLAYER } : {}),
                ...(regionId ? { regionId } : {}),
                effects: show.effects, involvesPlayer: show.playerEntered,
                ...(show.bondOpportunity ? { bondOpportunity: show.bondOpportunity } : {}),
            });
        }
    }
    // 2) 至少 1 件涉及玩家
    if (!events.some((e) => e.involvesPlayer)) drawFrom(catalog.filter((e) => e.involvesPlayer));
    // 3) 其餘依個性權重抽
    let guard = count * 4;
    while (events.length < count && guard-- > 0) drawFrom(catalog);

    return { events, save: { lastSeason: season, kindLast, entryLast, deadGenerals } };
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
                const raw = Math.max(0, Math.round(base[key] + e.delta));
                // 與讀檔正規化同一套上限，存讀往返才會一致
                next = { ...next, resources: { ...base, [key]: key === 'intel' ? Math.min(INTEL_CAP, raw) : clampResource(key, raw) } };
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
    /** 美女大會參賽名冊（可不給） */
    readonly beauty?: WorldStageInput['beauty'];
    readonly save: WorldStageSave;
    /** 套效果前改動本季事件（假情報用） */
    revise?: (events: readonly WorldEventInput[]) => readonly WorldEventInput[];
}

export interface WorldStageSeasonOutput {
    /** 效果套用後的勢力狀態 */
    readonly nations: NationState[];
    /** 要推進季事件總線的事件 */
    readonly inputs: readonly WorldEventInput[];
    /** 更新後的存檔切片（冷卻資料） */
    readonly save: WorldStageSave;
}

/** GameSession 的單一接入點（前半）：抽事件並把效果套到勢力 */
export function runWorldStageSeason(input: WorldStageSeasonInput): WorldStageSeasonOutput {
    const regionByNation = new Map<string, string>();
    for (const [provinceId, ownerId] of Object.entries(input.mapOwners)) if (!regionByNation.has(ownerId)) regionByNation.set(ownerId, provinceId);
    /** 預覽版：?lateWorldEvents=1 才併入第 7～10 年的新事件；沒開或本季不在年份窗內，走原路徑 */
    const late = lateWorldEventsFlagged() ? lateWorldEntriesFor(input.season) : [];
    const lateData = late.length > 0 ? { ...loadWorldStageData(), catalog: [...loadWorldStageData().catalog, ...normalizeCatalog({ events: late })] } : undefined;
    const directed = directWorldStage({ season: input.season, nations: input.nations, nationNames: input.nationNames, regionOf: (id) => regionByNation.get(id), save: input.save, ...(input.beauty ? { beauty: input.beauty } : {}), ...(lateData ? { data: lateData } : {}) });
    const marriages = rollSeasonLordMarriages(input.season, input.nations, loadWorldStageData());
    const drawn = [...directed.events, ...marriages];
    const inputs = input.revise ? [...input.revise(drawn)] : drawn;
    return { nations: applyWorldEffects(input.nations, inputs.flatMap((e) => e.effects ?? [])), inputs, save: directed.save };
}

/** 每季每個存活勢力擲一次諸侯提親（PROG-2-11363）；個性取 lord-personality 的 honor／charm，名冊取 nation-generals */
export function rollSeasonLordMarriages(season: number, nations: readonly NationState[], data: WorldStageData): WorldEventInput[] {
    const out: WorldEventInput[] = [];
    for (const nation of nations) {
        if (nation.fallen) continue;
        const generals = data.generals?.[nation.id];
        const personality = data.personalities[nation.id];
        const lordName = generals?.lord ?? personality?.rulerName ?? nation.id;
        const candidates = generals ? [...generals.main, ...generals.minor] : [];
        const event = rollLordMarriageProposal({
            season,
            nationId: nation.id,
            lordName,
            axes: { honor: personality?.axes.honor, charm: personality?.axes.charm },
            relation: nation.relation,
            candidates,
            random: marriageRandomFor(season, nation.id),
        });
        if (event) out.push(event);
    }
    return out;
}

/** GameSession 的單一接入點（後半）：事件入佇列後組季度報告；存檔切片只留冷卻資料（報告含總線序號，不入檔，免得續玩後與一路玩到底不一致） */
export function finishWorldStageSeason(season: number, save: WorldStageSave, queued: readonly WorldEvent[]): { save: WorldStageSave; report: SeasonWorldReport } {
    return { save, report: buildSeasonReport(season, queued as readonly WorldStageEvent[]) };
}
