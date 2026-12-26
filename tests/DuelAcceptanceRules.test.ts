/**
 * DuelAcceptanceRules — 單挑接受判定與拒戰代價（WBS NUM-02，PROG-2-0922）
 *
 * 規格：score = 0.45 × 防守方主將血量（currentHP / maxHP）+ 0.35 × 防守方場上分隊現存兵力 / 上限 + 0.2 × 戰力優勢（E-7 字面），score ≥ 0.58 接受；
 * 拒絕則防守方場上部隊士氣下降（不分敵我），不再減半。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { autoDuelReply, duelPercent } from '../assets/scripts/core/systems/DuelChoice';
import { castMorale, hasMoraleBuffTimer } from '../assets/scripts/battle/shared/Morale';
import { TestSuite, assert } from './TestRunner';

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 0, str: 80, int: 80, lea: 80,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics',
    });
}

function troop(id: string, faction: Faction, lane: number, depth: number): TroopUnit {
    const unit = new TroopUnit(id, TroopType.Infantry, faction, {
        hp: 100, attack: 30, defense: 10, moveRange: 1, attackRange: 1,
    });
    unit.moveTo(lane, depth);
    return unit;
}

/** 兩邊主將與若干隊伍的戰場；challengerHpRate / defenderHpRate 以血量比例設定主將狀態 */
function duelBattle(challengerTroops: number, defenderTroops: number, challengerHpRate: number, defenderHpRate: number): BattleController {
    services().initialize();
    // 0.99 = 閃躲／暴擊骰都不中；若用 0，每次閃躲都成功，單挑永遠打不出傷害而無限迴圈
    services().session.setRandomSource(() => 0.99);
    const ctrl = new BattleController();
    const challenger = general('challenger', Faction.Player);
    const defender = general('defender', Faction.Enemy);
    ctrl.initBattle(challenger, defender);
    challenger.currentHp = Math.floor(challenger.maxHp * challengerHpRate);
    defender.currentHp = Math.floor(defender.maxHp * defenderHpRate);
    for (let i = 0; i < challengerTroops; i += 1) ctrl.state.addUnit(troop(`p-${i}`, Faction.Player, 2, 1 + i));
    for (let i = 0; i < defenderTroops; i += 1) ctrl.state.addUnit(troop(`e-${i}`, Faction.Enemy, 2, 6 - i));
    return ctrl;
}

export function createDuelAcceptanceRulesSuite(): TestSuite {
    const suite = new TestSuite('DuelAcceptanceRules (單挑接受與拒絕懲罰 NUM-02)');

    suite.test('接受判定：挑戰方血量低、兵力少，防守方明顯占優 → score ≥ 0.58 接受', () => {
        const ctrl = duelBattle(0, 3, 0.1, 1);
        const result = ctrl['duelFlow'].evaluateDuelAcceptance(Faction.Player);
        assert.isTrue(result.score >= 0.58, `score=${result.score}`);
        assert.isTrue(result.accepted);
        assert.equals(Faction.Enemy, result.defenderFaction);
    });

    suite.test('接受判定：防守方主將與兵力都過半 → score < 0.58 拒絕（血量項、兵力項都是防守方自身現存 / 上限）', () => {
        const ctrl = duelBattle(3, 3, 1, 0.5);
        for (const unit of ctrl.state.units.values()) {
            if (unit.faction === Faction.Enemy) unit.currentHp = unit.maxHp / 2;
        }
        const result = ctrl['duelFlow'].evaluateDuelAcceptance(Faction.Player);
        assert.isTrue(result.score < 0.58, `score=${result.score}`);
        assert.isFalse(result.accepted);
    });

    suite.test('兵力項只看防守方自身：防守方 1 隊滿編對挑戰方 5 隊，兵力項仍為 1 → 接受（PROG-2-9384）', () => {
        const ctrl = duelBattle(5, 1, 1, 1);
        const result = ctrl['duelFlow'].evaluateDuelAcceptance(Faction.Player);
        // 0.45 × 1 + 0.35 × 1 + 0.2 × 戰力占比；舊寫法（雙方占比 1/6）會落在 0.58 以下
        assert.isTrue(result.score >= 0.8, `score=${result.score}`);
        assert.isTrue(result.accepted);
    });

    suite.test('兵力項：防守方場上沒有分隊時為 0', () => {
        const withTroop = duelBattle(1, 1, 1, 1)['duelFlow'].evaluateDuelAcceptance(Faction.Player).score;
        const noTroop = duelBattle(1, 0, 1, 1)['duelFlow'].evaluateDuelAcceptance(Faction.Player).score;
        assert.isTrue(withTroop - noTroop >= 0.35, `with=${withTroop} no=${noTroop}`);
    });

    suite.test('敵方拒戰：只掉士氣 5，血量與主將不減，單挑機會用掉', () => {
        const ctrl = duelBattle(3, 2, 1, 1);
        const enemyTroop = [...ctrl.state.units.values()].find(unit => unit.faction === Faction.Enemy)!;
        const playerTroop = [...ctrl.state.units.values()].find(unit => unit.faction === Faction.Player)!;
        const maxHpBefore = enemyTroop.getEffectiveMaxHp();
        const generalHpBefore = ctrl.state.enemyGeneral!.currentHp;

        ctrl.resolveDuelChallenge(Faction.Player, false);

        assert.equals(-5, enemyTroop.morale);
        assert.equals(0, playerTroop.morale);
        assert.equals(maxHpBefore, enemyTroop.getEffectiveMaxHp());
        assert.equals(generalHpBefore, ctrl.state.enemyGeneral!.currentHp);
        assert.isTrue(ctrl.isDuelChallengeResolved());
    });

    suite.test('代打：主動挑與接叫陣各有門檻（預設都 40%）', () => {
        assert.equals('duel', autoDuelReply('player', duelPercent(0.395)));
        assert.equals('decline', autoDuelReply('player', duelPercent(0.394)));
        assert.equals('decline', autoDuelReply('player', duelPercent(Number.NaN)));
        assert.equals('duel', autoDuelReply('enemy', 40));
        assert.equals('decline', autoDuelReply('enemy', 39));
    });

    suite.test('接受後不套用懲罰：防守方攻擊與最大 HP 維持原值', () => {
        const ctrl = duelBattle(0, 3, 0.1, 1);
        const enemyTroop = [...ctrl.state.units.values()].find(unit => unit.faction === Faction.Enemy)!;
        // 看懲罰寫入的欄位（attackBonus），不看含士氣的有效攻擊：單挑勝方會全軍士氣拉滿（PROG-2-9369）
        const attackBefore = enemyTroop.attackBonus;
        const maxHpBefore = enemyTroop.getEffectiveMaxHp();

        ctrl.resolveDuelChallenge(Faction.Player, true);

        assert.equals(attackBefore, enemyTroop.attackBonus);
        assert.equals(maxHpBefore, enemyTroop.getEffectiveMaxHp());
    });

    suite.test('避戰（敵將叫陣）：只掉士氣 5、不減半，之後我方仍可主動挑', () => {
        const ctrl = duelBattle(3, 2, 1, 1);
        const mine = [...ctrl.state.units.values()].find(unit => unit.faction === Faction.Player)!;
        const hpBefore = mine.getEffectiveMaxHp();
        const generalHpBefore = ctrl.state.playerGeneral!.currentHp;

        ctrl.resolveDuelChallenge(Faction.Enemy, false);

        assert.equals(-5, mine.morale);
        assert.equals(hpBefore, mine.getEffectiveMaxHp());
        assert.equals(generalHpBefore, ctrl.state.playerGeneral!.currentHp);
        assert.isFalse(ctrl.isDuelChallengeResolved());
    });

    suite.test('我方主將走到敵陣前要先問：避戰不結算、同回合不再問、舊 id 無效、選擇有紀錄', () => {
        const ctrl = duelBattle(1, 1, 1, 1);
        const flow = ctrl['duelFlow'];
        const request = flow.offerDuelChoice(true, () => false)!;
        assert.equals('player', request.initiator);
        assert.equals(0, request.declineMoraleCost);
        assert.equals(request.id, flow.offerDuelChoice(true, () => false)!.id);
        assert.equals(null, flow.takeDuelChoice(request.id + 1, 'duel'));
        assert.equals('ongoing', ctrl.answerDuelChoice(request.id, 'decline'));
        assert.equals(null, flow.offerDuelChoice(true, () => false));
        assert.equals(1, ctrl.getDuelChoiceLog().length);
        assert.isFalse(ctrl.isDuelChallengeResolved());
    });

    suite.test('敵將叫陣：第 3 回合起、一場一次', () => {
        const ctrl = duelBattle(1, 1, 1, 1);
        const flow = ctrl['duelFlow'];
        assert.equals(null, flow.offerDuelChoice(false, () => true), '第 1 回合不叫陣');
        const battle = services().battle;
        const original = battle.getSnapshot;
        battle.getSnapshot = () => ({ ...original.call(battle), turn: 3 });
        try {
            const request = flow.offerDuelChoice(false, () => true)!;
            assert.equals('enemy', request.initiator);
            assert.equals(5, request.declineMoraleCost);
            ctrl.answerDuelChoice(request.id, 'decline');
            assert.equals(null, flow.offerDuelChoice(false, () => true));
        } finally {
            battle.getSnapshot = original;
        }
    });

    suite.test('戰鬥已結束不再問也不叫陣', () => {
        const ctrl = duelBattle(1, 1, 1, 1);
        ctrl.state.battleEndAnnounced = true;
        assert.equals(null, ctrl['duelFlow'].offerDuelChoice(true, () => true));
    });

    suite.test('我方那一問一場只問一次；同一回合不接著叫陣；扣士氣不延長原有增益', () => {
        const ctrl = duelBattle(1, 1, 1, 1);
        const flow = ctrl['duelFlow'];
        const battle = services().battle;
        const original = battle.getSnapshot;
        let turn = 3;
        battle.getSnapshot = () => ({ ...original.call(battle), turn });
        try {
            ctrl.answerDuelChoice(flow.offerDuelChoice(true, () => true)!.id, 'decline');
            assert.equals(null, flow.offerDuelChoice(true, () => true), '同回合');
            turn = 4;
            const call = flow.offerDuelChoice(true, () => true)!;
            assert.equals('enemy', call.initiator);
            const mine = [...ctrl.state.units.values()].find(unit => unit.faction === Faction.Player)!;
            mine.morale = 20; mine.moraleTurns = 1;
            ctrl.answerDuelChoice(call.id, 'decline');
            assert.equals(15, mine.morale);
            assert.equals(1, mine.moraleTurns);
        } finally {
            battle.getSnapshot = original;
        }
    });

    suite.test('避戰扣士氣後，下一次鼓舞照樣套用（扣分的計時不擋鼓舞）', () => {
        const ctrl = duelBattle(1, 1, 1, 1);
        ctrl.resolveDuelChallenge(Faction.Enemy, false);
        const mine = [...ctrl.state.units.values()].find(unit => unit.faction === Faction.Player)!;
        castMorale(mine, 20);
        assert.equals(20, mine.morale);
        castMorale(mine, 30);
        assert.equals(20, mine.morale, '鼓舞生效中仍照舊只刷新回合');
    });

    suite.test('扣分後被別的招式改了士氣，就當成一般計時：鼓舞不再蓋掉它', () => {
        const ctrl = duelBattle(1, 1, 1, 1);
        ctrl.resolveDuelChallenge(Faction.Enemy, false);
        const mine = [...ctrl.state.units.values()].find(unit => unit.faction === Faction.Player)!;
        assert.isFalse(hasMoraleBuffTimer(mine));
        mine.morale = 100;
        castMorale(mine, 20);
        assert.equals(100, mine.morale);
    });

    return suite;
}
