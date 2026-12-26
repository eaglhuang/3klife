import { assert, TestSuite } from './TestRunner';
import { estimateDuelOdds, type DuelOddsSide } from '../assets/scripts/core/systems/DuelOddsEstimate';
import { Faction } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const rules = { fleeRatio: 0.2, floorRatio: 0, critMultiplier: 1.5, maxRounds: 50 };
const side = (over: Partial<DuelOddsSide> = {}): DuelOddsSide =>
    ({ hp: 1000, maxHp: 1000, attack: 80, critChance: 0.05, dodgeChance: 0.03, ...over });
const pct = (a: DuelOddsSide, b: DuelOddsSide, r = rules, first = true): number => Math.round(estimateDuelOdds(a, b, r, first) * 100);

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
    const suite = new TestSuite('DuelOddsEstimate (單挑勝算分先後手)');

    suite.test('雙方相同：先出手的一方較占便宜', () => {
        assert.isTrue(pct(side(), side()) > 50);
        assert.isTrue(pct(side(), side(), rules, false) < 50);
    });

    suite.test('互換雙方（先後手一起換）相加為 1', () => {
        const a = side({ hp: 700, attack: 95, dodgeChance: 0.1 });
        const b = side({ attack: 70, critChance: 0.3 });
        assert.isTrue(Math.abs(estimateDuelOdds(a, b, rules, true) + estimateDuelOdds(b, a, rules, false) - 1) < 1e-9);
    });

    suite.test('沒有閃避與暴擊時結果是確定的：同樣三下分勝負，先手贏', () => {
        const flat = side({ attack: 300, critChance: 0, dodgeChance: 0 });
        assert.equals(100, pct(flat, flat));
        assert.equals(0, pct(flat, flat, rules, false));
    });

    suite.test('血量、攻擊、暴擊、閃避越高勝算越高', () => {
        const base = pct(side(), side());
        assert.isTrue(pct(side({ hp: 800 }), side()) < base);
        assert.isTrue(pct(side({ attack: 96 }), side()) > base);
        assert.isTrue(pct(side({ critChance: 0.4 }), side()) > base);
        assert.isTrue(pct(side({ dodgeChance: 0.3 }), side()) > base);
    });

    suite.test('NaN、Infinity、負值不產生 NaN', () => {
        for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -5]) {
            const odds = estimateDuelOdds(side({ attack: bad, critChance: bad, dodgeChance: bad }), side(), rules, true);
            assert.isTrue(Number.isFinite(odds) && odds >= 0 && odds <= 1);
        }
        assert.equals(50, pct(side({ hp: 0 }), side({ hp: 0 })));
    });

    suite.test('教學戰血量下限：已在下限以下為 0%，對方在下限以下為 100%', () => {
        const tutorial = { ...rules, floorRatio: 0.3 };
        assert.equals(0, pct(side({ hp: 200 }), side(), tutorial));
        assert.equals(100, pct(side(), side({ hp: 200 }), tutorial));
    });

    // ─── 接線：真實 BattleController ───

    suite.test('接線：不擲骰、不改血量；敵方越弱勝算越高', () => {
        const { ctrl, player, enemy, rolls } = battle();
        const even = ctrl.estimateDuelOdds(Faction.Player, Faction.Player);
        assert.equals(0, rolls());
        assert.equals(player.maxHp, player.currentHp);
        assert.equals(enemy.maxHp, enemy.currentHp);
        enemy.currentHp = enemy.maxHp / 2;
        assert.isTrue(ctrl.estimateDuelOdds(Faction.Player, Faction.Player) > even);
    });

    suite.test('算出來的勝算要對得上實際結算（先手、後手各打 3000 場，差 3 個百分點內）', () => {
        for (const challenger of [Faction.Player, Faction.Enemy]) {
            let shown = 0;
            let wins = 0;
            let seed = 12345;
            const N = 3000;
            const { ctrl, player, enemy } = battle();
            services().session.setRandomSource(() => (seed = (seed * 48271) % 2147483647) / 2147483647);
            for (let i = 0; i < N; i += 1) {
                player.currentHp = 800;
                enemy.currentHp = enemy.maxHp;
                ctrl.state.generalCaptures.clear();
                if (i === 0) shown = ctrl.estimateDuelOdds(Faction.Player, challenger);
                ctrl['duelFlow'].resolveDuelChallenge(challenger, true);
                const winner = ctrl.getLastDuelWinner();
                if (winner === Faction.Player || (winner === null && enemy.currentHp <= 0)) wins += 1;
            }
            assert.isTrue(Math.abs(wins / N - shown) < 0.03, `${challenger} 顯示 ${shown.toFixed(3)} 實際 ${(wins / N).toFixed(3)}`);
        }
    });

    return suite;
}
