// @spec-source → 諸侯決策層規格 §二、§四
/**
 * LordOptions — 執行層算「這一家這季做得到什麼」，並組成局勢單（純函式）。
 * 宣戰條件全在這裡擋：腦袋只能從清單挑，挑不到就打不了。
 */
import {
    LORD_PERSONALITY_KEYS, LORD_SHEET_VERSION, LORD_STRENGTH_KEYS,
    type LordGrade, type LordGraded, type LordNeighborView, type LordOption, type LordSituation,
} from './LordSituation';
import {
    PLAYER_LORD_ID, citiesOf, freeTroops, roundHalfUp, grudgeOf, isActiveWar, neighborCities, officerFree, pactOf,
    type LordRules, type WorldMapDef, type WorldState,
} from './WorldState';

export function gradeOf(value: number | null, cuts: readonly number[]): LordGraded {
    if (value === null) return { value: null, level: null };
    return { value, level: (1 + cuts.filter((c) => value >= c).length) as LordGrade };
}

export function lordOptions(s: WorldState, lordId: string, map: WorldMapDef, rules: LordRules): LordOption[] {
    const lord = s.lords[lordId];
    if (!lord || lord.fallen) return [];
    const x = rules.exec;
    const out: LordOption[] = [];
    const cities = citiesOf(s, lordId);
    const free = freeTroops(s, lordId);
    const officers = lord.officerIds.filter((o) => officerFree(s, o));
    const plan = s.worldLordPlans[lordId];
    const fatigue = plan?.fatigue ?? 0;
    const active = s.worldWars.filter(isActiveWar);
    const home = cities[0];
    const push = (o: Omit<LordOption, 'optionId' | 'officerIds'> & { officerIds?: readonly string[] }): void => {
        const key = o.warId ?? o.targetCityId ?? o.targetLordId ?? 'home';
        out.push({ officerIds: [], ...o, optionId: `${o.kind}:${key}${o.kind === 'askAid' ? `:${o.targetLordId}` : ''}` });
    };

    if (home && officers.length > 0 && lord.gold >= x.workGoldCost) {
        for (const kind of ['reclaim', 'fortify', 'pacify', 'drill', 'seekTalent'] as const) {
            push({ kind, targetCityId: home, officerIds: officers, cost: { gold: x.workGoldCost } });
        }
    }
    const recruitMax = Math.floor(lord.gold / x.goldPerTroop);
    if (home && recruitMax >= 100) push({ kind: 'recruit', targetCityId: home, maxAmount: recruitMax, cost: { gold: Math.ceil(recruitMax * x.goldPerTroop) } });
    if (lord.gold >= 100) push({ kind: 'stockpile', maxAmount: lord.gold, cost: { gold: lord.gold } });
    if (free >= 100) for (const c of cities) push({ kind: 'garrison', targetCityId: c, maxAmount: free, cost: {} });

    for (const w of active) {
        const attacking = w.attackerId === lordId;
        if (!attacking && w.defenderId !== lordId) continue;
        const enemy = attacking ? w.defenderId : w.attackerId;
        const base = { targetCityId: w.cityId, targetLordId: enemy, warId: w.warId };
        const food = Math.ceil(free * x.foodPerTroop);
        if (free >= 100 && lord.food >= food) push({ ...base, kind: 'reinforce', maxAmount: free, cost: { food, troops: free } });
        if (attacking) {
            push({ ...base, kind: 'retreat', cost: {} });
            // 打玩家城的仗由玩家戰場決定，圍城沒有作用
            if (enemy !== PLAYER_LORD_ID && lord.food >= Math.ceil(w.attackerTroops * x.foodPerTroop)) push({ ...base, kind: 'besiege', cost: { food: Math.ceil(w.attackerTroops * x.foodPerTroop) } });
        }
        if (enemy !== PLAYER_LORD_ID) push({ ...base, kind: 'peace', cost: {} });
        for (const ally of Object.values(s.lords)) {
            if (ally.id === lordId || ally.id === enemy || ally.fallen) continue;
            if (pactOf(s, lordId, ally.id).alliedUntil <= s.season) continue;
            if (w.allies.some((a) => a.lordId === ally.id) || freeTroops(s, ally.id) * x.aidShare < x.minWarTroops) continue;
            push({ ...base, kind: 'askAid', targetLordId: ally.id, cost: {} });
        }
    }

    const border = neighborCities(map, cities);
    for (const other of Object.values(s.lords)) {
        if (other.id === lordId || other.fallen) continue;
        const pact = pactOf(s, lordId, other.id);
        const near = border.some((c) => s.worldCities[c]?.ownerId === other.id);
        if (!near && pact.alliedUntil <= s.season) continue;
        if (lord.gold >= 200) push({ kind: 'gift', targetLordId: other.id, maxAmount: Math.floor(lord.gold / 2), cost: { gold: Math.floor(lord.gold / 2) } });
        // 世仇不收密使；兩家之間剛派過（不論哪一邊）就先停，免得你來我往把摩擦抵光
        const hostile = pact.relation <= x.envoyMinRelation || grudgeOf(s, lordId, other.id) >= x.envoyMaxGrudge || grudgeOf(s, other.id, lordId) >= x.envoyMaxGrudge;
        const envoyedTo = (from: string, to: string): boolean => s.worldLordPlans[from]?.lastOrders.some((o) => o.kind === 'secretEnvoy' && o.targetLordId === to) ?? false;
        const justSent = envoyedTo(lordId, other.id) || envoyedTo(other.id, lordId);
        if (officers.length > 0 && !hostile && !justSent) push({ kind: 'secretEnvoy', targetLordId: other.id, officerIds: officers, cost: {} });
        if (pact.alliedUntil > s.season) push({ kind: 'breakAlliance', targetLordId: other.id, cost: {} });
        else if (pact.relation >= x.allyRelation) push({ kind: 'alliance', targetLordId: other.id, cost: {} });
    }

    const war = rules.war;
    const rested = s.season >= (plan?.restUntil ?? 0)
        && (plan === undefined || plan.lastWarSeason < 0 || s.season - plan.lastWarSeason >= rules.pace.minSeasons);
    const foodNeed = Math.ceil(free * x.foodPerTroop);
    if (rested && fatigue <= war.maxFatigue && active.length < war.maxSimultaneousWars && officers.length > 0
        && free >= x.minWarTroops && lord.food >= foodNeed * war.minFoodSeasons) {
        for (const cityId of border) {
            const city = s.worldCities[cityId];
            if (!city || city.ownerId === '' || city.ownerId === lordId || active.some((w) => w.cityId === cityId)) continue;
            const foe = city.ownerId;
            const isPlayer = foe === PLAYER_LORD_ID;
            if (!isPlayer) {
                const pact = pactOf(s, lordId, foe);
                if (pact.alliedUntil > s.season || pact.truceUntil > s.season) continue;
            }
            const cause = isPlayer ? lord.playerRelation <= -30 : pactOf(s, lordId, foe).relation <= -30 || grudgeOf(s, lordId, foe) >= 40;
            if (war.needJustCause && !cause) continue;
            if (free < city.garrison * war.minTroopRatio) continue;
            push({ kind: 'declareWar', targetCityId: cityId, targetLordId: foe, officerIds: officers, maxAmount: free, cost: { food: foodNeed, troops: free } });
        }
    }
    return out;
}

export function buildLordSituation(s: WorldState, lordId: string, map: WorldMapDef, rules: LordRules): LordSituation {
    const lord = s.lords[lordId];
    const cities = citiesOf(s, lordId);
    const plan = s.worldLordPlans[lordId];
    const active = s.worldWars.filter(isActiveWar);
    const personality = {} as Record<string, LordGraded>;
    for (const k of LORD_PERSONALITY_KEYS) personality[k] = gradeOf(lord.personality[k] ?? null, rules.gradeCuts.personality);
    const values: Record<string, number | null> = {
        gold: lord.gold, food: lord.food, troops: lord.troops, morale: null, order: null,
        cities: cities.length, officers: lord.officerIds.length, fatigue: plan?.fatigue ?? 0,
    };
    const strength = {} as Record<string, LordGraded>;
    for (const k of LORD_STRENGTH_KEYS) strength[k] = gradeOf(values[k], rules.gradeCuts[k]);

    const border = neighborCities(map, cities);
    const neighbors: LordNeighborView[] = [];
    for (const id of Array.from(new Set(border.map((c) => s.worldCities[c]?.ownerId ?? ''))).sort()) {
        if (id === '' || id === lordId) continue;
        const isPlayer = id === PLAYER_LORD_ID;
        const pact = isPlayer ? null : pactOf(s, lordId, id);
        const theirs = isPlayer ? 0 : s.lords[id]?.troops ?? 0;
        neighbors.push({
            lordId: id,
            relation: pact ? pact.relation : lord.playerRelation,
            troopRatio: theirs > 0 ? roundHalfUp((lord.troops / theirs) * 100) / 100 : null,
            allied: !!pact && pact.alliedUntil > s.season,
            atWarWithMe: active.some((w) => (w.attackerId === lordId && w.defenderId === id) || (w.attackerId === id && w.defenderId === lordId)),
            busyElsewhere: active.some((w) => (w.attackerId === id && w.defenderId !== lordId) || (w.defenderId === id && w.attackerId !== lordId)),
            grudge: isPlayer ? 0 : grudgeOf(s, lordId, id),
            borderCityIds: border.filter((c) => s.worldCities[c]?.ownerId === id),
        });
    }

    const bucketKey = [
        ...LORD_PERSONALITY_KEYS.map((k) => personality[k].level ?? 0),
        ...LORD_STRENGTH_KEYS.map((k) => strength[k].level ?? 0),
        active.some((w) => w.defenderId === lordId) ? 'D' : '-',
        active.some((w) => w.attackerId === lordId) ? 'A' : '-',
    ].join('');

    return {
        version: LORD_SHEET_VERSION,
        season: s.season,
        year: Math.floor(s.season / 4) + 1,
        seasonOfYear: ((s.season % 4) + 1) as 1 | 2 | 3 | 4,
        lordId,
        bucketKey,
        personality: personality as LordSituation['personality'],
        strength: strength as LordSituation['strength'],
        cities: cities.map((cityId, i) => ({
            cityId, isHome: i === 0, garrison: s.worldCities[cityId].garrison,
            besieged: active.some((w) => w.cityId === cityId),
        })),
        neighbors,
        wars: active.filter((w) => w.attackerId === lordId || w.defenderId === lordId || w.allies.some((a) => a.lordId === lordId)).map((w) => {
            const ally = w.allies.find((a) => a.lordId === lordId);
            const attackSide = w.attackerId === lordId || ally?.side === 'attacker';
            return {
                warId: w.warId,
                role: w.attackerId === lordId ? 'attacker' as const : w.defenderId === lordId ? 'defender' as const : 'ally' as const,
                enemyLordId: attackSide ? w.defenderId : w.attackerId,
                cityId: w.cityId,
                sinceSeason: w.startSeason,
                ownTroops: w.attackerId === lordId ? w.attackerTroops : w.defenderId === lordId ? s.worldCities[w.cityId]?.garrison ?? 0 : ally?.troops ?? 0,
                // 守軍多少看不到
                enemyTroops: attackSide ? null : w.attackerTroops,
            };
        }),
        envoys: lord.officerIds.filter((o) => s.worldOfficers[o]?.status === 'envoy').map((o) => ({
            officerId: o, toLordId: s.worldOfficers[o].withLordId ?? '', returnSeason: s.worldOfficers[o].untilSeason ?? s.season,
        })),
        lastOrders: plan?.lastOrders ?? [],
        world: { weather: null, harvest: null, disasters: [], events: [] },
        options: lordOptions(s, lordId, map, rules),
    };
}
