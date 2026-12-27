/**
 * PlayerWarPace.test.ts — 諸侯打玩家的節奏：第一年不來、交情次數上限、結盟不來、不連兩季；十年連跑次數不超限
 */
import { assert, TestSuite } from './TestRunner';
import rulesJson from '../assets/resources/data/lord-brain.v1.json';
import geo from '../assets/resources/data/world-geo.v1.json';
import { lordOptions } from '../assets/scripts/shared/lords/LordOptions';
import type { LordOrder, LordOrderSheet } from '../assets/scripts/shared/lords/LordOrders';
import { OPENING_HOSTILE_RELATION, playerWarCap, playerWarHistory, playerWarOpen, seasonYearOf, trimWarRecords } from '../assets/scripts/shared/lords/PlayerWarPace';
import { NATION_DEFS } from '../assets/scripts/core/systems/RivalNations';
import { planLordSeason, resolvePlayerDefense, runLordSeason } from '../assets/scripts/shared/lords/WorldRules';
import { PLAYER_LORD_ID, type LordRules, type WorldLord, type WorldState } from '../assets/scripts/shared/lords/WorldState';
import type { WorldWar } from '../assets/scripts/shared/lords/WorldTruth';
import { WORLD_LIMITS } from '../assets/scripts/shared/lords/WorldTruth';

const DATA = rulesJson as unknown as LordRules;
const MAP = { roads: geo.roads };
const LINE = { roads: [{ from: 'a1', to: 'b1' }] };
/** 十年連跑用：拿掉和本規則無關的休養、疲勞、糧草門檻，只留節奏規則當唯一卡點 */
const RUN_RULES: LordRules = {
    ...DATA,
    war: { ...DATA.war, loserRestSeasons: 0, restSeasonsAfterWar: 0, maxFatigue: 100, minFoodSeasons: 0, minTroopRatio: 1, maxSimultaneousWars: 4 },
    pace: { ...DATA.pace, minSeasons: 0, boldMinSeasons: 0 },
    exec: { ...DATA.exec, fatiguePerWar: 0 },
};

const warAt = (startSeason: number, attackerId = 'a', defenderId = PLAYER_LORD_ID, warId = `w${startSeason}-${attackerId}`): WorldWar => ({
    warId, attackerId, defenderId, cityId: 'b1', startSeason, attackerTroops: 0, officerIds: [], allies: [], rounds: [], endSeason: startSeason, outcome: 'repelled',
});

const open = (season: number, relation: number, wars: WorldWar[] = [], allied = false): boolean =>
    playerWarOpen({ lordId: 'a', season, relation, allied, wars });

function lord(id: string, over: Partial<WorldLord> = {}): WorldLord {
    return { id, troops: 10000, gold: 5000, food: 1000000, officerIds: [`${id}-1`, `${id}-2`], fallen: false, playerRelation: 0, personality: {}, ...over };
}

/** a 是諸侯、玩家城 b1 和 a1 相鄰 */
function playerDuel(relation: number, over: Partial<WorldState> = {}, allied = false): WorldState {
    return {
        season: 8,
        lords: { a: lord('a', { playerRelation: relation, playerAllied: allied }) },
        worldCities: { a1: { ownerId: 'a', garrison: 0 }, b1: { ownerId: PLAYER_LORD_ID, garrison: 100 } },
        worldWars: [], worldPacts: [], worldLordPlans: {}, worldOfficers: {}, worldRulers: { a: { rulerId: 'a-1', successions: 0 } },
        ...over,
    };
}

const canDeclarePlayer = (s: WorldState): boolean =>
    lordOptions(s, 'a', LINE, RUN_RULES).some((o) => o.kind === 'declareWar' && o.targetLordId === PLAYER_LORD_ID);

/** 只挑「打玩家」的開戰選項；有就下令，沒有就不動 */
const decideOpeningPlayerWar = (now: WorldState, id: string): LordOrderSheet => {
    const o = lordOptions(now, id, LINE, RUN_RULES).find((x) => x.kind === 'declareWar' && x.targetLordId === PLAYER_LORD_ID);
    const orders: LordOrder[] = o
        ? [{ optionId: o.optionId, kind: 'declareWar', officerId: o.officerIds[0], targetLordId: o.targetLordId, targetCityId: o.targetCityId, amount: o.maxAmount, reason: 'opening' }]
        : [];
    return { version: 1, season: now.season, lordId: id, policy: 'expand', orders, source: { brain: 'test', version: 't' } };
};

export function createPlayerWarPaceSuite(): TestSuite {
    const suite = new TestSuite('PlayerWarPace（諸侯打玩家的節奏）');

    suite.test('第一年不來：season 0～3 任何交情都不宣戰，第 4 季起才可以', () => {
        for (const season of [0, 1, 2, 3]) assert.isFalse(open(season, -40), `第 ${season} 季不該來`);
        assert.equals(1, seasonYearOf(4));
        assert.isFalse(open(4, -10), '第二年春（season 4）不主動來');
        assert.isFalse(open(5, -10), '第二年夏（season 5）不主動來');
        assert.isTrue(open(6, -10), '第二年秋（season 6）起可來');
    });

    suite.test('新手緩衝例外：玩家先得罪（交情 ≤ −20）春夏可來；玩家先打過它也可來；否則春夏不來', () => {
        assert.isTrue(open(4, -20), '交情 -20（玩家得罪）第二年春可來');
        assert.isTrue(open(5, -20), '交情 -20（玩家得罪）第二年夏可來');
        assert.isFalse(open(4, -19), '交情 -19 還沒到得罪門檻，春不來');
        const playerStruck = [warAt(2, PLAYER_LORD_ID, 'a')];
        assert.isTrue(open(4, 0, playerStruck), '玩家先打過它，第二年春可來');
        assert.isTrue(open(5, 0, playerStruck), '玩家先打過它，第二年夏可來');
        assert.isFalse(open(4, 0, [warAt(2, 'b', PLAYER_LORD_ID)]), '別家打玩家不算玩家先打，春不來');
        assert.isFalse(open(4, 0), '無例外條件，春不來');
    });

    suite.test('交情邊界：-20 一年可 2 次、-19 只 1 次、0 只 1 次、1 不來', () => {
        assert.equals(2, playerWarCap(-20, false));
        assert.equals(1, playerWarCap(-19, false));
        assert.equals(1, playerWarCap(0, false));
        assert.equals(0, playerWarCap(1, false));
        // 同一年第二次：season 8 已打過一次，season 10 仍在同一年（8～11）且不連續
        assert.isTrue(open(10, -20, [warAt(8)]), '-20 同年第二次可來');
        assert.isFalse(open(10, -19, [warAt(8)]), '-19 同年第二次不來');
        assert.isFalse(open(10, 0, [warAt(8)]), '0 同年第二次不來');
        assert.isTrue(open(8, 0), '0 第一次可來');
        assert.isFalse(open(8, 1), '1 不來');
    });

    suite.test('已結盟不來：交情再低也不來；結盟與否只看 allied 旗標', () => {
        assert.isFalse(open(8, -50, [], true), '結盟中不來');
        assert.isFalse(open(8, 50, [], true), '結盟且交情高不來');
        assert.isTrue(open(8, -50, [], false), '沒結盟、交情低可來');
    });

    suite.test('不連兩季：上一季剛宣過就不來，隔一季才可以', () => {
        assert.isFalse(open(7, -10, [warAt(6)]), '上一季宣過，這季不來');
        assert.isFalse(open(6, -10, [warAt(6)]), '同一季已宣過，不再來');
        assert.isTrue(open(8, -10, [warAt(6)]), '隔一季可來');
    });

    suite.test('開局就 −30 的魏、呂布、董卓：玩家沒碰它，第二年春夏不來；真的得罪（低於開局值）才照來', () => {
        const openAt = (lordId: string, season: number, relation: number): boolean => playerWarOpen({ lordId, season, relation, allied: false, wars: [] });
        for (const id of ['wei', 'lvbu', 'dongzhuo']) {
            assert.isFalse(openAt(id, 4, -30), `${id} 開局 -30，玩家沒動，第二年春不來`);
            assert.isFalse(openAt(id, 5, -30), `${id} 開局 -30，玩家沒動，第二年夏不來`);
            assert.isTrue(openAt(id, 4, -31), `${id} 低於開局值（玩家得罪），第二年春可來`);
            assert.isTrue(openAt(id, 6, -30), `${id} 第二年秋起照原規則可來`);
        }
        assert.isTrue(open(4, -20), '其他諸侯（開局 > −20）交情 −20 仍視為玩家得罪，春可來');
        const hostile = NATION_DEFS.filter((n) => n.relation <= -20).map((n) => n.id).sort();
        assert.equals(Object.keys(OPENING_HOSTILE_RELATION).sort().join(','), hostile.join(','), 'OPENING_HOSTILE_RELATION 須與 NATION_DEFS 開局 ≤ −20 的諸侯同步');
    });

    suite.test('次數只數打玩家的仗，別家打別家的不算；推算的上次季與今年次數正確', () => {
        const wars = [warAt(8, 'b'), warAt(9, 'a', 'b'), warAt(10, 'a'), warAt(4, 'a')];
        const h = playerWarHistory(wars, 'a', 11);
        assert.equals(10, h.lastStart!, '上次打玩家是第 10 季（別家打別家的第 8、9 季不算）');
        assert.equals(1, h.thisYear, '第 11 季那年（8～11）只有第 10 季打過玩家');
        assert.isTrue(open(10, -10, [warAt(8, 'b')]), '別家打別家不影響');
    });

    suite.test('十年連跑：每年不超過上限、不連兩季、第一年為零，且跑完不卡住', () => {
        const state0 = playerDuel(-20);
        const decide = (now: WorldState, id: string): LordOrderSheet => {
            const o = lordOptions(now, id, LINE, RUN_RULES).find((x) => x.kind === 'declareWar' && x.targetLordId === PLAYER_LORD_ID);
            const orders: LordOrder[] = o
                ? [{ optionId: o.optionId, kind: 'declareWar', officerId: o.officerIds[0], targetLordId: o.targetLordId, targetCityId: o.targetCityId, amount: o.maxAmount, reason: 'opening' }]
                : [];
            return { version: 1, season: now.season, lordId: id, policy: 'expand', orders, source: { brain: 'test', version: 't' } };
        };
        let s: WorldState = { ...state0, season: 0 };
        const declaredSeasons: number[] = [];
        const seenWars = new Set<string>();
        for (let season = 0; season < 40; season++) {
            s = { ...s, season };
            const sheets = planLordSeason(s, decide, LINE, RUN_RULES, 7 + season);
            s = runLordSeason(s, sheets, LINE, RUN_RULES, 7 + season).state;
            // 戰事紀錄會重排、裁切，用戰事代號去重計次
            for (const w of s.worldWars) {
                if (w.attackerId !== 'a' || w.defenderId !== PLAYER_LORD_ID || seenWars.has(w.warId)) continue;
                seenWars.add(w.warId);
                declaredSeasons.push(w.startSeason);
            }
            // 玩家守住：每筆打玩家的仗當場守贏（城不丟，攻方收兵）
            for (const w of s.worldWars) if (w.outcome === undefined && w.defenderId === PLAYER_LORD_ID) s = resolvePlayerDefense(s, w.warId, true, 0, RUN_RULES).state;
            s = { ...s, season: season + 1 };
        }
        assert.isTrue(declaredSeasons.length >= 3, `十年應至少來幾次，實際 ${declaredSeasons.length}`);
        assert.isFalse(declaredSeasons.some((q) => q < 4), '第一年不該來');
        const perYear = new Map<number, number>();
        for (const q of declaredSeasons) perYear.set(seasonYearOf(q), (perYear.get(seasonYearOf(q)) ?? 0) + 1);
        for (const [year, n] of perYear) assert.isTrue(n <= 2, `第 ${year + 1} 年來 ${n} 次，超過 2`);
        for (let i = 1; i < declaredSeasons.length; i++) assert.isTrue(declaredSeasons[i] - declaredSeasons[i - 1] >= 2, '不該連兩季');
        assert.isTrue(s.worldWars.length <= WORLD_LIMITS.wars, '戰事紀錄不超上限');
    });

    suite.test('戰事紀錄滿 60 筆裁切：與玩家無關的舊紀錄先刪，今年與去年打玩家的必留，次數不變、不超上限', () => {
        const others: WorldWar[] = Array.from({ length: 70 }, (_, i) => ({ ...warAt(9, 'x', 'y', `o${i}`), cityId: 'c', outcome: 'repelled' as const, endSeason: 9 }));
        const player = [warAt(8), warAt(10)];
        const old = warAt(2, 'c', PLAYER_LORD_ID, 'old-player');
        const all = [...others, ...player, old];
        const trimmed = trimWarRecords(all, WORLD_LIMITS.wars, 11);
        assert.isTrue(trimmed.length <= WORLD_LIMITS.wars, '不超過上限');
        assert.isTrue(trimmed.some((w) => w.warId === 'w8-a') && trimmed.some((w) => w.warId === 'w10-a'), '今年與去年打玩家的留下');
        assert.isFalse(trimmed.some((w) => w.warId === 'old-player'), '前年的玩家紀錄可以刪');
        assert.equals(JSON.stringify(playerWarHistory(all, 'a', 11)), JSON.stringify(playerWarHistory(trimmed, 'a', 11)), '次數與上次季不變');
        assert.equals(JSON.stringify(playerWarHistory(trimmed, 'a', 11)), JSON.stringify({ lastStart: 10, thisYear: 2 }), '今年兩次（8、10 季）、上次第 10 季');
        assert.isFalse(open(11, -20, trimmed), '不連兩季，第 11 季不來');
        assert.isTrue(open(12, -20, trimmed), '隔一季、第 12 季（新的一年、今年 0 次）可來');
    });

    suite.test('戰事紀錄滿 60 筆裁切：進行中的仗不被裁掉；未滿時原樣保留', () => {
        const active: WorldWar[] = [{ ...warAt(9, 'x', 'y', 'live'), outcome: undefined, endSeason: undefined }];
        const others: WorldWar[] = Array.from({ length: 60 }, (_, i) => ({ ...warAt(9, 'x', 'y', `o${i}`), outcome: 'repelled' as const, endSeason: 9 }));
        assert.isTrue(trimWarRecords([...active, ...others], WORLD_LIMITS.wars, 10).some((w) => w.warId === 'live'), '進行中留下');
        assert.equals(3, trimWarRecords([warAt(1), warAt(2), warAt(3)], WORLD_LIMITS.wars, 10).length, '未滿不裁');
    });

    suite.test('決定點：一季最多一筆打玩家的宣戰選項，且第一年與交情 1 時一筆都沒有', () => {
        assert.isFalse(canDeclarePlayer({ ...playerDuel(-20), season: 2 }), '第一年不來');
        assert.isFalse(canDeclarePlayer(playerDuel(1)), '交情 1 不來');
        assert.isFalse(canDeclarePlayer(playerDuel(-10, {}, true)), '結盟不來');
        assert.isTrue(canDeclarePlayer(playerDuel(-20)), '第二年、交情 -20 可來');
        const opts = lordOptions(playerDuel(-20), 'a', LINE, RUN_RULES).filter((o) => o.kind === 'declareWar' && o.targetLordId === PLAYER_LORD_ID);
        assert.equals(1, opts.length, '同一季只給一筆打玩家');
    });

    /** 跑 seasons 季，回傳這家打玩家的宣戰季（去重）；交情與結盟不變，玩家一律守贏 */
    const declaredPlayerWars = (relation: number, seed: number, seasons: number): number[] => {
        let s: WorldState = { ...playerDuel(relation), season: 0 };
        const out: number[] = [];
        const seen = new Set<string>();
        for (let season = 0; season < seasons; season++) {
            s = { ...s, season };
            const sheets = planLordSeason(s, decideOpeningPlayerWar, LINE, RUN_RULES, seed + season);
            s = runLordSeason(s, sheets, LINE, RUN_RULES, seed + season).state;
            for (const w of s.worldWars) {
                if (w.attackerId !== 'a' || w.defenderId !== PLAYER_LORD_ID || seen.has(w.warId)) continue;
                seen.add(w.warId);
                out.push(w.startSeason);
            }
            for (const w of s.worldWars) if (w.outcome === undefined && w.defenderId === PLAYER_LORD_ID) s = resolvePlayerDefense(s, w.warId, true, 0, RUN_RULES).state;
            s = { ...s, season: season + 1 };
        }
        return out;
    };

    suite.test('新手緩衝：60 組（多種子、交情 -19～0、無例外）第二年春夏打玩家 0 次；秋起才可能', () => {
        let late = 0;
        for (let i = 0; i < 60; i++) {
            const relation = -19 + (i % 20);
            const starts = declaredPlayerWars(relation, 1000 + i * 37, 24);
            assert.isFalse(starts.some((q) => q === 4 || q === 5), `第 ${i} 組（交情 ${relation}）第二年春夏不該來：${starts.join(',')}`);
            late += starts.filter((q) => q >= 6).length;
        }
        assert.isTrue(late > 0, '60 組裡秋起之後至少有一次打玩家（確認不是整段都被擋）');
    });

    return suite;
}
