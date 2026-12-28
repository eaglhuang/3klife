// @spec-source → 諸侯決策層規格 §四
/**
 * WorldRules — 執行層：照命令單改天下（純函式，不接遊戲、不碰存檔）。腦袋出主意，改數字的只有這裡。
 * 基本經營收入沿用 rivals（接線時不要重算）；這裡只加「每座城的」糧、金、兵（exec.city*）並扣糧餉。
 * 打到玩家城的仗只記下來，結果等玩家戰場用 resolvePlayerDefense 交回。
 */
import type { LordOrder, LordOrderSheet } from './LordOrders';
import type { LordOption, LordPastOrder } from './LordSituation';
import { buildLordSituation, lordOptions } from './LordOptions';
import { lordHash, lordSheetSeed } from './LordStamp';
import { playerWarOpen, trimWarRecords } from './PlayerWarPace';
import { RULE_VER } from '../api/RuleVersion';
import {
    PLAYER_LORD_ID, citiesOf, freeTroops, roundHalfUp, isActiveWar, neighborCities, pactOf, seededRandom,
    type LordRules, type WorldLord, type WorldMapDef, type WorldState,
} from './WorldState';
import { WORLD_LIMITS, type WorldPact, type WorldWar, type WorldWarOutcome } from './WorldTruth';

export type WorldEventKind =
    | 'warDeclared' | 'battle' | 'stalemate' | 'cityCaptured' | 'warEnded' | 'aid' | 'alliance' | 'allianceBroken'
    | 'gift' | 'envoy' | 'work' | 'deserted' | 'officerCaptured' | 'officerDied' | 'succession' | 'lordFell';

/** 本季真的發生的事；演出、小報、傳聞都該讀這份 */
export interface LordWorldEvent {
    readonly season: number;
    readonly kind: WorldEventKind;
    readonly lordId: string;
    readonly targetLordId?: string;
    readonly cityId?: string;
    readonly warId?: string;
    readonly officerId?: string;
    readonly outcome?: WorldWarOutcome;
    /** 只在 warDeclared：出兵的城（宣戰當下定的；不存檔） */
    readonly fromCityId?: string;
}

/** 出兵城：宣戰當下，攻方和目的城相鄰的城裡守軍最多的那一座（同數取城 id 小的）；沒有相鄰城回 undefined */
function marchCity(d: Draft, attackerId: string, cityId: string, map: WorldMapDef): string | undefined {
    return map.roads
        .flatMap((r) => (r.from === cityId ? [r.to] : r.to === cityId ? [r.from] : []))
        .filter((id) => d.worldCities[id]?.ownerId === attackerId)
        .sort((a, b) => d.worldCities[b].garrison - d.worldCities[a].garrison || (a < b ? -1 : 1))[0];
}

export interface LordOrderResult {
    readonly lordId: string;
    readonly order: LordOrder;
    readonly outcome: 'done' | 'failed' | 'rejected';
}

export interface LordSeasonResult {
    readonly state: WorldState;
    readonly events: readonly LordWorldEvent[];
    readonly results: readonly LordOrderResult[];
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
interface Draft {
    season: number;
    lords: Record<string, Mutable<WorldLord>>;
    worldCities: Record<string, { ownerId: string; garrison: number }>;
    worldWars: Mutable<WorldWar>[];
    worldPacts: Mutable<WorldPact>[];
    worldLordPlans: Record<string, Mutable<WorldState['worldLordPlans'][string]>>;
    worldOfficers: Record<string, WorldState['worldOfficers'][string]>;
    worldRulers: Record<string, { rulerId: string; successions: number }>;
}

/** 純資料，直接整份複製 */
const draftOf = (s: WorldState): Draft => JSON.parse(JSON.stringify(s)) as Draft;
const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, roundHalfUp(n)));

function editPact(d: Draft, x: string, y: string, change: { relation?: number; grudge?: number; alliedUntil?: number; truceUntil?: number; envoy?: boolean }): void {
    const now = pactOf(d as WorldState, x, y);
    let p = d.worldPacts.find((q) => q.a === now.a && q.b === now.b);
    if (!p) { p = { ...now }; d.worldPacts.push(p); }
    if (change.relation) p.relation = clamp(p.relation + change.relation, -100, 100);
    // grudge 是 y 對 x 記的仇（x 做了壞事）
    if (change.grudge) {
        if (p.a === y) p.grudgeA = clamp(p.grudgeA + change.grudge, 0, 100);
        else p.grudgeB = clamp(p.grudgeB + change.grudge, 0, 100);
    }
    if (change.alliedUntil !== undefined) p.alliedUntil = change.alliedUntil;
    if (change.truceUntil !== undefined) p.truceUntil = change.truceUntil;
    if (change.envoy) { p.envoySeason = d.season; p.envoyCount = Math.min(99, (p.envoyCount ?? 0) + 1); }
}

function planOf(d: Draft, lordId: string): Draft['worldLordPlans'][string] {
    return d.worldLordPlans[lordId] ??= { policy: 'prepare', lastOrders: [], restUntil: 0, lastWarSeason: -1, fatigue: 0 };
}

/** 扣兵：總兵與所在位置一起扣 */
function lose(d: Draft, lordId: string, amount: number): void {
    const l = d.lords[lordId];
    if (l) l.troops = Math.max(0, l.troops - amount);
}

function endWar(d: Draft, w: Mutable<WorldWar>, outcome: WorldWarOutcome, events: LordWorldEvent[], rules: LordRules): void {
    w.outcome = outcome;
    w.endSeason = d.season;
    w.allies = [];
    for (const o of w.officerIds) if (d.worldOfficers[o]?.status === 'marching') delete d.worldOfficers[o];
    w.attackerTroops = 0;
    if (w.attackerId !== PLAYER_LORD_ID && d.lords[w.attackerId]) planOf(d, w.attackerId).restUntil = d.season + rules.war.restSeasonsAfterWar;
    events.push({ season: d.season, kind: 'warEnded', lordId: w.attackerId, targetLordId: w.defenderId, cityId: w.cityId, warId: w.warId, outcome });
}

function fall(d: Draft, lordId: string, events: LordWorldEvent[], rules: LordRules): void {
    const l = d.lords[lordId];
    if (!l || l.fallen) return;
    l.fallen = true;
    l.troops = 0;
    for (const c of Object.values(d.worldCities)) if (c.ownerId === lordId) { c.ownerId = ''; c.garrison = 0; }
    for (const w of d.worldWars) {
        if (!isActiveWar(w)) continue;
        if (w.attackerId === lordId || w.defenderId === lordId) endWar(d, w, 'lordFell', events, rules);
        else w.allies = w.allies.filter((a) => a.lordId !== lordId);
    }
    events.push({ season: d.season, kind: 'lordFell', lordId });
}

/** 君主出缺：名冊下一位在世且沒被俘的接；沒人接就滅國 */
function succeed(d: Draft, lordId: string, events: LordWorldEvent[], rules: LordRules): void {
    const l = d.lords[lordId];
    const ruler = d.worldRulers[lordId];
    if (!l || l.fallen) return;
    const next = l.officerIds.find((o) => o !== ruler?.rulerId && d.worldOfficers[o]?.status !== 'dead' && d.worldOfficers[o]?.status !== 'captive');
    if (!next) { fall(d, lordId, events, rules); return; }
    d.worldRulers[lordId] = { rulerId: next, successions: (ruler?.successions ?? 0) + 1 };
    events.push({ season: d.season, kind: 'succession', lordId, officerId: next });
}

export function applyRulerDeath(s: WorldState, lordId: string, rules: LordRules): { state: WorldState; events: LordWorldEvent[] } {
    const d = draftOf(s);
    const events: LordWorldEvent[] = [];
    const rulerId = d.worldRulers[lordId]?.rulerId;
    if (rulerId) {
        d.worldOfficers[rulerId] = { status: 'dead' };
        events.push({ season: d.season, kind: 'officerDied', lordId, officerId: rulerId });
        succeed(d, lordId, events, rules);
    }
    return { state: d as WorldState, events };
}

/** 出征武將兵敗：可能被俘或陣亡 */
function officerCasualties(d: Draft, w: WorldWar, captorId: string, random: () => number, events: LordWorldEvent[], rules: LordRules): void {
    for (const officerId of w.officerIds) {
        // 先前已陣亡或被俘的不再擲
        const status = d.worldOfficers[officerId]?.status;
        if (status === 'dead' || status === 'captive') continue;
        const roll = random();
        const dead = roll < rules.exec.deathChance;
        if (!dead && roll >= rules.exec.deathChance + rules.exec.captiveChance) continue;
        d.worldOfficers[officerId] = dead ? { status: 'dead' } : { status: 'captive', withLordId: captorId };
        events.push({ season: d.season, kind: dead ? 'officerDied' : 'officerCaptured', lordId: w.attackerId, targetLordId: captorId, officerId, warId: w.warId });
        if (d.worldRulers[w.attackerId]?.rulerId === officerId) succeed(d, w.attackerId, events, rules);
    }
}

/** 連帶投降：和剛打下的城相鄰、同一家、守軍遠少於攻方的一座城跟著歸降 */
function domino(d: Draft, w: Mutable<WorldWar>, loser: string, map: WorldMapDef, events: LordWorldEvent[], rules: LordRules): void {
    const limit = d.worldCities[w.cityId].garrison * rules.exec.dominoRatio;
    const next = neighborCities(map, [w.cityId])
        .filter((c) => d.worldCities[c]?.ownerId === loser && d.worldCities[c].garrison <= limit && !d.worldWars.some((o) => isActiveWar(o) && o.cityId === c))
        .sort((a, b) => d.worldCities[a].garrison - d.worldCities[b].garrison || (a < b ? -1 : 1))[0];
    if (!next) return;
    const city = d.worldCities[next];
    lose(d, loser, city.garrison);
    d.lords[w.attackerId].troops += city.garrison;
    city.ownerId = w.attackerId;
    events.push({ season: d.season, kind: 'cityCaptured', lordId: w.attackerId, targetLordId: loser, cityId: next, warId: w.warId });
}

function capture(d: Draft, w: Mutable<WorldWar>, events: LordWorldEvent[], rules: LordRules, map?: WorldMapDef): void {
    const city = d.worldCities[w.cityId];
    const loser = city.ownerId;
    city.ownerId = w.attackerId;
    // 守軍部分歸降
    const joined = loser === PLAYER_LORD_ID ? 0 : Math.floor(city.garrison * rules.exec.surrenderShare);
    if (joined > 0) { lose(d, loser, joined); d.lords[w.attackerId].troops += joined; }
    // 出征兵留下守城
    city.garrison = w.attackerTroops + joined;
    if (loser !== PLAYER_LORD_ID && map) domino(d, w, loser, map, events, rules);
    events.push({ season: d.season, kind: 'cityCaptured', lordId: w.attackerId, targetLordId: loser, cityId: w.cityId, warId: w.warId });
    w.attackerTroops = 0;
    endWar(d, w, 'captured', events, rules);
    if (loser !== PLAYER_LORD_ID) {
        editPact(d, w.attackerId, loser, { relation: -30, grudge: 40 });
        if (citiesOf(d as WorldState, loser).length === 0) fall(d, loser, events, rules);
    }
}

function fight(d: Draft, w: Mutable<WorldWar>, besieging: boolean, random: () => number, events: LordWorldEvent[], rules: LordRules, map: WorldMapDef): void {
    const x = rules.exec;
    const city = d.worldCities[w.cityId];
    const allied = (side: 'attacker' | 'defender'): number => w.allies.filter((a) => a.side === side).reduce((n, a) => n + a.troops, 0);
    const attack = (w.attackerTroops + allied('attacker')) * (0.8 + random() * 0.4) * (besieging ? x.besiegeBonus : 1);
    const defend = (city.garrison + allied('defender')) * (0.8 + random() * 0.4) * x.defenseBonus;
    const attackerWins = attack > defend * x.roundWinRatio;
    const defenderWins = defend > attack * x.roundWinRatio;
    const aRate = defenderWins ? x.loserLoss : x.winnerLoss;
    const dRate = attackerWins ? x.loserLoss : x.winnerLoss;

    let attackerLoss = roundHalfUp(w.attackerTroops * aRate);
    w.attackerTroops -= attackerLoss;
    lose(d, w.attackerId, attackerLoss);
    let defenderLoss = roundHalfUp(city.garrison * dRate);
    city.garrison -= defenderLoss;
    lose(d, w.defenderId, defenderLoss);
    w.allies = w.allies.map((a) => {
        const n = roundHalfUp(a.troops * (a.side === 'attacker' ? aRate : dRate));
        lose(d, a.lordId, n);
        if (a.side === 'attacker') attackerLoss += n; else defenderLoss += n;
        return { ...a, troops: a.troops - n };
    });
    w.rounds = [...w.rounds, { season: d.season, attackerLoss, defenderLoss }].slice(-WORLD_LIMITS.maxRounds);
    events.push({ season: d.season, kind: attackerWins || defenderWins ? 'battle' : 'stalemate', lordId: w.attackerId, targetLordId: w.defenderId, cityId: w.cityId, warId: w.warId });

    if (attackerWins && city.garrison + allied('defender') < w.attackerTroops * x.captureShare) { capture(d, w, events, rules, map); return; }
    if (w.attackerTroops < x.minWarTroops) {
        officerCasualties(d, w, w.defenderId, random, events, rules);
        if (isActiveWar(w)) endWar(d, w, 'repelled', events, rules);
    }
}

/** 一條命令；回傳成敗。呼叫前已核對過可選清單與用量 */
function apply(d: Draft, lordId: string, order: LordOrder, option: LordOption, amount: number, besieged: Set<string>, events: LordWorldEvent[], rules: LordRules): 'done' | 'failed' {
    const x = rules.exec;
    const lord = d.lords[lordId];
    const war = order.warId ? d.worldWars.find((w) => w.warId === order.warId) : undefined;
    const city = order.targetCityId ? d.worldCities[order.targetCityId] : undefined;
    const target = order.targetLordId;
    const event = (kind: WorldEventKind, extra: Partial<LordWorldEvent> = {}): void => {
        events.push({ season: d.season, kind, lordId, targetLordId: target, cityId: order.targetCityId, warId: order.warId, officerId: order.officerId, ...extra });
    };
    switch (order.kind) {
        case 'declareWar': {
            const food = Math.ceil(amount * x.foodPerTroop);
            if (amount < x.minWarTroops || lord.food < food || !city || !target) return 'failed';
            // 打玩家的節奏（第一年、交情次數、不連兩季）：執行時再核一次，同季兩筆也擋得住
            if (target === PLAYER_LORD_ID && !playerWarOpen({ lordId, season: d.season, relation: lord.playerRelation, allied: lord.playerAllied === true, wars: d.worldWars })) return 'failed';
            lord.food -= food;
            const warId = `war-${d.season}-${lordId}-${order.targetCityId}`;
            d.worldWars.push({
                warId, attackerId: lordId, defenderId: target, cityId: order.targetCityId!, startSeason: d.season,
                attackerTroops: amount, officerIds: order.officerId ? [order.officerId] : [], allies: [], rounds: [],
            });
            if (order.officerId) d.worldOfficers[order.officerId] = { status: 'marching' };
            const plan = planOf(d, lordId);
            plan.lastWarSeason = d.season;
            plan.fatigue = clamp(plan.fatigue + x.fatiguePerWar, 0, 100);
            if (target !== PLAYER_LORD_ID) editPact(d, lordId, target, { relation: -30, grudge: 20 });
            event('warDeclared', { warId });
            return 'done';
        }
        case 'reinforce': {
            const food = Math.ceil(amount * x.foodPerTroop);
            if (!war || !isActiveWar(war) || lord.food < food) return 'failed';
            lord.food -= food;
            if (war.attackerId === lordId) war.attackerTroops += amount;
            else d.worldCities[war.cityId].garrison += amount;
            return 'done';
        }
        case 'besiege': {
            const food = Math.ceil((war?.attackerTroops ?? 0) * x.foodPerTroop);
            if (!war || !isActiveWar(war) || lord.food < food) return 'failed';
            lord.food -= food;
            besieged.add(war.warId);
            return 'done';
        }
        case 'retreat':
            if (!war || !isActiveWar(war)) return 'failed';
            endWar(d, war, 'withdrawn', events, rules);
            return 'done';
        case 'peace': {
            if (!war || !isActiveWar(war) || !target) return 'failed';
            // 打僵了（兩季以上）或對方兵比我少才肯談
            if (war.rounds.length < 2 && (d.lords[target]?.troops ?? 0) >= lord.troops) return 'failed';
            endWar(d, war, 'peace', events, rules);
            editPact(d, lordId, target, { relation: 20, truceUntil: d.season + x.truceSeasons });
            return 'done';
        }
        case 'askAid': {
            if (!war || !isActiveWar(war) || !target) return 'failed';
            const troops = Math.floor(freeTroops(d as WorldState, target) * x.aidShare);
            if (troops < x.minWarTroops || war.allies.length >= WORLD_LIMITS.warAllies) return 'failed';
            war.allies = [...war.allies, { lordId: target, side: war.attackerId === lordId ? 'attacker' : 'defender', troops }];
            event('aid');
            return 'done';
        }
        case 'recruit':
            lord.gold -= Math.ceil(amount * x.goldPerTroop);
            lord.troops += amount;
            return 'done';
        case 'stockpile':
            lord.gold -= amount;
            lord.food += Math.floor(amount * x.foodPerGold);
            return 'done';
        case 'garrison':
            if (!city || city.ownerId !== lordId) return 'failed';
            city.garrison += amount;
            return 'done';
        case 'gift':
            if (!target) return 'failed';
            lord.gold -= amount;
            d.lords[target].gold += amount;
            editPact(d, lordId, target, { relation: Math.min(20, amount / 100) });
            event('gift');
            return 'done';
        case 'alliance':
            if (!target || pactOf(d as WorldState, lordId, target).relation < x.allyRelation) return 'failed';
            editPact(d, lordId, target, { alliedUntil: d.season + x.allySeasons });
            event('alliance');
            return 'done';
        case 'breakAlliance':
            if (!target) return 'failed';
            editPact(d, lordId, target, { alliedUntil: 0, relation: -30, grudge: 30 });
            event('allianceBroken');
            return 'done';
        case 'secretEnvoy':
            if (!target || !order.officerId) return 'failed';
            d.worldOfficers[order.officerId] = { status: 'envoy', withLordId: target, untilSeason: d.season + 1 };
            // 越常派越不稀罕
            editPact(d, lordId, target, { relation: Math.max(1, Math.floor(x.envoyRelation / ((pactOf(d as WorldState, lordId, target).envoyCount ?? 0) + 1))), envoy: true });
            event('envoy');
            return 'done';
        default: {
            // 內政與求才：花錢、留下事件；練兵與安民另外消疲勞。招到誰由接線時的既有招募決定
            lord.gold -= option.cost.gold ?? 0;
            if (order.kind === 'reclaim') lord.food += x.reclaimFood;
            if (order.kind === 'drill' || order.kind === 'pacify') {
                const plan = planOf(d, lordId);
                plan.fatigue = clamp(plan.fatigue - x.fatigueRecover, 0, 100);
            }
            event('work');
            return 'done';
        }
    }
}

const AMOUNT_KINDS: readonly string[] = ['declareWar', 'reinforce', 'recruit', 'stockpile', 'garrison', 'gift'];

/** 核對命令單：清單裡沒有、對不上、超量、同一條或同一人用兩次，一律退回 */
function check(order: LordOrder, option: LordOption | undefined, used: Set<string>): option is LordOption {
    if (!option || used.has(option.optionId) || option.kind !== order.kind || option.warId !== order.warId) return false;
    if (option.targetCityId !== order.targetCityId || option.targetLordId !== order.targetLordId) return false;
    if (order.officerId !== undefined && (!option.officerIds.includes(order.officerId) || used.has(order.officerId))) return false;
    if (order.officerId === undefined && option.officerIds.length > 0) return false;
    if (!AMOUNT_KINDS.includes(order.kind)) return true;
    return order.amount !== undefined && Number.isInteger(order.amount) && order.amount > 0 && order.amount <= (option.maxAmount ?? 0);
}

export function runLordSeason(input: WorldState, sheets: readonly LordOrderSheet[], map: WorldMapDef, rules: LordRules, seed: number,
    /** 個別諸侯用不同規則驗令（坐大中的霸主）；不給＝全員同一套 */
    rulesFor?: (lordId: string) => LordRules,
    /** 打玩家的圍城滿期時要不要丟城；不給＝一律收兵 */
    playerLoses?: (war: WorldWar, state: WorldState) => boolean): LordSeasonResult {
    const random = seasonRandom(seed, input.season);
    const d = draftOf(input);
    const state = d as WorldState;
    const events: LordWorldEvent[] = [];
    const results: LordOrderResult[] = [];
    const besieged = new Set<string>();

    const byLord = new Map<string, LordOrderSheet>();
    for (const sheet of sheets) {
        const lord = d.lords[sheet.lordId];
        if (lord && !lord.fallen && sheet.season === d.season && !byLord.has(sheet.lordId)) byLord.set(sheet.lordId, sheet);
    }
    for (const lordId of turnOrder(Array.from(byLord.keys()), random)) {
        // 排前面的可能已經把這一家滅了
        if (!d.lords[lordId].fallen) applySheet(d, byLord.get(lordId)!, map, rulesFor?.(lordId) ?? rules, besieged, events, results);
    }

    // 出兵城在開打前定下：這時各城的主人還是宣戰當下的樣子
    events.forEach((e, i) => {
        if (e.kind !== 'warDeclared' || !e.cityId) return;
        const fromCityId = marchCity(d, e.lordId, e.cityId, map);
        if (fromCityId) events[i] = { ...e, fromCityId };
    });

    for (const w of d.worldWars) {
        if (!isActiveWar(w)) continue;
        if (d.season - w.startSeason >= rules.exec.maxWarSeasons) {
            if (w.defenderId === PLAYER_LORD_ID && playerLoses?.(w, state)) capture(d, w, events, rules);
            else endWar(d, w, 'withdrawn', events, rules);
            continue;
        }
        if (w.defenderId === PLAYER_LORD_ID) continue;
        // 城中途換了主人（別的仗或玩家打下）就收兵
        if (d.worldCities[w.cityId]?.ownerId !== w.defenderId) { endWar(d, w, 'withdrawn', events, rules); continue; }
        fight(d, w, besieged.has(w.warId), random, events, rules, map);
    }

    // 邊界摩擦：相鄰又沒結盟的兩家慢慢交惡，越好鬥掉得越快
    for (const a of Object.values(d.lords)) {
        if (a.fallen) continue;
        const near = new Set(neighborCities(map, citiesOf(state, a.id)).map((c) => d.worldCities[c]?.ownerId));
        for (const b of Object.values(d.lords)) {
            if (b.id <= a.id || b.fallen || !near.has(b.id) || pactOf(state, a.id, b.id).alliedUntil > d.season) continue;
            const heat = (a.personality.aggression ?? 50) + (b.personality.aggression ?? 50);
            editPact(d, a.id, b.id, { relation: -Math.floor(heat / rules.exec.borderFriction) });
        }
        const plan = planOf(d, a.id);
        if (!d.worldWars.some((w) => isActiveWar(w) && w.attackerId === a.id)) plan.fatigue = clamp(plan.fatigue - rules.exec.fatigueRecover, 0, 100);
    }

    d.worldWars = trimWarRecords(d.worldWars, WORLD_LIMITS.wars, d.season);
    collectCities(d, rules);
    payUpkeep(d, events, rules);
    recallGarrisons(d, rules);
    d.season += 1;
    // 到期的人在下一季組局勢單前就回來
    for (const [officerId, o] of Object.entries(d.worldOfficers)) {
        if (o.untilSeason !== undefined && o.untilSeason <= d.season) delete d.worldOfficers[officerId];
    }
    return { state, events, results };
}

/** 本季出手順序：先照 id 排好再用種子洗，跟命令單交來的先後無關 */
function turnOrder(lordIds: readonly string[], random: () => number): string[] {
    const queue = [...lordIds].sort();
    for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    return queue;
}

/** 照一張命令單改草稿 */
function applySheet(d: Draft, sheet: LordOrderSheet, map: WorldMapDef, rules: LordRules, besieged: Set<string>, events: LordWorldEvent[], results: LordOrderResult[]): void {
    const used = new Set<string>();
    const done: LordPastOrder[] = [];
    sheet.orders.forEach((order, i) => {
        // 前一條花掉的錢糧兵，下一條的可選清單會反映出來
        const option = i < rules.maxOrders ? lordOptions(d as WorldState, sheet.lordId, map, rules).find((o) => o.optionId === order.optionId) : undefined;
        let outcome: LordOrderResult['outcome'] = 'rejected';
        if (check(order, option, used)) {
            used.add(order.optionId);
            if (order.officerId) used.add(order.officerId);
            outcome = apply(d, sheet.lordId, order, option, order.amount ?? 0, besieged, events, rules);
        }
        results.push({ lordId: sheet.lordId, order, outcome });
        if (i < rules.maxOrders) done.push({ kind: order.kind, targetLordId: order.targetLordId, targetCityId: order.targetCityId, outcome });
    });
    const plan = planOf(d, sheet.lordId);
    plan.policy = sheet.policy;
    plan.lastOrders = done;
}

const seasonRandom = (seed: number, season: number): (() => number) => seededRandom(seed * 2654435761 + season);

/**
 * 同步的本機腦用：照本季出手順序一家一家想，後面的看得到前面佔掉了什麼，不會搶同一件事被退。
 * 交回的命令單再用同一個 seed 丟給 runLordSeason。遠端腦同時作答，撞到的仍由執行層退回。
 */
export function planLordSeason(input: WorldState, decide: (s: WorldState, lordId: string) => LordOrderSheet, map: WorldMapDef, rules: LordRules, seed: number,
    rulesFor?: (lordId: string) => LordRules): LordOrderSheet[] {
    const d = draftOf(input);
    const ids = Object.values(d.lords).filter((l) => !l.fallen).map((l) => l.id);
    return turnOrder(ids, seasonRandom(seed, input.season)).map((lordId) => {
        const situation = buildLordSituation(d as WorldState, lordId, map, rulesFor?.(lordId) ?? rules);
        const sheet: LordOrderSheet = {
            ...decide(d as WorldState, lordId),
            stamp: { situationHash: lordHash(JSON.stringify(situation)), situationVersion: situation.version, rulesVersion: RULE_VER, seed: lordSheetSeed(seed, input.season, lordId) },
        };
        applySheet(d, sheet, map, rulesFor?.(lordId) ?? rules, new Set<string>(), [], []);
        return sheet;
    });
}

/** 每座城每季出糧、金、兵：地盤大的養得起更多兵 */
function collectCities(d: Draft, rules: LordRules): void {
    const x = rules.exec;
    for (const l of Object.values(d.lords)) {
        if (l.fallen) continue;
        const n = citiesOf(d as WorldState, l.id).length;
        l.food += n * x.cityFood;
        l.gold += n * x.cityGold;
        // 養得起才徵得到：徵到本季糧夠吃的兵數為止
        const fed = x.upkeepFood > 0 ? Math.floor(l.food / x.upkeepFood) : Infinity;
        l.troops += Math.max(0, Math.min(n * x.cityTroops, fed - l.troops));
    }
}

/** 每季吃糧；不夠的部分有人逃散：先走閒兵，再走守軍（出征中的不散） */
function payUpkeep(d: Draft, events: LordWorldEvent[], rules: LordRules): void {
    const x = rules.exec;
    for (const l of Object.values(d.lords)) {
        if (l.fallen) continue;
        const need = Math.ceil(l.troops * x.upkeepFood);
        if (l.food >= need) { l.food -= need; continue; }
        const short = need - l.food;
        l.food = 0;
        // 一季最多走掉 desertCap 成，缺一點糧不會整軍散掉
        let left = Math.min(Math.floor((short / x.upkeepFood) * x.desertShare), Math.floor(l.troops * x.desertCap));
        const idle = Math.min(left, freeTroops(d as WorldState, l.id));
        lose(d, l.id, idle);
        left -= idle;
        for (const cityId of citiesOf(d as WorldState, l.id)) {
            const n = Math.min(left, d.worldCities[cityId].garrison);
            d.worldCities[cityId].garrison -= n;
            lose(d, l.id, n);
            left -= n;
        }
        events.push({ season: d.season, kind: 'deserted', lordId: l.id });
    }
}

/** 沒在打仗的城，守軍最多佔總兵的 garrisonShare（平均分到各城），多的歸隊，免得兵只進不出 */
function recallGarrisons(d: Draft, rules: LordRules): void {
    for (const l of Object.values(d.lords)) {
        const cities = citiesOf(d as WorldState, l.id);
        if (l.fallen || cities.length === 0) continue;
        const cap = Math.floor((l.troops * rules.exec.garrisonShare) / cities.length);
        for (const cityId of cities) {
            if (d.worldWars.some((w) => isActiveWar(w) && w.cityId === cityId)) continue;
            d.worldCities[cityId].garrison = Math.min(d.worldCities[cityId].garrison, cap);
        }
    }
}

/** 打到玩家城的仗：玩家戰場打完交回雙方戰損；攻方戰損按出兵比例分給盟軍 */
export function resolvePlayerDefense(s: WorldState, warId: string, playerWon: boolean, attackerLoss: number, rules: LordRules, defenderLoss = 0, keepCity = false): { state: WorldState; events: LordWorldEvent[] } {
    const d = draftOf(s);
    const events: LordWorldEvent[] = [];
    const w = d.worldWars.find((q) => q.warId === warId);
    // 城已經不在玩家手上（另一筆仗先打下了）：這筆收兵，不再結算
    if (w && isActiveWar(w) && w.defenderId === PLAYER_LORD_ID && d.worldCities[w.cityId]?.ownerId !== PLAYER_LORD_ID) endWar(d, w, 'withdrawn', events, rules);
    else if (w && isActiveWar(w) && w.defenderId === PLAYER_LORD_ID) {
        const total = w.attackerTroops + w.allies.reduce((n, a) => n + a.troops, 0);
        const rate = total > 0 ? Math.min(1, Math.max(0, attackerLoss) / total) : 0;
        let lost = roundHalfUp(w.attackerTroops * rate);
        w.attackerTroops -= lost;
        lose(d, w.attackerId, lost);
        w.allies = w.allies.map((a) => {
            const n = roundHalfUp(a.troops * rate);
            lose(d, a.lordId, n);
            lost += n;
            return { ...a, troops: a.troops - n };
        });
        w.rounds = [...w.rounds, { season: d.season, attackerLoss: lost, defenderLoss: Math.max(0, roundHalfUp(defenderLoss)) }].slice(-WORLD_LIMITS.maxRounds);
        events.push({ season: d.season, kind: 'battle', lordId: w.attackerId, targetLordId: PLAYER_LORD_ID, cityId: w.cityId, warId });
        if (playerWon) endWar(d, w, 'repelled', events, rules);
        // 守方保城（使用者 12/27：守城戰輸了不丟城）：攻方掠完收兵
        else if (keepCity) endWar(d, w, 'withdrawn', events, rules);
        else capture(d, w, events, rules);
    }
    return { state: d as WorldState, events };
}

/** 玩家出征打一座城：打贏城歸玩家（雙方數值一起改） */
export function resolvePlayerAttack(s: WorldState, cityId: string, playerWon: boolean, defenderLoss: number, rules: LordRules): { state: WorldState; events: LordWorldEvent[] } {
    const d = draftOf(s);
    const events: LordWorldEvent[] = [];
    const city = d.worldCities[cityId];
    const loser = city?.ownerId;
    if (city && loser && loser !== PLAYER_LORD_ID) {
        // 只折得到守軍和沒派出去的兵；出征中的不算在這場
        const n = Math.min(city.garrison + freeTroops(d as WorldState, loser), Math.max(0, roundHalfUp(defenderLoss)));
        const fromGarrison = Math.min(city.garrison, n);
        city.garrison -= fromGarrison;
        lose(d, loser, n);
        if (playerWon) {
            city.ownerId = PLAYER_LORD_ID;
            city.garrison = 0;
            events.push({ season: d.season, kind: 'cityCaptured', lordId: PLAYER_LORD_ID, targetLordId: loser, cityId });
            for (const w of d.worldWars) if (isActiveWar(w) && w.cityId === cityId) endWar(d, w, 'withdrawn', events, rules);
            if (citiesOf(d as WorldState, loser).length === 0) fall(d, loser, events, rules);
        }
    }
    return { state: d as WorldState, events };
}
