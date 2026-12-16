/**
 * AllyAidFlow.test.ts — 盟軍援兵出發、戰後結算、休養、忙碌判定與 §5.4 虎符兵種（doc_spec_1596）
 * 涵蓋：commitAidStart 鎖武將與扣兵、§5.5 冷卻起算；settleAid 的 §6 邦交 Δ（勝利、立功、撤退、玩家撤退、被拖累）、
 * 撤退冷卻延長至 5 季、§14.2 休養、取消不動數值；§5.7 忙碌判定；rollAllyAidResponse 回傳 tallyId／troopType。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    AidNationInput,
    AidOfficer,
    AllyAidSave,
    AllyAidTuning,
    aidGeneralCooldownLeft,
    createDefaultAllyAidSave,
    rollAidResponse,
} from '../assets/scripts/core/systems/AllyAidDecision';
import {
    AidSettleOutcome,
    allyDispatchBlock,
    allyRosterSeasonsLeft,
    commitAidStart,
    isAllyBusyAtWar,
    loadAllyAidFlowTuning,
    rollAllyAidResponse,
    settleAid,
} from '../assets/scripts/core/systems/diplomacy/AllyAidFlow';

const AID_TUNING_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'world-stage', 'ally-aid-tuning.json');

function loadAidTuning(): AllyAidTuning {
    return JSON.parse(fs.readFileSync(AID_TUNING_PATH, 'utf8')) as AllyAidTuning;
}

const AID = loadAidTuning();
const FLOW = loadAllyAidFlowTuning();

function officers(...list: Array<[string, number, boolean?]>): AidOfficer[] {
    return list.map(([generalId, power, blocked]) => ({ generalId, power, blocked: !!blocked }));
}

function nation(over: Partial<AidNationInput> = {}): AidNationInput {
    return {
        nationId: 'shu',
        relation: 80,
        relationToEnemy: 0,
        personality: { aggression: 50, honor: 60, caution: 30 },
        troops: 5000,
        busyAtWar: false,
        recentLoss: false,
        pestersThisSeason: 0,
        officers: officers(['guan_yu', 90], ['zhang_fei', 85]),
        ...over,
    };
}

function outcome(over: Partial<AidSettleOutcome> = {}): AidSettleOutcome {
    return {
        battleId: 'B-1',
        nationId: 'shu',
        generalId: 'guan_yu',
        season: 10,
        result: 'win',
        deployed: true,
        allyStatus: 'intact',
        merit: false,
        playerRetreated: false,
        severity: 0.5,
        persona: { charm: 50, ambition: 50, honor: 50 },
        ...over,
    };
}

/** 盟友已派出過一次（武將在 season 季出發）的存檔。 */
function savedWithCommit(season: number): AllyAidSave {
    const r = commitAidStart(createDefaultAllyAidSave(), 'B-0', 'shu', 'guan_yu', season, {
        nationTroops: 5000,
        aidTuning: AID,
        flowTuning: FLOW,
    });
    if (!r.ok) throw new Error('fixture commit failed');
    return r.allyAid;
}

export function createAllyAidFlowSuite(): TestSuite {
    const suite = new TestSuite('AllyAidFlow');

    suite.test('commitAidStart：寫冷卻 lastAidSeason、鎖武將、扣兵，且不改傳入存檔', () => {
        const before = createDefaultAllyAidSave();
        const r = commitAidStart(before, 'B-1', 'shu', 'guan_yu', 10, { nationTroops: 5000, aidTuning: AID, flowTuning: FLOW });
        assert.isTrue(r.ok, '可以出發');
        if (!r.ok) return;
        assert.equals(10, r.allyAid.generalCooldowns.guan_yu.lastAidSeason, '冷卻從戰鬥開始那季起算');
        assert.equals(1, r.allyAid.generalCooldowns.guan_yu.count, 'count +1');
        assert.equals(5000 - FLOW.aidTroopsCommit, r.nationTroops, '扣掉出兵兵力');
        assert.equals('guan_yu', r.lock.generalId, '鎖住的武將');
        assert.equals(FLOW.aidTroopsCommit, r.lock.troopsCommitted, '鎖定紀錄留下扣兵數');
        assert.equals(0, Object.keys(before.generalCooldowns).length, '傳入存檔未被修改');
    });

    suite.test('commitAidStart：冷卻中或兵力不足時拒絕', () => {
        const saved = savedWithCommit(10);
        const cool = commitAidStart(saved, 'B-2', 'shu', 'guan_yu', 12, { nationTroops: 5000, aidTuning: AID, flowTuning: FLOW });
        assert.isTrue(!cool.ok && cool.reason === 'cooldown', '同一武將 2 季後仍在冷卻');
        const thin = commitAidStart(createDefaultAllyAidSave(), 'B-3', 'shu', 'zhang_fei', 10, { nationTroops: 500, aidTuning: AID, flowTuning: FLOW });
        assert.isTrue(!thin.ok && thin.reason === 'troops_thin', '兵力低於 minTroopsToSend');
    });

    suite.test('冷卻：出發後 4 季才可再派（§5.5）', () => {
        const saved = savedWithCommit(10);
        assert.equals(1, aidGeneralCooldownLeft(saved.generalCooldowns, 'guan_yu', 13, AID.cooldownSeasons), '第 3 季後還要 1 季');
        assert.equals(0, aidGeneralCooldownLeft(saved.generalCooldowns, 'guan_yu', 14, AID.cooldownSeasons), '第 4 季後可派');
    });

    suite.test('勝利且援軍到場：+5；立功再 +3', () => {
        const r = settleAid(createDefaultAllyAidSave(), { playerRelation: 50 }, outcome({ merit: true }), { aidTuning: AID, flowTuning: FLOW });
        assert.equals(50 + 5 + 3, r.world.playerRelation, '勝利 +5、立功 +3');
        assert.isTrue(r.relationDeltas.some((d) => d.key === 'win' && d.delta === 5), '有勝利 Δ');
        assert.isTrue(r.newsKeys.includes('ally.news.aid_arrived'), '日報：某某率軍來援');
        assert.isTrue(!r.grudgeTriggered, '勝利不記仇');
    });

    suite.test('打輸且援軍到場：依 §6 公式扣邦交；Δ ≤ −5 記仇', () => {
        // charm 100 → face 1；(2 + 6) × (0.6 + 0.4×0.5) = 6.4 → 6
        const r = settleAid(createDefaultAllyAidSave(), { playerRelation: 50 }, outcome({ result: 'lose', persona: { charm: 100, ambition: 50, honor: 40 } }), {
            aidTuning: AID,
            flowTuning: FLOW,
        });
        assert.equals(50 - 6, r.world.playerRelation, '打輸 −6');
        assert.isTrue(r.grudgeTriggered, 'Δ ≤ −5 觸發記仇');
    });

    suite.test('援軍被打到撤退：−2，冷卻延長至 5 季', () => {
        const saved = savedWithCommit(10);
        const r = settleAid(saved, { playerRelation: 50 }, outcome({ allyStatus: 'retreated' }), { aidTuning: AID, flowTuning: FLOW });
        assert.equals(50 + 5 - 2, r.world.playerRelation, '勝利 +5 撤退 −2');
        assert.equals(2, aidGeneralCooldownLeft(r.allyAid.generalCooldowns, 'guan_yu', 13, AID.cooldownSeasons), '第 3 季還要 2 季');
        assert.equals(1, aidGeneralCooldownLeft(r.allyAid.generalCooldowns, 'guan_yu', 14, AID.cooldownSeasons), '第 4 季還要 1 季');
        assert.equals(0, aidGeneralCooldownLeft(r.allyAid.generalCooldowns, 'guan_yu', 15, AID.cooldownSeasons), '從出發起 5 季後才可再派');
    });

    suite.test('盟軍武將被擊敗：休養以 2 季為準（不被一年冷卻拖長），一年冷卻欄位維持 4 季', () => {
        const saved = savedWithCommit(10);
        assert.equals(4, AID.cooldownSeasons, '答應援助後的一年冷卻不變');
        assert.equals(2, FLOW.allyInjuryRestSeasons, '被擊敗休養 2 季');
        const r = settleAid(saved, { playerRelation: 50 }, outcome({ allyStatus: 'defeated', result: 'lose' }), { aidTuning: AID, flowTuning: FLOW });
        assert.isTrue(r.newsKeys.includes('ally.news.ally_defeated_rest'), '休養日報 key');
        assert.equals(1, aidGeneralCooldownLeft(r.allyAid.generalCooldowns, 'guan_yu', 11, AID.cooldownSeasons), '戰鬥季後 1 季還在休養');
        assert.equals(0, aidGeneralCooldownLeft(r.allyAid.generalCooldowns, 'guan_yu', 12, AID.cooldownSeasons), '2 季後解除');
    });

    suite.test('答應援助後的一年冷卻：沒被擊敗時結算不縮短冷卻', () => {
        const saved = savedWithCommit(10);
        const r = settleAid(saved, { playerRelation: 50 }, outcome({ allyStatus: 'intact', result: 'win' }), { aidTuning: AID, flowTuning: FLOW });
        assert.equals(1, aidGeneralCooldownLeft(r.allyAid.generalCooldowns, 'guan_yu', 13, AID.cooldownSeasons));
        assert.equals(0, aidGeneralCooldownLeft(r.allyAid.generalCooldowns, 'guan_yu', 14, AID.cooldownSeasons));
    });

    suite.test('玩家中途撤退：−5；被拖累：敵方對盟友 −10，並發 ally_dragged', () => {
        const r = settleAid(
            createDefaultAllyAidSave(),
            { playerRelation: 50, enemyRelationToAlly: 10 },
            outcome({ playerRetreated: true, enemyNationId: 'wei' }),
            { aidTuning: AID, flowTuning: FLOW },
        );
        assert.equals(50 + 5 - 5, r.world.playerRelation, '勝利 +5、玩家撤退 −5');
        assert.equals(10 - 10, r.world.enemyRelationToAlly ?? 0, '敵方對盟友 −10');
        assert.isTrue(r.newsKeys.includes('ally_dragged'), '發被拖累事件');
    });

    suite.test('邦交一律夾在 −100～100', () => {
        const r = settleAid(createDefaultAllyAidSave(), { playerRelation: 99, enemyRelationToAlly: -95 }, outcome({ merit: true, enemyNationId: 'wei' }), {
            aidTuning: AID,
            flowTuning: FLOW,
        });
        assert.equals(100, r.world.playerRelation, '上限 100');
        assert.equals(-100, r.world.enemyRelationToAlly ?? 0, '下限 −100');
    });

    suite.test('沒到場不動邦交；取消不動任何數值，只記一筆 cancelled', () => {
        const saved = savedWithCommit(10);
        const notArrived = settleAid(saved, { playerRelation: 50 }, outcome({ deployed: false }), { aidTuning: AID, flowTuning: FLOW });
        assert.equals(50, notArrived.world.playerRelation, '未到場不動');
        const cancelled = settleAid(saved, { playerRelation: 50 }, outcome({ result: 'cancelled' }), { aidTuning: AID, flowTuning: FLOW });
        assert.equals(50, cancelled.world.playerRelation, '取消不動邦交');
        assert.equals('cancelled', cancelled.allyAid.history[cancelled.allyAid.history.length - 1].outcome, '歷史記 cancelled');
    });

    suite.test('history 只留最近 historyLimit 筆', () => {
        let save = createDefaultAllyAidSave();
        for (let i = 0; i < AID.historyLimit + 5; i++) {
            save = settleAid(save, { playerRelation: 0 }, outcome({ battleId: `H-${i}` }), { aidTuning: AID, flowTuning: FLOW }).allyAid;
        }
        assert.equals(AID.historyLimit, save.history.length, '上限');
        assert.equals(`H-${AID.historyLimit + 4}`, save.history[save.history.length - 1].battleId, '保留最新');
    });

    suite.test('§5.7 忙碌判定：有進行中宣戰、或 atWar 即忙；資料缺漏視為不忙', () => {
        assert.isTrue(!isAllyBusyAtWar(undefined), '無資料不忙');
        assert.isTrue(!isAllyBusyAtWar({}), '空事實不忙');
        assert.isTrue(isAllyBusyAtWar({ ongoingWarOrSortie: true }), '本季出兵或進行中宣戰');
        assert.isTrue(isAllyBusyAtWar({ atWarFlag: true }), 'atWar 旗標');
    });

    suite.test('派援：忙於戰事不再直接擋（12/11 裁決），改由係數降機率；係數 PM 暫定 0.4', () => {
        assert.equals(0.4, FLOW.busyAcceptCoefficient, 'ally-aid-flow-tuning.json 係數');
        const block = allyDispatchBlock({ nation: nation(), cooldowns: {}, season: 10, aidTuning: AID });
        assert.isTrue(block === null, '忙碌本身不產生阻擋');
    });

    suite.test('派援阻擋：名冊全在冷卻 → resting；名冊沒人 → no_general；§5.5 還要 N 季取最早', () => {
        const saved = savedWithCommit(10);
        const n = nation({ officers: officers(['guan_yu', 90], ['zhang_fei', 85]) });
        const resting = allyDispatchBlock({ nation: n, cooldowns: { ...saved.generalCooldowns, zhang_fei: { nationId: 'shu', lastAidSeason: 10, count: 1 } }, season: 11, aidTuning: AID });
        assert.equals('resting', resting ?? '', '兩人都在冷卻');
        assert.equals(2, allyRosterSeasonsLeft(n, { ...saved.generalCooldowns, zhang_fei: { nationId: 'shu', lastAidSeason: 9, count: 1 } }, 11, AID), '最早解除者還要 2 季（zhang_fei 9+4=13，第 11 季還要 2）');
        const none = allyDispatchBlock({ nation: nation({ officers: [] }), cooldowns: {}, season: 10, aidTuning: AID });
        assert.equals('no_general', none ?? '', '沒有武將');
    });

    suite.test('§5.4 回覆：忙碌時機率 = 無忙碌扣減的基礎機率 × 係數（不再扣 busyPenalty）；係數 0 永不答應；忙碌機率低於閒置', () => {
        const busyNation = nation({ relation: 95, personality: { aggression: 50, honor: 80, caution: 20 } });
        const idle = rollAllyAidResponse({ battleId: 'R-coef', nation: busyNation, cooldowns: {}, season: 10, aidTuning: AID, flowTuning: FLOW });
        const busy = rollAllyAidResponse({ battleId: 'R-coef', nation: busyNation, cooldowns: {}, season: 10, aidTuning: AID, flowTuning: FLOW, facts: { atWarFlag: true } });
        const base = rollAidResponse({ battleId: 'R-coef', nation: { ...busyNation, busyAtWar: false }, cooldowns: {}, season: 10, tuning: AID });
        assert.isTrue(Math.abs(busy.chance - base.chance * FLOW.busyAcceptCoefficient) < 1e-9, '忙碌機率乘係數');
        assert.isTrue(busy.chance < idle.chance, '忙碌機率較低');
        const zero = rollAllyAidResponse({ battleId: 'R-coef', nation: busyNation, cooldowns: {}, season: 10, aidTuning: AID, flowTuning: { ...FLOW, busyAcceptCoefficient: 0 }, facts: { atWarFlag: true } });
        assert.isTrue(!zero.accept && zero.chance === 0, '係數 0 等同不能派');
    });

    suite.test('§5.4 忙碌降機率：同一批種子下，係數 0.4 的答應數少於係數 1，且仍有機會答應', () => {
        const one = { ...FLOW, busyAcceptCoefficient: 1 };
        let withOne = 0;
        let withDefault = 0;
        for (let i = 0; i < 300; i++) {
            const args = {
                battleId: 'B-' + i,
                nation: nation({ relation: 95, personality: { aggression: 50, honor: 80, caution: 20 } }),
                cooldowns: {},
                season: 10,
                aidTuning: AID,
                facts: { atWarFlag: true },
            };
            if (rollAllyAidResponse({ ...args, flowTuning: one }).accept) withOne++;
            if (rollAllyAidResponse({ ...args, flowTuning: FLOW }).accept) withDefault++;
        }
        assert.isTrue(withDefault < withOne, '係數 0.4 答應較少');
        assert.isTrue(withDefault > 0, '係數 0.4 仍可答應');
    });

    suite.test('§5.4 回覆：答應時帶 tallyId 與虎符兵種', () => {

        let hit: ReturnType<typeof rollAllyAidResponse> | null = null;
        for (let i = 0; i < 300 && !hit; i++) {
            const r = rollAllyAidResponse({
                battleId: `R-${i}`,
                nation: nation({ relation: 95, personality: { aggression: 50, honor: 80, caution: 20 } }),
                cooldowns: {},
                season: 10,
                aidTuning: AID,
                flowTuning: FLOW,
                tallyOf: (gid) => (gid === 'guan_yu' ? { tallyId: 'tally_green_dragon', troopType: 'cavalry' } : undefined),
                troopAptitudeOf: () => ({ INFANTRY: 'S' }),
            });
            if (r.accept) hit = r;
        }
        assert.isTrue(hit !== null && hit.accept, '找得到一次答應');
        if (hit && hit.accept) {
            assert.equals('tally_green_dragon', hit.tallyId ?? '', '有虎符帶虎符');
            assert.equals('cavalry', hit.troopType ?? '', '虎符兵種');
        }
    });

    suite.test('§5.4 回覆：無虎符時取 troopAptitude 最高的兵種', () => {
        let hit: ReturnType<typeof rollAllyAidResponse> | null = null;
        for (let i = 0; i < 300 && !hit; i++) {
            const r = rollAllyAidResponse({
                battleId: `N-${i}`,
                nation: nation({ relation: 95, personality: { aggression: 50, honor: 80, caution: 20 } }),
                cooldowns: {},
                season: 10,
                aidTuning: AID,
                flowTuning: FLOW,
                troopAptitudeOf: () => ({ CAVALRY: 'B', INFANTRY: 'S', ARCHER: 'A' }),
            });
            if (r.accept) hit = r;
        }
        assert.isTrue(hit !== null && hit.accept, '找得到一次答應');
        if (hit && hit.accept) {
            assert.equals('infantry', hit.troopType ?? '', 'S 級步兵');
            assert.isTrue(hit.tallyId === undefined, '無虎符不帶 tallyId');
        }
    });

    return suite;
}
