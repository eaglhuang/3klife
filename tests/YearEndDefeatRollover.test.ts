/**
 * YearEndDefeatRollover — 年終守城打輸之後能不能跨年（功能完整度第 8 項）。
 *
 * 結論（服務層＋讀碼）：
 * - 勝、敗、平都記下「今年守過了」（GameSession.recordBattle），不可重打，下一次換季就進新的一年。
 * - 敗：民心 -3；大敗（主將倒下）另扣人口，第 1 年大敗只扣民心。出征折損的兵照一般出征結算。
 * - 兵與糧歸零也開得了戰：戰場補 1 隊保底步兵（grantDefenseGuardInfantry），不會因為沒兵卡住。
 * - 沒打完就離開（沒有結算）：守城仍是待打，可重打。
 * 畫面（大廳自動換年、彈窗順序）不在這條測試範圍內。
 */
import { Faction } from '../assets/scripts/core/config/Constants';
import { ServiceLoader, services } from '../assets/scripts/core/managers/ServiceLoader';
import { BloodlineGraph } from '../assets/scripts/core/services/BloodlineGraph';
import { isYearEndDefenseDue, isYearEndRolloverPending } from '../assets/scripts/core/systems/YearEndDefense';
import { resolveDefenseTurnLimit, siegeDefenderOf } from '../assets/scripts/core/systems/DefenseBattle';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { createGeneral } from '../assets/scripts/battle/views/BattleSceneLoader';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { TestSuite, assert } from './TestRunner';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');
const data = (name: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data', name), 'utf8'));
type Services = ReturnType<typeof services>;

async function withFreshGame(run: (s: Services) => Promise<void>): Promise<void> {
    const holder = ServiceLoader as unknown as { instance: ServiceLoader | null };
    const previous = holder.instance;
    holder.instance = null;
    BloodlineGraph.getInstance().clear();
    try {
        const s = services();
        s.useEphemeralStorage();
        s.initialize();
        let seed = 5;
        s.session.setRandomSource(() => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; });
        await s.session.startNewGameWithStarters(5, data('generals.json') as GeneralConfig[], { beautyGeneralId: 'diao-chan' });
        await run(s);
    } finally {
        holder.instance = previous;
        BloodlineGraph.getInstance().clear();
    }
}

const due = (s: Services) => isYearEndDefenseDue(s.session.gameTime, s.session.yearEndDefenseYear);

async function toWinter(s: Services): Promise<void> {
    for (let i = 0; i < 4 && s.session.gameTime.currentSeason !== 4; i++) await s.session.advanceSeason(i * 1000);
    assert.equals(4, s.session.gameTime.currentSeason, '到不了第 4 季');
    assert.isTrue(due(s), '第 4 季應該要先守城');
}

/** 照戰場場景的接法開守城戰，玩家什麼都不做直到分出勝負，再照結算的接法記帳 */
async function fightAndDoNothing(s: Services): Promise<{ result: string; guard: boolean }> {
    const encounter = data('encounters.json').encounters.find((e: any) => e.id === 'defense-tier-1');
    const lead = s.session.resolveLeadGeneralId('zhang-fei');
    const hero = await createGeneral(lead, Faction.Player);
    const enemy = await createGeneral(encounter.enemyGeneralId, Faction.Enemy);
    const ctrl = new BattleController();
    ctrl.configureSiegeDefender(siegeDefenderOf(encounter.battleKind));
    ctrl.initBattle(hero, enemy);
    ctrl.applyEnemyInitialDeployment(encounter.enemyInitialDeployment);
    const limit = resolveDefenseTurnLimit(encounter, await ctrl.loadDefenseBattleConfig());
    ctrl.configureEncounterTurnLimit(limit.turnLimit, limit.timeUpRule);
    ctrl.applyDefenseFortress();
    const input = s.session.getSortieInput(lead);
    assert.isTrue(!!input, '主將沒有出征帳本');
    ctrl.configureSortie(input!);
    const guard = ctrl.grantDefenseGuardInfantry();
    let result: string = 'ongoing';
    for (let turn = 0; turn < 100 && result === 'ongoing'; turn++) {
        result = ctrl.resolvePlayerTurn();
        if (result === 'ongoing') result = ctrl.resolveEnemyTurn();
        if (result === 'ongoing') result = ctrl.finalizeEnemyTurn();
    }
    assert.isTrue(result !== 'ongoing', '守城戰分不出勝負');
    const sortie = ctrl.finishSortie(s.session.military.cityTroops, s.session.military.recruitRegen);
    await s.session.recordBattle([lead], result as any, {
        sortie,
        defense: { moraleOnVictory: ctrl.defenseBattle.moraleOnVictory, playerGeneralsDown: ctrl.state.playerGeneral?.isDead() ?? false,
            defeatMoraleDelta: ctrl.defenseBattle.defeatMoraleDelta, routPopulationLossRatio: ctrl.defenseBattle.routPopulationLossRatio },
    });
    return { result, guard };
}

async function expectNextYear(s: Services): Promise<void> {
    const year = s.session.gameTime.currentYear;
    assert.isFalse(due(s), '打過了還要求再守一次');
    assert.isTrue(isYearEndRolloverPending(s.session.gameTime, s.session.yearEndDefenseYear), '打完應該等著換年');
    await s.session.advanceSeason(999000 + year);
    assert.equals(year + 1, s.session.gameTime.currentYear, '沒有跨到下一年');
    assert.equals(1, s.session.gameTime.currentSeason);
}

export function createYearEndDefeatRolloverSuite(): TestSuite {
    const suite = new TestSuite('YearEndDefeatRollover (年終守城戰敗後跨年)');

    suite.test('連輸兩年：每次都能跨年，隔年冬天照常再守', () => withFreshGame(async (s) => {
        for (let year = 1; year <= 2; year++) {
            await toWinter(s);
            const morale = s.session.cityMorale;
            const { result } = await fightAndDoNothing(s);
            assert.equals('enemy-win', result, `第 ${year} 年不出手應該守不住`);
            assert.isTrue(s.session.cityMorale < morale, '戰敗沒扣民心');
            await expectNextYear(s);
        }
    }));

    suite.test('兵與糧歸零：拿到保底步兵、打得完、能跨年', () => withFreshGame(async (s) => {
        await toWinter(s);
        const inner = s.session as unknown as { _military: { cityTroops: number; food: number } };
        inner._military = { ...inner._military, cityTroops: 0, food: 0 };
        const { guard } = await fightAndDoNothing(s);
        assert.isTrue(guard, '沒兵沒糧時沒給保底步兵');
        await expectNextYear(s);
    }));

    suite.test('沒打完就離開：仍是待打，可以重打', () => withFreshGame(async (s) => {
        await toWinter(s);
        await s.session.save();
        assert.isTrue(await s.session.load());
        assert.isTrue(due(s), '沒結算卻算守過了');
        await fightAndDoNothing(s);
        await expectNextYear(s);
    }));

    suite.test('輸掉後存檔再讀檔，仍記得今年守過', () => withFreshGame(async (s) => {
        await toWinter(s);
        await fightAndDoNothing(s);
        await s.session.save();
        assert.isTrue(await s.session.load());
        await expectNextYear(s);
    }));

    return suite;
}
