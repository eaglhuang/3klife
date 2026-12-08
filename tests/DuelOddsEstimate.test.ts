import { assert, TestSuite } from './TestRunner';
import { estimateDuelOdds, shouldAutoAcceptDuel, type DuelOddsSide } from '../assets/scripts/core/systems/DuelOddsEstimate';
import { Faction } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const rules = { fleeRatio: 0.2, floorRatio: 0, critMultiplier: 1.5 };
const side = (over: Partial<DuelOddsSide> = {}): DuelOddsSide =>
    ({ hp: 1000, maxHp: 1000, attack: 80, critChance: 0.05, dodgeChance: 0.03, ...over });
const pct = (a: DuelOddsSide, b: DuelOddsSide, r = rules): number => Math.round(estimateDuelOdds(a, b, r) * 100);

/** 雙方同數值主將的真實戰鬥；rolls() 回傳建場之後亂數被取用的次數 */
function battle(): { ctrl: BattleController; player: GeneralUnit; enemy: GeneralUnit; rolls: () => number } {
    services().initialize();
    const make = (id: string, faction: Faction): GeneralUnit => new GeneralUnit({
        id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 0, str: 80, int: 80, lea: 80,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics',
    });
    const ctrl = new BattleController();
    const player = make('odds-player', Faction.Player);
    const enemy = make('odds-enemy', Faction.Enemy);
    ctrl.initBattle(player, enemy);
    let count = 0;
    services().session.setRandomSource(() => { count += 1; return 0.5; });
    return { ctrl, player, enemy, rolls: () => count };
}

export function createDuelOddsEstimateSuite(): TestSuite {
    const suite = new TestSuite('DuelOddsEstimate (單挑勝算對稱估計)');

    suite.test('雙方相同顯示 50%', () => {
        for (const hp of [1000, 500, 1]) assert.equals(50, pct(side({ hp }), side({ hp })));
    });

    suite.test('互換雙方相加為 1', () => {
        const a = side({ hp: 700, attack: 95, dodgeChance: 0.1 });
        const b = side({ attack: 70, critChance: 0.3 });
        assert.isTrue(Math.abs(estimateDuelOdds(a, b, rules) + estimateDuelOdds(b, a, rules) - 1) < 1e-9);
    });

    suite.test('攻擊高兩成約 67%，攻擊兩倍約 94%', () => {
        assert.equals(67, pct(side({ attack: 96 }), side()));
        assert.equals(94, pct(side({ attack: 160 }), side()));
    });

    suite.test('血量、暴擊、閃避越高勝算越高', () => {
        assert.isTrue(pct(side({ hp: 900 }), side()) < 50);
        assert.isTrue(pct(side({ critChance: 0.4 }), side()) > 50);
        assert.isTrue(pct(side({ dodgeChance: 0.3 }), side()) > 50);
    });

    suite.test('極端值夾在 5%～95%', () => {
        assert.equals(95, pct(side({ attack: 1e9 }), side({ attack: 1 })));
        assert.equals(5, pct(side({ hp: 1 }), side()));
    });

    suite.test('NaN、Infinity、負值不產生 NaN', () => {
        for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -5]) {
            const odds = estimateDuelOdds(side({ attack: bad, critChance: bad, dodgeChance: bad }), side(), rules);
            assert.isTrue(Number.isFinite(odds) && odds >= 0 && odds <= 1);
        }
        assert.equals(50, pct(side({ hp: 0 }), side({ hp: 0 })));
    });

    suite.test('教學戰血量下限：已在下限以下為 0%，對方在下限以下為 100%', () => {
        const tutorial = { ...rules, floorRatio: 0.3 };
        assert.equals(0, pct(side({ hp: 200 }), side(), tutorial));
        assert.equals(100, pct(side(), side({ hp: 200 }), tutorial));
    });

    suite.test('自動代打門檻：畫面顯示 60% 以上才接，59% 拒絕，NaN 拒絕', () => {
        assert.isTrue(shouldAutoAcceptDuel(0.95));
        assert.isTrue(shouldAutoAcceptDuel(0.595));
        assert.isFalse(shouldAutoAcceptDuel(0.594));
        assert.isFalse(shouldAutoAcceptDuel(0.5));
        assert.isFalse(shouldAutoAcceptDuel(Number.NaN));
    });

    // ─── 接線：真實 BattleController ───

    suite.test('接線：雙方同數值主將為 50%，且不擲骰、不改血量', () => {
        const { ctrl, player, enemy, rolls } = battle();
        assert.equals(0.5, ctrl.estimateDuelOdds(Faction.Player));
        assert.equals(0.5, ctrl.estimateDuelOdds(Faction.Enemy));
        assert.equals(0, rolls());
        assert.equals(player.maxHp, player.currentHp);
        assert.equals(enemy.maxHp, enemy.currentHp);
    });

    suite.test('接線：敵方越弱勝算越高、我方越弱勝算越低（防止再次算反）', () => {
        const weakEnemy = battle();
        weakEnemy.enemy.currentHp = weakEnemy.enemy.maxHp / 2;
        assert.isTrue(weakEnemy.ctrl.estimateDuelOdds(Faction.Player) > 0.5);
        const weakPlayer = battle();
        weakPlayer.player.currentHp = weakPlayer.player.maxHp / 2;
        assert.isTrue(weakPlayer.ctrl.estimateDuelOdds(Faction.Player) < 0.5);
    });

    return suite;
}
