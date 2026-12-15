/**
 * AllyAidDecision.test.ts — 外交盟軍援兵決策純邏輯（doc_spec_1596 §5）
 * 涵蓋：§5.1 劉備／曹操算例、§5.2 硬性拒絕順序、§5.3 挑人、§5.5 冷卻 4 季、
 * §5.6 種子擲骰、§4.3 多邀請只留第一個答應者、§5.8 舊檔補預設與防呆。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    AidNationInput,
    AidGeneralCooldowns,
    AidOfficer,
    AllyAidResponse,
    AllyAidTuning,
    aidAcceptChance,
    aidGeneralCooldownLeft,
    createDefaultAllyAidSave,
    evaluateHardReject,
    listAidCandidates,
    normalizeAllyAidSave,
    pickAidOfficer,
    resolveAidInvites,
    rollAidResponse,
    aidBonusFromDilemma,
    applyLossGrudge,
    computeLossRelationDelta,
    grudgePenaltyFor,
} from '../assets/scripts/core/systems/AllyAidDecision';
import type { AllyGiftTermReader } from '../assets/scripts/core/systems/diplomacy/AllyGiftBoost';

const TUNING_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'world-stage', 'ally-aid-tuning.json');

function loadTuning(): AllyAidTuning {
    return JSON.parse(fs.readFileSync(TUNING_PATH, 'utf8')) as AllyAidTuning;
}

function officers(...list: Array<[string, number, boolean?]>): AidOfficer[] {
    return list.map(([generalId, power, blocked]) => ({ generalId, power, blocked: !!blocked }));
}

/** 預設盟友：有人可派、兵力充足、不忙、無敗仗、未被煩。 */
function nation(over: Partial<AidNationInput> = {}): AidNationInput {
    return {
        nationId: 'shu',
        relation: 50,
        relationToEnemy: undefined,
        personality: { aggression: 50, honor: 50, caution: 50 },
        troops: 3000,
        busyAtWar: false,
        recentLoss: false,
        pestersThisSeason: 0,
        officers: officers(['g1', 800]),
        ...over,
    };
}

export function createAllyAidDecisionSuite(): TestSuite {
    const suite = new TestSuite('AllyAidDecision (外交盟軍援兵決策純邏輯)');
    const T = loadTuning();

    suite.test('§5.1 算例：劉備（relation 70 honor 95 aggression 35 caution 55 兵 5000 不忙）約 0.60', () => {
        const liubei = nation({
            nationId: 'shu',
            relation: 70,
            personality: { aggression: 35, honor: 95, caution: 55 },
            troops: 5000,
        });
        const p = aidAcceptChance(liubei, T);
        assert.inRange(p, 0.59, 0.61, `劉備機率應約 0.60，實際 ${p}`);
    });

    suite.test('§5.1 算例：曹操（relation 45 honor 35 aggression 70 caution 40 正在打仗）夾到 pMin 0.05', () => {
        const cao = nation({
            nationId: 'wei',
            relation: 45,
            personality: { aggression: 70, honor: 35, caution: 40 },
            busyAtWar: true,
            troops: 3000,
        });
        const p = aidAcceptChance(cao, T);
        assert.inRange(p, 0.0499, 0.0501, `曹操機率應夾到 0.05，實際 ${p}`);
    });

    suite.test('§5.1 機率夾在 pMin～pMax 之間', () => {
        const maxed = nation({
            relation: 100,
            personality: { aggression: 100, honor: 100, caution: 0 },
            relationToEnemy: -100,
            troops: 9000,
        });
        assert.inRange(aidAcceptChance(maxed, T), T.pMax, T.pMax, '上限');
        const bottom = nation({ relation: 0, personality: { aggression: 0, honor: 0, caution: 100 }, busyAtWar: true, troops: 0, recentLoss: true, pestersThisSeason: 9 });
        assert.inRange(aidAcceptChance(bottom, T), T.pMin, T.pMin, '下限');
    });

    suite.test('§5.1 同季被煩次數超過免費次數後每次扣 pesterPenaltyPerAsk', () => {
        const base = aidAcceptChance(nation({ pestersThisSeason: 2 }), T);
        const pestered = aidAcceptChance(nation({ pestersThisSeason: 4 }), T);
        assert.inRange(base - pestered, 2 * T.pesterPenaltyPerAsk - 1e-9, 2 * T.pesterPenaltyPerAsk + 1e-9, '扣 0.2');
    });

    suite.test('§5.2 硬性拒絕順序：低信任 → 無人可派 → 兵力不足', () => {
        const ok = officers(['g1', 800]);
        assert.equals('low_trust', evaluateHardReject(nation({ relation: -1 }), ok, T) ?? '', '低信任');
        assert.equals('no_general', evaluateHardReject(nation(), [], T) ?? '', '無人可派');
        assert.equals('troops_thin', evaluateHardReject(nation({ troops: T.minTroopsToSend - 1 }), ok, T) ?? '', '兵力不足');
        assert.equals('low_trust', evaluateHardReject(nation({ relation: -5, troops: 0 }), [], T) ?? '', '多條件同時成立時取第一條');
        assert.equals('', evaluateHardReject(nation({ troops: T.minTroopsToSend }), ok, T) ?? '', '剛好夠兵不拒絕');
    });

    suite.test('§5.5 冷卻 4 季：季序 ≥ lastAidSeason + 4 才可再派', () => {
        const cd: AidGeneralCooldowns = { g1: { nationId: 'shu', lastAidSeason: 10, count: 1 } };
        assert.equals(1, aidGeneralCooldownLeft(cd, 'g1', 13, T.cooldownSeasons), '第 13 季還剩 1 季');
        assert.equals(0, aidGeneralCooldownLeft(cd, 'g1', 14, T.cooldownSeasons), '第 14 季可再派');
        assert.equals(0, aidGeneralCooldownLeft(cd, 'other', 11, T.cooldownSeasons), '沒有紀錄即可派');
    });

    suite.test('候選排除冷卻中與被占用（blocked）武將，保留名冊順序', () => {
        const cd: AidGeneralCooldowns = { g2: { nationId: 'shu', lastAidSeason: 9, count: 1 } };
        const n = nation({ officers: officers(['g1', 300], ['g2', 900], ['g3', 500, true], ['g4', 700]) });
        const ids = listAidCandidates(n, cd, 10, T).map((o) => o.generalId);
        assert.equals('g1,g4', ids.join(','), '只剩 g1、g4');
        assert.equals('no_general', evaluateHardReject(nation({ officers: officers(['g3', 1, true]) }), listAidCandidates(nation({ officers: officers(['g3', 1, true]) }), {}, 1, T), T) ?? '', '全被占用即無人可派');
    });

    suite.test('§5.3 挑人：交情深、重信、不謹慎者派最強；交情普通且謹慎者派偏弱', () => {
        const roster = officers(['weak', 100], ['mid', 500], ['strong', 900]);
        const generous = nation({ relation: 90, personality: { aggression: 50, honor: 90, caution: 20 } });
        assert.equals('strong', pickAidOfficer(generous, roster, T)?.generalId ?? '', '慷慨者派最強');
        const stingy = nation({ relation: 40, personality: { aggression: 50, honor: 50, caution: 80 } });
        assert.equals('weak', pickAidOfficer(stingy, roster, T)?.generalId ?? '', '謹慎者派最弱');
        assert.equals('', pickAidOfficer(generous, [], T)?.generalId ?? '', '沒有候選回 null');
    });

    suite.test('§5.6 同一 battleId＋nationId 擲骰結果可重現；拒絕時不給 generalId', () => {
        const n = nation({ relation: 60, personality: { aggression: 40, honor: 70, caution: 40 }, officers: officers(['g1', 400], ['g2', 800]) });
        const a: AllyAidResponse = rollAidResponse({ battleId: 'B-1', nation: n, cooldowns: {}, season: 5, tuning: T });
        const b: AllyAidResponse = rollAidResponse({ battleId: 'B-1', nation: n, cooldowns: {}, season: 5, tuning: T });
        assert.equals(a.accept, b.accept, '同種子同結果');
        assert.equals(a.delaySec, b.delaySec, '延遲同結果');
        if (!a.accept) assert.equals('', a.generalId ?? '', '拒絕無武將');
    });

    suite.test('§5.6 大量戰場的答應比例接近機率（統計檢查）', () => {
        const n = nation({ relation: 70, personality: { aggression: 35, honor: 95, caution: 55 }, troops: 5000 });
        const chance = aidAcceptChance(n, T);
        let yes = 0;
        const N = 2000;
        for (let i = 0; i < N; i++) {
            if (rollAidResponse({ battleId: `S-${i}`, nation: n, cooldowns: {}, season: 1, tuning: T }).accept) yes++;
        }
        assert.inRange(yes / N, chance - 0.06, chance + 0.06, `答應比例 ${yes / N} 應接近 ${chance}`);
    });

    suite.test('硬性拒絕時不擲骰，回覆帶理由且機率為 0', () => {
        const r = rollAidResponse({ battleId: 'B-2', nation: nation({ relation: -10 }), cooldowns: {}, season: 1, tuning: T });
        assert.isFalse(r.accept, '應拒絕');
        assert.equals('low_trust', r.reasonKey ?? '', '理由');
        assert.equals(0, r.chance, '機率 0');
    });

    suite.test('§4.3 多邀請：第一個答應者到場，之後未回覆者作廢，之前的拒絕保留', () => {
        const mk = (accept: boolean, delaySec: number, reasonKey?: AllyAidResponse['reasonKey'], generalId?: string): AllyAidResponse =>
            accept ? { accept, generalId, chance: 0.5, delaySec } : { accept, reasonKey, chance: 0.1, delaySec };
        const out = resolveAidInvites([
            { nationId: 'wu', response: mk(false, 3, 'just_not_now') },
            { nationId: 'shu', response: mk(true, 5, undefined, 'g1') },
            { nationId: 'wei', response: mk(true, 6, undefined, 'g9') },
        ]);
        assert.equals('refused,accepted,superseded', out.map((o) => o.state).join(','), '狀態順序');
        assert.equals('shu', out.find((o) => o.state === 'accepted')?.nationId ?? '', '第一個答應者');
    });

    suite.test('§4.3 多邀請：延遲相同時 nationId 字典序在前者贏；本場已有援軍則全部作廢', () => {
        const yes = (delaySec: number, generalId: string): AllyAidResponse => ({ accept: true, generalId, chance: 0.5, delaySec });
        const tie = resolveAidInvites([
            { nationId: 'wu', response: yes(4, 'g2') },
            { nationId: 'shu', response: yes(4, 'g1') },
        ]);
        assert.equals('shu', tie.find((o) => o.state === 'accepted')?.nationId ?? '', '同延遲取 shu');
        const blocked = resolveAidInvites([{ nationId: 'shu', response: yes(1, 'g1') }], true);
        assert.equals('superseded', blocked[0].state, '已有援軍');
    });

    suite.test('§5.8 舊檔缺 allyAid 補空預設，無警告', () => {
        const r = normalizeAllyAidSave(undefined, T.historyLimit);
        assert.equals(JSON.stringify(createDefaultAllyAidSave()), JSON.stringify(r.save), '預設');
        assert.equals(0, r.warnings.length, '無警告');
    });

    suite.test('§5.8 型別錯誤補預設並警告；壞掉的單筆丟棄，history 只留最近 historyLimit 筆', () => {
        const bad = normalizeAllyAidSave('oops', T.historyLimit);
        assert.equals(JSON.stringify(createDefaultAllyAidSave()), JSON.stringify(bad.save), '字串補預設');
        assert.isTrue(bad.warnings.length > 0, '有警告');

        const mixed = normalizeAllyAidSave({
            version: 1,
            generalCooldowns: { g1: { nationId: 'shu', lastAidSeason: 3, count: 1 }, g2: 'broken' },
            history: Array.from({ length: T.historyLimit + 3 }, (_, i) => ({
                battleId: `B${i}`, nationId: 'shu', generalId: 'g1', season: i, outcome: 'win',
            })),
        }, T.historyLimit);
        assert.equals('g1', Object.keys(mixed.save.generalCooldowns).join(','), 'g2 被丟棄');
        assert.equals(T.historyLimit, mixed.save.history.length, 'history 上限');
        assert.equals(`B3`, mixed.save.history[0].battleId, '保留最新');
        assert.isTrue(mixed.warnings.length >= 1, '壞單筆有警告');
    });

    const liubei = (): AidNationInput => nation({
        nationId: 'shu',
        relation: 70,
        personality: { aggression: 35, honor: 95, caution: 55 },
        troops: 5000,
    });

    suite.test('兩難加成：extraAcceptBonus 只在 help_player 給（aidBonusFromDilemma）', () => {
        assert.equals(0, aidBonusFromDilemma({ proceedToAidRoll: false, aidAcceptBonus: 0.1 }), '非幫玩家不加');
        assert.equals(0.1, aidBonusFromDilemma({ proceedToAidRoll: true, aidAcceptBonus: 0.1 }), '幫玩家加 0.1');
        const base = rollAidResponse({ battleId: 'D-1', nation: liubei(), cooldowns: {}, season: 1, tuning: T }).chance;
        const boosted = rollAidResponse({ battleId: 'D-1', nation: liubei(), cooldowns: {}, season: 1, tuning: T, bonuses: { extraAcceptBonus: 0.1 } }).chance;
        assert.inRange(boosted - base, 0.0999, 0.1001, '機率加 0.1');
    });

    suite.test('送禮：giftTermFor(nationId, season) 併入機率，且以盟友與季序呼叫', () => {
        const calls: Array<[string, number]> = [];
        const reader: AllyGiftTermReader = { giftTermFor: (nid, s) => { calls.push([nid, s]); return 0.12; } };
        const base = rollAidResponse({ battleId: 'G-1', nation: liubei(), cooldowns: {}, season: 7, tuning: T }).chance;
        const r = rollAidResponse({ battleId: 'G-1', nation: liubei(), cooldowns: {}, season: 7, tuning: T, bonuses: { gifts: reader } });
        assert.equals('shu', calls[0][0], '盟友 id');
        assert.equals(7, calls[0][1], '季序');
        assert.inRange(r.chance - base, 0.1199, 0.1201, '機率加 giftTerm');
    });

    suite.test('§6 打輸 Δ：好面子者（charm 80 ambition 90 honor 40 m 0.5）約 −6，撤退 −8；劉備約 0', () => {
        const face = computeLossRelationDelta({ charm: 80, ambition: 90, honor: 40, severity: 0.5 }, T);
        assert.equals(-6, face, '好面子 −6');
        const retreat = computeLossRelationDelta({ charm: 80, ambition: 90, honor: 40, severity: 0.5, retreated: true }, T);
        assert.equals(-8, retreat, '撤退 −8');
        const lb = computeLossRelationDelta({ charm: 75, ambition: 55, honor: 95, severity: 0.5 }, T);
        assert.inRange(lb, -2, 0, '劉備接近 0');
        const merit = computeLossRelationDelta({ charm: 80, ambition: 90, honor: 40, severity: 0.5, merit: true }, T);
        assert.equals(-3, merit, '立功減半 −6→−3');
    });

    suite.test('§6 記仇：Δ ≤ −5 記仇，4 季內答應率 −0.10，第 5 季起失效；Δ −4 不記', () => {
        const g1 = applyLossGrudge({}, 'shu', -6, 10, T);
        assert.equals(0.1, grudgePenaltyFor(g1, 'shu', 10, T), '第 10 季');
        assert.equals(0.1, grudgePenaltyFor(g1, 'shu', 13, T), '第 13 季仍在');
        assert.equals(0, grudgePenaltyFor(g1, 'shu', 14, T), '第 14 季失效');
        const g2 = applyLossGrudge({}, 'shu', -4, 10, T);
        assert.equals(0, grudgePenaltyFor(g2, 'shu', 10, T), 'Δ −4 不記仇');
    });

    suite.test('incomingAsks.pending 讀檔保留；型別錯誤時補預設（無 pending）', () => {
        const ok = normalizeAllyAidSave({ incomingAsks: { wei: { lastAskSeason: 3, declines: 1, pending: { season: 4, enemyId: 'wu' } } } }, T.historyLimit);
        const got = ok.save.incomingAsks.wei;
        assert.equals(JSON.stringify({ lastAskSeason: 3, declines: 1, pending: { season: 4, enemyId: 'wu' } }), JSON.stringify(got), 'pending 讀回相等');
        const bad = normalizeAllyAidSave({ incomingAsks: { wei: { lastAskSeason: 3, declines: 1, pending: 'oops' } } }, T.historyLimit);
        assert.equals(JSON.stringify({ lastAskSeason: 3, declines: 1 }), JSON.stringify(bad.save.incomingAsks.wei), 'pending 型別錯補預設（無）');
        assert.isTrue(bad.warnings.length === 1, '有警告');
    });

    suite.test('記仇扣答應率：rollAidResponse 的 chance 少 0.10', () => {
        const base = rollAidResponse({ battleId: 'R-1', nation: liubei(), cooldowns: {}, season: 11, tuning: T }).chance;
        const grudged = rollAidResponse({ battleId: 'R-1', nation: liubei(), cooldowns: {}, season: 11, tuning: T, bonuses: { grudges: { shu: 10 } } }).chance;
        assert.inRange(base - grudged, 0.0999, 0.1001, '扣 0.10');
    });

    suite.test('君主親征 hook：pickOverride 回傳的武將在答應時取代一般挑人', () => {
        let found: string | undefined;
        for (let i = 0; i < 200 && found === undefined; i++) {
            const r = rollAidResponse({
                battleId: `H-${i}`, nation: liubei(), cooldowns: {}, season: 1, tuning: T,
                pickOverride: () => 'royal_lord',
            });
            if (r.accept) found = r.generalId;
        }
        assert.equals('royal_lord', found ?? '', 'hook 生效');
    });

    return suite;
}
