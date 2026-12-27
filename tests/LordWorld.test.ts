/**
 * LordWorld.test.ts — 執行層、規則腦、測試假腦：跨季、退兵、僵持、城主轉移、戰果記雙方、君主繼承；十年連跑不壞帳
 */
import { assert, TestSuite } from './TestRunner';
import rulesJson from '../assets/resources/data/lord-brain.v1.json';
import personality from '../assets/resources/data/world-stage/lord-personality.json';
import owners from '../assets/resources/data/world-city-start-owner.v1.json';
import geo from '../assets/resources/data/world-geo.v1.json';
import rosters from '../assets/resources/data/rival-rosters.json';
import { buildLordSituation, lordOptions } from '../assets/scripts/shared/lords/LordOptions';
import type { LordOrder, LordOrderSheet } from '../assets/scripts/shared/lords/LordOrders';
import { decideLordOrders } from '../assets/scripts/shared/lords/RuleBrain';
import { createTestBrain } from '../assets/scripts/shared/lords/TestBrain';
import { applyRulerDeath, planLordSeason, resolvePlayerAttack, resolvePlayerDefense, runLordSeason } from '../assets/scripts/shared/lords/WorldRules';
import { citiesOf, freeTroops, isActiveWar, pactOf, seededRandom, type LordRules, type WorldLord, type WorldState } from '../assets/scripts/shared/lords/WorldState';
import { WORLD_LIMITS } from '../assets/scripts/shared/lords/WorldTruth';

const DATA = rulesJson as unknown as LordRules;
/** 行為測試用固定數值，調資料檔不會弄紅；長跑測試吃正式資料（DATA） */
const rules: LordRules = {
    ...DATA,
    war: { ...DATA.war, minFoodSeasons: 3, minTroopRatio: 1.3, restSeasonsAfterWar: 3, maxSimultaneousWars: 3 },
    pace: { ...DATA.pace, minSeasons: 4, boldMinSeasons: 2 },
    exec: { ...DATA.exec, defenseBonus: 1.2, roundWinRatio: 1.15, winnerLoss: 0.1, captureShare: 0.5, maxWarSeasons: 4, goldPerTroop: 0.5, allyRelation: 30, truceSeasons: 4, borderFriction: 50, fatiguePerWar: 20, upkeepFood: 0.06, desertShare: 0.5, desertCap: 1, cityTroops: 0, cityFood: 0, cityGold: 0, garrisonShare: 1 },
};
const MAP = { roads: geo.roads };
const LINE = { roads: [{ from: 'a1', to: 'b1' }] };

function lord(id: string, over: Partial<WorldLord> = {}): WorldLord {
    return { id, troops: 10000, gold: 5000, food: 5000, officerIds: [`${id}-1`, `${id}-2`], fallen: false, playerRelation: 0, personality: {}, ...over };
}

/** 兩家各一城相鄰，a 對 b 有仇 */
function duel(garrisonB: number, over: Partial<WorldState> = {}): WorldState {
    return {
        season: 8,
        lords: { a: lord('a'), b: lord('b') },
        worldCities: { a1: { ownerId: 'a', garrison: 0 }, b1: { ownerId: 'b', garrison: garrisonB } },
        worldWars: [], worldPacts: [{ a: 'a', b: 'b', relation: -60, alliedUntil: 0, truceUntil: 0, grudgeA: 50, grudgeB: 0 }],
        worldLordPlans: {}, worldOfficers: {},
        worldRulers: { a: { rulerId: 'a-1', successions: 0 }, b: { rulerId: 'b-1', successions: 0 } },
        ...over,
    };
}

function sheet(s: WorldState, lordId: string, orders: LordOrder[]): LordOrderSheet {
    return { version: 1, season: s.season, lordId, policy: 'expand', orders, source: { brain: 'test', version: 't' } };
}

function order(s: WorldState, lordId: string, kind: string, amount?: number): LordOrder {
    const o = lordOptions(s, lordId, LINE, rules).find((x) => x.kind === kind);
    assert.isTrue(!!o, `${lordId} 沒有 ${kind}`);
    return { optionId: o!.optionId, kind: o!.kind as LordOrder['kind'], officerId: o!.officerIds[0], targetLordId: o!.targetLordId, targetCityId: o!.targetCityId, warId: o!.warId, amount, reason: 'opening' };
}

const declare = (s: WorldState, troops: number): WorldState => runLordSeason(s, [sheet(s, 'a', [order(s, 'a', 'declareWar', troops)])], LINE, rules, 1).state;

/** 開局表當起點的十四家 */
function opening(): WorldState {
    const profiles = personality.nations as unknown as Record<string, { personality: Record<string, number>; warAnyway?: boolean }>;
    const roster = rosters.nations as unknown as Record<string, { generals: string[] }>;
    const cities: Record<string, { ownerId: string; garrison: number }> = {};
    for (const group of Object.values(owners.cities as Record<string, Record<string, string>>)) {
        for (const [city, ownerId] of Object.entries(group)) cities[city] = { ownerId: roster[ownerId] ? ownerId : '', garrison: roster[ownerId] ? 1500 : 0 };
    }
    const lords: Record<string, WorldLord> = {};
    const rulers: Record<string, { rulerId: string; successions: number }> = {};
    for (const id of Object.keys(roster)) {
        const owned = Object.values(cities).filter((c) => c.ownerId === id).length;
        lords[id] = lord(id, { troops: 4000 + owned * 2000, gold: 3000, food: 2000, officerIds: roster[id].generals, personality: profiles[id]?.personality ?? {}, warAnyway: profiles[id]?.warAnyway === true, fallen: owned === 0 });
        rulers[id] = { rulerId: roster[id].generals[0], successions: 0 };
    }
    return { season: 0, lords, worldCities: cities, worldWars: [], worldPacts: [], worldLordPlans: {}, worldOfficers: {}, worldRulers: rulers };
}

function checkBooks(s: WorldState, tag: string): void {
    const marching = new Set<string>();
    for (const l of Object.values(s.lords)) {
        assert.isTrue(l.troops >= 0 && l.gold >= 0 && l.food >= 0, `${tag} ${l.id} 負數 ${l.troops}/${l.gold}/${l.food}`);
        let used = 0;
        for (const c of Object.values(s.worldCities)) if (c.ownerId === l.id) used += c.garrison;
        for (const w of s.worldWars.filter(isActiveWar)) {
            if (w.attackerId === l.id) used += w.attackerTroops;
            for (const a of w.allies) if (a.lordId === l.id) used += a.troops;
        }
        assert.isTrue(used <= l.troops, `${tag} ${l.id} 派出 ${used} 超過總兵 ${l.troops}`);
        if (l.fallen) assert.equals(0, citiesOf(s, l.id).length);
    }
    const contested = new Set<string>();
    for (const w of s.worldWars.filter(isActiveWar)) {
        assert.isTrue(!contested.has(w.cityId), `${tag} ${w.cityId} 兩場仗`);
        contested.add(w.cityId);
        for (const o of w.officerIds) { assert.isTrue(!marching.has(o), `${tag} ${o} 一人兩處`); marching.add(o); }
    }
    assert.isTrue(s.worldWars.length <= WORLD_LIMITS.wars && s.worldPacts.length <= WORLD_LIMITS.pacts, `${tag} 超過上限`);
}

export function createLordWorldSuite(): TestSuite {
    const suite = new TestSuite('LordWorld（執行層與規則腦）');

    suite.test('守軍薄：攻下城池，城主真的換人、雙方都折兵、失最後一城就滅國', () => {
        const start = duel(600);
        const next = declare(start, 8000);
        assert.equals('a', next.worldCities.b1.ownerId);
        assert.equals('captured', next.worldWars[0].outcome!);
        assert.isTrue(next.lords.b.fallen);
        assert.isTrue(next.lords.a.troops < 10000 && next.lords.b.troops === 0);
        assert.equals('b', start.worldCities.b1.ownerId);
        checkBooks(next, '攻下');
    });

    suite.test('打輸要休養：退兵的攻方、丟城的守方在期限內不能宣戰，好戰的也一樣；過期就解除', () => {
        const rest: LordRules = { ...rules, war: { ...rules.war, loserRestSeasons: 3 } };
        const base = duel(100, { season: 20, lords: { a: lord('a', { warAnyway: true }), b: lord('b') } });
        const war = { warId: 'w', attackerId: 'a', defenderId: 'b', cityId: 'b1', startSeason: 15, attackerTroops: 0, officerIds: [], allies: [], rounds: [] };
        const can = (endSeason: number, outcome: 'captured' | 'repelled', attackerId = 'a'): boolean =>
            lordOptions({ ...base, worldWars: [{ ...war, attackerId, defenderId: attackerId === 'a' ? 'b' : 'a', endSeason, outcome }] }, 'a', LINE, rest).some((o) => o.kind === 'declareWar');
        assert.isFalse(can(18, 'repelled'), '剛退兵');
        assert.isFalse(can(18, 'captured', 'b'), '剛丟城');
        assert.isTrue(can(18, 'captured'), '打贏不用休養');
        assert.isTrue(can(17, 'repelled'), '過期解除');
    });

    suite.test('勢均力敵：僵持跨季，四季打不下來就退兵並休養', () => {
        let s = declare(duel(5000), 6500);
        assert.isTrue(isActiveWar(s.worldWars[0]));
        for (let i = 0; i < 4; i++) s = runLordSeason(s, [], LINE, rules, 1).state;
        const w = s.worldWars[0];
        assert.isTrue(!isActiveWar(w) && w.rounds.length >= 2, `${w.outcome} ${w.rounds.length}`);
        assert.isTrue(s.worldLordPlans.a.restUntil > w.endSeason!);
        assert.isTrue(lordOptions(s, 'a', LINE, rules).every((o) => o.kind !== 'declareWar'), '休養期不能再宣戰');
        checkBooks(s, '僵持');
    });

    suite.test('攻方下令退兵：仗結束、兵回家、武將空出來', () => {
        const s = declare(duel(5000), 6500);
        const after = runLordSeason(s, [sheet(s, 'a', [order(s, 'a', 'retreat')])], LINE, rules, 1).state;
        assert.equals('withdrawn', after.worldWars[0].outcome!);
        assert.equals(undefined, after.worldOfficers['a-1']);
        assert.equals(after.lords.a.troops, freeTroops(after, 'a'));
    });

    suite.test('宣戰條件由執行層擋：沒有理由、結盟中、兵不夠都沒有這個選項', () => {
        const none = (s: WorldState): boolean => lordOptions(s, 'a', LINE, rules).every((o) => o.kind !== 'declareWar');
        assert.isTrue(!none(duel(1000)));
        assert.isTrue(none(duel(1000, { worldPacts: [] })));
        assert.isTrue(none(duel(1000, { worldPacts: [{ a: 'a', b: 'b', relation: -60, alliedUntil: 99, truceUntil: 0, grudgeA: 50, grudgeB: 0 }] })));
        assert.isTrue(none(duel(9000)));
    });

    suite.test('不在清單、超量、舊季的命令一律不執行', () => {
        const s = duel(1000);
        const good = order(s, 'a', 'declareWar', 3000);
        const over = runLordSeason(s, [sheet(s, 'a', [{ ...good, amount: 999999 }, { ...good, optionId: 'x' }])], LINE, rules, 1);
        assert.equals('rejected,rejected', over.results.map((r) => r.outcome).join());
        assert.equals(0, over.state.worldWars.length);
        const stale = runLordSeason(s, [{ ...sheet(s, 'a', [good]), season: 7 }], LINE, rules, 1);
        assert.equals(0, stale.results.length);
    });

    suite.test('打到玩家城只記戰事，等玩家戰場交結果；玩家打贏敵城歸玩家', () => {
        const s = duel(1000, { worldCities: { a1: { ownerId: 'a', garrison: 0 }, b1: { ownerId: 'player', garrison: 500 } }, lords: { a: lord('a', { playerRelation: -80 }), b: lord('b') } });
        const war = declare(s, 6000);
        assert.isTrue(isActiveWar(war.worldWars[0]));
        assert.equals('player', war.worldCities.b1.ownerId);
        assert.equals('a', resolvePlayerDefense(war, war.worldWars[0].warId, false, 1000, rules).state.worldCities.b1.ownerId);
        assert.equals('repelled', resolvePlayerDefense(war, war.worldWars[0].warId, true, 2000, rules).state.worldWars[0].outcome!);
        const took = resolvePlayerAttack(duel(1000), 'b1', true, 800, rules).state;
        assert.equals('player', took.worldCities.b1.ownerId);
        assert.equals(9200, resolvePlayerAttack(duel(1000), 'b1', false, 800, rules).state.lords.b.troops);
    });

    suite.test('君主陣亡由名冊下一位接；沒人接就滅國、城成無主', () => {
        const first = applyRulerDeath(duel(1000), 'b', rules);
        assert.equals('b-2', first.state.worldRulers.b.rulerId);
        const second = applyRulerDeath(first.state, 'b', rules);
        assert.isTrue(second.state.lords.b.fallen);
        assert.equals('', second.state.worldCities.b1.ownerId);
    });

    suite.test('結盟後可求援，盟軍出兵也會折損', () => {
        const base = duel(5000);
        const s: WorldState = {
            ...base,
            lords: { ...base.lords, c: lord('c') },
            worldPacts: [...base.worldPacts, { a: 'b', b: 'c', relation: 60, alliedUntil: 99, truceUntil: 0, grudgeA: 0, grudgeB: 0 }],
        };
        const war = declare(s, 7000);
        assert.isTrue(isActiveWar(war.worldWars[0]), '前提：第一季沒打下');
        const aided = runLordSeason(war, [sheet(war, 'b', [order(war, 'b', 'askAid')])], LINE, rules, 1);
        assert.isTrue(aided.events.some((e) => e.kind === 'aid'));
        assert.isTrue(aided.state.lords.c.troops < 10000, '盟軍要折兵');
        assert.equals(pactOf(aided.state, 'c', 'b').a, 'b');
    });

    suite.test('帳目邊界：玩家攻城不扣出征中的兵、死掉的君主不會變俘虜、同一條命令不能下兩次', () => {
        const away = duel(1000, { worldWars: [{ warId: 'w', attackerId: 'b', defenderId: 'a', cityId: 'a1', startSeason: 7, attackerTroops: 9000, officerIds: ['b-1'], allies: [], rounds: [] }], worldOfficers: { 'b-1': { status: 'marching' } } });
        const hit = resolvePlayerAttack(away, 'b1', false, 3000, rules).state;
        checkBooks(hit, '玩家攻城');
        assert.equals(9000, hit.lords.b.troops);
        for (let seed = 1; seed <= 30; seed++) {
            const dead = applyRulerDeath(declare(duel(9000, { lords: { a: lord('a', { troops: 20000 }), b: lord('b') } }), 600), 'a', rules).state;
            let s: WorldState = { ...dead, worldWars: dead.worldWars.map((w) => ({ ...w, officerIds: ['a-1'] })) };
            s = runLordSeason(s, [], LINE, rules, seed).state;
            assert.equals('dead', s.worldOfficers['a-1'].status);
        }
        const war = declare(duel(5000), 6500);
        const twice = order(war, 'a', 'besiege');
        assert.equals('done,rejected', runLordSeason(war, [sheet(war, 'a', [twice, twice])], LINE, rules, 1).results.map((r) => r.outcome).join());
    });

    suite.test('打玩家城：盟軍也折兵、雙方戰損有紀錄、沒有圍城選項', () => {
        const s = duel(1000, {
            lords: { a: lord('a', { playerRelation: -80 }), b: lord('b'), c: lord('c') },
            worldCities: { a1: { ownerId: 'a', garrison: 0 }, b1: { ownerId: 'player', garrison: 500 } },
        });
        const war = declare(s, 6000);
        assert.isTrue(lordOptions(war, 'a', LINE, rules).every((o) => o.kind !== 'besiege'));
        const aided: WorldState = { ...war, worldWars: [{ ...war.worldWars[0], allies: [{ lordId: 'c', side: 'attacker', troops: 3000 }] }] };
        assert.equals('player', buildLordSituation(aided, 'c', LINE, rules).wars[0].enemyLordId);
        const out = resolvePlayerDefense(aided, aided.worldWars[0].warId, true, 4500, rules, 200);
        assert.equals(7000, out.state.lords.a.troops);
        assert.equals(8500, out.state.lords.c.troops);
        assert.equals(200, out.state.worldWars[0].rounds[0].defenderLoss);
    });

    suite.test('被圍時規則腦增援不會超量被退；兵少也派得出合法的宣戰', () => {
        const besieged = duel(3000, { worldWars: [{ warId: 'w', attackerId: 'a', defenderId: 'b', cityId: 'b1', startSeason: 7, attackerTroops: 4000, officerIds: [], allies: [], rounds: [] }] });
        const reply = decideLordOrders(buildLordSituation(besieged, 'b', LINE, rules), rules);
        const out = runLordSeason(besieged, [reply], LINE, rules, 1);
        assert.isTrue(reply.orders.some((o) => o.kind === 'reinforce') && out.results.every((r) => r.outcome === 'done'), JSON.stringify(out.results.map((r) => [r.order.kind, r.outcome])));
        const small = duel(0, { lords: { a: lord('a', { troops: 600, personality: { aggression: 90, ambition: 90, caution: 10 } }), b: lord('b') } });
        const go = decideLordOrders(buildLordSituation(small, 'a', LINE, rules), rules).orders.find((o) => o.kind === 'declareWar');
        assert.equals(500, go!.amount!);
    });

    suite.test('規則腦：同一張局勢單出同一張命令單，最多三條且全在清單上', () => {
        const s = opening();
        const situation = buildLordSituation(s, 'wei', MAP, rules);
        const one = decideLordOrders(situation, rules);
        assert.equals(JSON.stringify(one), JSON.stringify(decideLordOrders(situation, rules)));
        assert.isTrue(one.orders.length > 0 && one.orders.length <= 3);
        const result = runLordSeason(s, [one], MAP, rules, 1);
        assert.isTrue(result.results.every((r) => r.outcome !== 'rejected'), JSON.stringify(result.results.map((r) => [r.order.kind, r.outcome])));
    });

    suite.test('每季吃糧，斷糧有人逃散且帳不壞', () => {
        const fed = runLordSeason(duel(1000), [], LINE, rules, 1).state;
        assert.equals(4400, fed.lords.a.food);
        const hungry = runLordSeason(duel(1000, { lords: { a: lord('a'), b: lord('b', { troops: 1200, food: 0 }) } }), [], LINE, rules, 1);
        assert.equals(600, hungry.state.lords.b.troops);
        assert.isTrue(hungry.events.some((e) => e.kind === 'deserted' && e.lordId === 'b'));
        checkBooks(hungry.state, '斷糧');
    });

    suite.test('亂數天下：規則腦照順序想，沒有一條被退', () => {
        const random = seededRandom(7);
        const pick = (lo: number, hi: number): number => lo + Math.floor(random() * (hi - lo + 1));
        for (let game = 0; game < 60; game++) {
            let s = opening();
            const lords: Record<string, WorldLord> = {};
            for (const [id, l] of Object.entries(s.lords)) {
                const personality: Record<string, number> = {};
                for (const k of Object.keys(l.personality)) personality[k] = pick(0, 100);
                lords[id] = { ...l, personality, troops: l.fallen ? 0 : citiesOf(s, id).length * 1500 + pick(0, 15000), gold: pick(0, 8000), food: pick(0, 3000) };
            }
            s = { ...s, lords };
            for (let season = 0; season < 40; season++) {
                const sheets = planLordSeason(s, (now, id) => decideLordOrders(buildLordSituation(now, id, MAP, DATA), DATA), MAP, DATA, game);
                const out = runLordSeason(s, sheets, MAP, DATA, game);
                const bad = out.results.filter((r) => r.outcome === 'rejected');
                assert.isTrue(bad.length === 0, `局${game} 季${season} ${JSON.stringify(bad)}`);
                checkBooks(out.state, `亂數 局${game} 季${season}`);
                s = out.state;
            }
        }
    });

    suite.test('密使：世仇不收、剛派過隔一季；使者下一季就回得來', () => {
        const has = (s: WorldState): boolean => lordOptions(s, 'a', LINE, rules).some((o) => o.kind === 'secretEnvoy');
        assert.isTrue(!has(duel(1000)));
        const calm = duel(1000, { worldPacts: [] });
        assert.isTrue(has(calm));
        const sent = runLordSeason(calm, [sheet(calm, 'a', [order(calm, 'a', 'secretEnvoy')])], LINE, rules, 1).state;
        assert.equals(undefined, sent.worldOfficers['a-1']);
        assert.isTrue(!has(sent));
        assert.isTrue(lordOptions(sent, 'b', LINE, rules).every((o) => o.kind !== 'secretEnvoy'), '對方也先停');
    });

    suite.test('密使：同一對象不論誰派都要隔四季，越常派好感加越少', () => {
        const base = duel(1000, { worldPacts: [] });
        const first = runLordSeason(base, [sheet(base, 'a', [order(base, 'a', 'secretEnvoy')])], LINE, rules, 1).state;
        const p1 = pactOf(first, 'a', 'b');
        assert.equals(8, p1.envoySeason!);
        assert.equals(1, p1.envoyCount!);
        const gain1 = p1.relation - pactOf(base, 'a', 'b').relation;
        const at = (season: number): WorldState => ({ ...first, season });
        for (const id of ['a', 'b']) assert.isTrue(!lordOptions(at(8 + rules.exec.envoyCooldown - 1), id, LINE, rules).some((o) => o.kind === 'secretEnvoy'), id);
        const later = at(8 + rules.exec.envoyCooldown);
        const second = runLordSeason(later, [sheet(later, 'b', [order(later, 'b', 'secretEnvoy')])], LINE, rules, 1).state;
        assert.equals(2, pactOf(second, 'a', 'b').envoyCount!);
        assert.isTrue(pactOf(second, 'a', 'b').relation - pactOf(later, 'a', 'b').relation < gain1);
    });

    suite.test('不看交情的諸侯沒有理由也能宣戰', () => {
        const calm = duel(1000, { worldPacts: [] });
        const has = (s: WorldState): boolean => lordOptions(s, 'a', LINE, rules).some((o) => o.kind === 'declareWar');
        assert.isTrue(!has(calm));
        assert.isTrue(has({ ...calm, lords: { ...calm.lords, a: lord('a', { warAnyway: true }) } }));
    });

    suite.test('打完仗的間隔：好戰的照 boldMinSeasons，其他人照冷卻期', () => {
        const paced: LordRules = { ...rules, pace: { ...rules.pace, minSeasons: 3, boldMinSeasons: 2, boldAggression: 80 } };
        const has = (aggression: number): boolean => {
            const s = duel(1000, { worldLordPlans: { a: { restUntil: 12, lastWarSeason: 6, fatigue: 0 } } as never });
            const t = { ...s, lords: { ...s.lords, a: lord('a', { personality: { aggression } }) } };
            return lordOptions(t, 'a', LINE, paced).some((o) => o.kind === 'declareWar');
        };
        assert.isTrue(has(90));
        assert.isTrue(!has(20));
    });

    suite.test('每座城每季出兵糧金；守軍超過上限的歸隊', () => {
        const withGold: LordRules = { ...rules, exec: { ...rules.exec, cityTroops: 300, cityGold: 10, garrisonShare: 0.5 } };
        const s = duel(8000, { worldPacts: [] });
        const next = runLordSeason(s, [], LINE, withGold, 1).state;
        assert.equals(10300, next.lords.b.troops);
        assert.equals(5010, next.lords.b.gold);
        assert.equals(Math.floor(next.lords.b.troops * 0.5), next.worldCities.b1.garrison);
    });

    suite.test('缺糧一季最多走掉 desertCap 成，不會整軍散掉', () => {
        const s = duel(1000, { worldPacts: [], lords: { a: lord('a'), b: lord('b', { food: 0 }) } });
        const next = runLordSeason(s, [], LINE, { ...DATA, exec: { ...DATA.exec, cityTroops: 0, cityFood: 0 } }, 1).state;
        assert.equals(10000 - Math.floor(10000 * DATA.exec.desertCap), next.lords.b.troops);
        checkBooks(next, '缺糧');
    });

    suite.test('糧養不起就不徵兵；正在打的城守軍不歸隊', () => {
        const poor = duel(1000, { worldPacts: [], lords: { a: lord('a'), b: lord('b', { troops: 10000, food: 0 }) } });
        const fed: LordRules = { ...rules, exec: { ...rules.exec, cityTroops: 5000, cityFood: 100, upkeepFood: 0.06 } };
        assert.isTrue(runLordSeason(poor, [], LINE, fed, 1).state.lords.b.troops <= 10000);
        const war = duel(9000, { worldWars: [{ warId: 'w', attackerId: 'a', defenderId: 'b', cityId: 'b1', startSeason: 8, attackerTroops: 1000, officerIds: [], allies: [], rounds: [] }] });
        const after = runLordSeason(war, [], LINE, { ...rules, exec: { ...rules.exec, garrisonShare: 0.1 } }, 1).state;
        assert.isTrue(after.worldCities.b1.garrison > 1000, String(after.worldCities.b1.garrison));
    });

    suite.test('正式數值：好戰的、城多的確實比一般人早出兵；warAnyway 不打無仇的玩家', () => {
        assert.isTrue(DATA.pace.boldMinSeasons <= DATA.pace.minSeasons); // 好戰的另外不吃打完的休養期（下面驗）
        const has = (over: Partial<WorldLord>): boolean => {
            const s = duel(1000, { season: 8, worldLordPlans: { a: { restUntil: 9, lastWarSeason: 8 - DATA.pace.boldMinSeasons, fatigue: 0 } } as never });
            return lordOptions({ ...s, lords: { ...s.lords, a: lord('a', over) } }, 'a', LINE, DATA).some((o) => o.kind === 'declareWar');
        };
        assert.isTrue(!has({}));
        assert.isTrue(has({ warAnyway: true }));
        assert.isTrue(has({ personality: { aggression: DATA.pace.boldAggression } }));
        const many = duel(1000, { worldLordPlans: { a: { restUntil: 9, lastWarSeason: 8 - DATA.pace.boldMinSeasons, fatigue: 0 } } as never });
        const cities = { ...many.worldCities };
        for (let i = 2; i <= DATA.pace.boldCities; i++) cities[`x${i}`] = { ownerId: 'a', garrison: 0 };
        assert.isTrue(lordOptions({ ...many, worldCities: cities }, 'a', LINE, DATA).some((o) => o.kind === 'declareWar'));
        const player = duel(0, { worldPacts: [], lords: { a: lord('a', { warAnyway: true, playerRelation: 100 }) }, worldCities: { a1: { ownerId: 'a', garrison: 0 }, b1: { ownerId: 'player', garrison: 0 } } });
        assert.isTrue(lordOptions(player, 'a', LINE, DATA).every((o) => o.kind !== 'declareWar'));
    });

    suite.test('規則腦與假腦各十局十年：帳不壞、真的有攻城', () => {
        const stats = { rule: { wars: 0, captured: 0, fell: 0, refused: 0 }, test: { wars: 0, captured: 0, fell: 0, refused: 0 } };
        for (const brain of ['rule', 'test'] as const) {
            for (let seed = 1; seed <= 10; seed++) {
                let s = opening();
                const fake = createTestBrain(seed);
                for (let season = 0; season < 40; season++) {
                    // 基本經營收入在遊戲裡由 rivals 算，這裡用固定金、糧代替；每城出產由 runLordSeason 自己加
                    const lords: Record<string, WorldLord> = {};
                    for (const [id, l] of Object.entries(s.lords)) {
                        const n = citiesOf(s, id).length;
                        lords[id] = l.fallen ? l : { ...l, gold: l.gold + 200 * n, food: l.food + 200 };
                    }
                    s = { ...s, lords };
                    const sheets = brain === 'rule'
                        ? planLordSeason(s, (now, id) => decideLordOrders(buildLordSituation(now, id, MAP, DATA), DATA), MAP, DATA, seed)
                        : Object.values(s.lords).filter((l) => !l.fallen).map((l) => fake.decideNow(buildLordSituation(s, l.id, MAP, DATA)));
                    const out = runLordSeason(s, sheets, MAP, DATA, seed);
                    s = out.state;
                    checkBooks(s, `${brain} 局${seed} 季${season}`);
                    stats[brain].refused += out.results.filter((r) => r.outcome === 'rejected').length;
                    for (const e of out.events) {
                        if (e.kind === 'warDeclared') stats[brain].wars++;
                        if (e.kind === 'cityCaptured') stats[brain].captured++;
                        if (e.kind === 'lordFell') stats[brain].fell++;
                    }
                }
            }
        }
        assert.equals(0, stats.rule.refused);
        console.log(`      十局十年：${JSON.stringify(stats)}`);
        assert.isTrue(stats.rule.wars > 0 && stats.rule.captured > 0, JSON.stringify(stats));
    });

    return suite;
}
