/**
 * YearEndDefeatRollover — 年終守城打輸之後能不能跨年（功能完整度第 8 項）。
 *
 * 結論（服務層＋讀碼）：
 * - 勝、敗、平都記下「今年守過了」（GameSession.recordBattle），不可重打，下一次換季就進新的一年。
 * - 敗：民心 -3；大敗（主將倒下）另扣人口，第 1 年大敗只扣民心。出征折損的兵照一般出征結算。
 * - 兵與糧歸零也開得了戰：戰場補 1 隊保底步兵（grantDefenseGuardInfantry），不會因為沒兵卡住。
 * - 沒打完就離開（沒有結算）：守城仍是待打，可重打。
 * - 大敗（主將倒下）：第 1 年只扣民心，之後另扣人口；一樣能跨年。
 * - 換年遇到俘虜頁或頓悟卡：先等，收掉後接著換（頓悟卡單獨的情形在 EpiphanyOverlap）。
 * - 沒有任何武將能出戰：換季前提醒「城裡沒人留守」，確定就直接算失守（民心 -3、不扣人口）、照樣跨年。
 * 畫面版面與實際點擊不在這條測試範圍內。
 */
import { Faction } from '../assets/scripts/core/config/Constants';
import { ServiceLoader, services } from '../assets/scripts/core/managers/ServiceLoader';
import { BloodlineGraph } from '../assets/scripts/core/services/BloodlineGraph';
import { isYearEndDefenseDue, isYearEndRolloverPending } from '../assets/scripts/core/systems/YearEndDefense';
import { resolveDefenseTurnLimit, siegeDefenderOf } from '../assets/scripts/core/systems/DefenseBattle';
import { loadMissionDataBundle } from '../assets/scripts/core/mission/MissionLoader';
import { SortieSetupController } from '../assets/scripts/ui/core/SortieSetupController';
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
async function fightAndDoNothing(s: Services, leadFalls?: boolean): Promise<{ result: string; guard: boolean }> {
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
        defense: { moraleOnVictory: ctrl.defenseBattle.moraleOnVictory, playerGeneralsDown: leadFalls ?? ctrl.state.playerGeneral?.isDead() ?? false,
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

    suite.test('大敗（主將倒下）：首年只扣民心、之後另扣人口，都能跨年', () => withFreshGame(async (s) => {
        for (let year = 1; year <= 2; year++) {
            await toWinter(s);
            const morale = s.session.cityMorale;
            const population = s.session.cityPopulation;
            await fightAndDoNothing(s, true);
            assert.isTrue(s.session.cityMorale < morale, '大敗沒扣民心');
            if (year === 1) assert.equals(population, s.session.cityPopulation, '首年大敗不該扣人口');
            else assert.isTrue(s.session.cityPopulation < population, '第 2 年大敗沒扣人口');
            await expectNextYear(s);
        }
    }));

    suite.test('換年時俘虜頁開著、收掉後又有頓悟卡：兩個都收完才換年，只換一次', async () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const original = ServiceLoader.getInstance;
        ServiceLoader.getInstance = (() => ({ session: { gameTime: { currentYear: 1, currentSeason: 4 }, yearEndDefenseYear: 1 } })) as never;
        try {
            const state = { prisoner: true, epiphany: true };
            let advanced = 0;
            const scene = Object.create(LobbyScene.prototype);
            Object.defineProperty(scene, 'node', { value: { isValid: true } });
            Object.assign(scene, {
                _epiphanyCard: { get asking() { return state.epiphany; } },
                _windows: { isWaiting: () => false },
                _rolloverWaitsForPrisoner: false, _rolloverWaitsForEpiphany: false,
                _prisonerShowing: () => state.prisoner,
                _openMarriageProposalPopupIfPending: () => {},
                _onClickAdvanceSeason: async () => { advanced++; },
                _openCeremonyIfMissed: () => {},
            });
            await scene._resumeYearEndRollover();
            assert.equals(0, advanced, '俘虜頁還開著就換年了');
            state.prisoner = false;
            scene._afterPrisonerClosed();
            await Promise.resolve();
            assert.equals(0, advanced, '頓悟卡還開著就換年了');
            state.epiphany = false;
            scene._resumeRolloverAfterEpiphany();
            scene._resumeRolloverAfterEpiphany();
            await Promise.resolve();
            assert.equals(1, advanced);
        } finally { ServiceLoader.getInstance = original; }
    });

    // 待修：修好（任一條出路成立）後這條仍會通過，並可改成硬性斷言
    suite.test('可出戰武將全在大廳任務中：直接算失守、扣民心、照樣跨年', () => withFreshGame(async (s) => {
        const loaded = await loadMissionDataBundle(async (p: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources', `${p}.json`), 'utf8')));
        assert.isTrue(loaded.ok, '任務資料載不進來');
        if (!loaded.ok) return;
        s.session.bindMissionData(loaded.bundle, { gold: () => 100000, spend: () => true, grant: () => {} } as any);
        await toWinter(s);
        const service = s.session.missionService!;
        const board = service.getBoard({});
        assert.isTrue(board.ok, '任務牆打不開');
        if (!board.ok) return;
        for (const mission of board.value.missions) {
            await service.dispatch({ missionId: mission.id, generalIds: 'delegate', requestId: s.session.nextMissionRequestId() } as any);
        }
        const view = new SortieSetupController({ session: s.session, lookup: (key: string) => key } as any).getView();
        assert.equals(0, s.session.getDeployableGenerals().length);
        assert.isTrue(!view.enabled.btnConfirmSortie, '出戰鈕應該是停用的');
        const morale = s.session.cityMorale;
        const population = s.session.cityPopulation;
        assert.equals(-3, s.session.forfeitUndefendedYearEnd()!.moraleDelta);
        assert.isTrue(s.session.forfeitUndefendedYearEnd() === null, '第二次不能再扣');
        assert.equals(morale - 3, s.session.cityMorale);
        assert.equals(population, s.session.cityPopulation);
        assert.isTrue(!due(s), '今年不用再守');
    }));

    suite.test('有人能出戰不能直接算輸；沒人時算輸之後下一次換季進新年', () => withFreshGame(async (s) => {
        await toWinter(s);
        assert.isTrue(s.session.forfeitUndefendedYearEnd() === null);
        assert.isTrue(due(s));
        (s.session as unknown as { getDeployableGenerals: () => GeneralConfig[] }).getDeployableGenerals = () => [];
        const year = s.session.gameTime.currentYear;
        assert.equals('defeat', s.session.forfeitUndefendedYearEnd() ? 'defeat' : 'none');
        await s.session.advanceSeason(9_000);
        assert.equals(year + 1, s.session.gameTime.currentYear);
    }));

    suite.test('大廳兩個換季入口都先問沒人留守，再開守城', () => {
        const scene = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const guarded = scene.split('if (this._askUndefendedYearEnd()) return;\n            await this._startYearEndDefense();').length - 1;
        assert.equals(2, guarded);
    });

    return suite;
}
