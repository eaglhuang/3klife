// 副將放奧義用自己的精力、能力與每場一次額度（使用者裁決 2026-12-22）
import { TestSuite, assert } from './TestRunner';
import { BattleState } from '../assets/scripts/battle/models/BattleState';
import { BattleSkillDispatcher } from '../assets/scripts/battle/runtime/BattleSkillDispatcher';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { Faction, EVENT_NAMES } from '../assets/scripts/core/config/Constants';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { settleBattle, BATTLE_VITALITY_COST } from '../assets/scripts/core/systems/BattleRoster';
import { SkillSourceType } from '../assets/scripts/shared/SkillRuntimeContract';

const COST_PCT = 0.1;
const SKILL = 'zhang-fei-roar';

function general(id: string, vitality: number, str = 80): GeneralUnit {
    return new GeneralUnit({ id, name: id, faction: Faction.Player, hp: 100, gender: 'male', str, int: 50, vitality, maxVitality: 100 } as never);
}

function setup(commanderVitality: number) {
    const state = new BattleState();
    state.playerGeneral = general('main', commanderVitality, 100);
    const requests: Array<{ ultimateAttack?: number | null }> = [];
    const castersSeen: Array<string | undefined> = [];
    const dispatcher = new BattleSkillDispatcher({
        state,
        getPlayerGeneralUnitId: () => null,
        getEnemyGeneralUnitId: () => null,
        getUltimateVitalityCostPct: () => COST_PCT,
        getUltimateDamageDef: () => ({ slot: 1, scalingStat: 'str' }),
        getUltBasePowerTable: () => ({ 1: 100, 2: 200, 3: 300, 4: 400 }),
    } as never, {} as never);
    (dispatcher as unknown as { skillExecutor: unknown }).skillExecutor = {
        execute: (request: { battleSkillId: string }, ctx: { getCasterGeneral(f: Faction): GeneralUnit | null }) => {
            requests.push(request as never);
            castersSeen.push(ctx.getCasterGeneral(Faction.Player)?.id);
            return { requestId: 'r', battleSkillId: request.battleSkillId, applied: true, deltas: [], battleLogLines: [] };
        },
    };
    const cast = (casterGeneral?: GeneralUnit, quietBlock = false) => dispatcher.dispatchDirectBattleSkill(
        SKILL, SkillSourceType.Ultimate, Faction.Player, { ultimateId: 'ult-same', casterGeneral, quietBlock });
    return { state, cast, requests, castersSeen };
}

export function createDeputyOwnResourcesSuite(): TestSuite {
    const suite = new TestSuite('DeputyOwnResources (副將奧義算自己的)');

    suite.test('主將沒力、副將有力：主將放不出，副將放得出，只扣副將', () => {
        const { state, cast } = setup(0);
        const deputy = general('dep', 80);
        assert.equals('vitality-restricted', cast().blockedReason);
        assert.isTrue(cast(deputy).applied);
        assert.equals(70, deputy.vitality);
        assert.equals(0, state.playerGeneral!.vitality);
    });
    suite.test('副將沒力、主將有力：副將被擋，主將不受影響', () => {
        const { state, cast } = setup(80);
        assert.equals('vitality-restricted', cast(general('dep', 0)).blockedReason);
        assert.equals(80, state.playerGeneral!.vitality);
        assert.isTrue(cast().applied);
    });
    suite.test('同一招：主將、兩位副將各放一次都成功，各自第二次才擋', () => {
        const { cast } = setup(100);
        const a = general('dep-a', 100);
        const b = general('dep-b', 100);
        assert.isTrue(cast().applied);
        assert.isTrue(cast(a).applied);
        assert.isTrue(cast(b).applied);
        for (const who of [undefined, a, b]) assert.equals('ultimate-used', cast(who).blockedReason);
    });
    suite.test('威力與施放者用副將的能力，放完立刻回到主將', () => {
        const { cast, requests, castersSeen } = setup(100);
        cast(general('dep', 100, 40));
        cast();
        assert.equals('dep,main', castersSeen.join(','));
        assert.isTrue(requests[0].ultimateAttack! < requests[1].ultimateAttack!, `${requests[0].ultimateAttack} < ${requests[1].ultimateAttack}`);
    });
    suite.test('扣副將精力不發主將精力事件；已提示過就不再跳「精力不足」', () => {
        const { cast } = setup(100);
        const events: string[] = [];
        const offs = [
            services().event.on(EVENT_NAMES.GeneralVitalityChanged, () => events.push('vitality')),
            services().event.on(EVENT_NAMES.BattleSkillNotice, () => events.push('notice')),
        ];
        const tired = general('dep', 0);
        cast(tired);
        assert.equals('notice', events.join(','));
        cast(tired, true);
        assert.equals('notice', events.join(','));
        cast(general('dep2', 100));
        assert.isFalse(events.includes('vitality'));
        offs.forEach((off) => (off as unknown as () => void)?.());
    });
    suite.test('控制器：名冊那份資料不被改動，戰後只列有扣精力的副將', () => {
        const ctrl = new BattleController();
        const roster = { id: 'dep', name: '副將', hp: 100, vitality: 80, maxVitality: 100 };
        ctrl.configureDeputyAutoCast({ staff: roster, logistics: { id: 'dep2', name: '乙', hp: 100, vitality: 60, maxVitality: 100 } as never });
        assert.equals('{}', JSON.stringify(ctrl.getDeputyVitalityAfterBattle()));
        const auto = (ctrl as unknown as { deputyAuto: Map<string, { unit: GeneralUnit }> }).deputyAuto;
        auto.get('staff')!.unit.vitality = 70;
        assert.equals('{"dep":70}', JSON.stringify(ctrl.getDeputyVitalityAfterBattle()));
        assert.equals(80, roster.vitality);
    });
    suite.test('戰後：主將扣奧義再扣出戰消耗，副將只扣奧義且不記戰績，沒放招的人不變', () => {
        const g = (id: string) => ({ id, name: id, faction: Faction.Player, hp: 100, vitality: 100, maxVitality: 100 }) as never;
        const { roster, entries } = settleBattle([g('main'), g('dep'), g('idle')], {
            deployedIds: ['main'], result: 'player-win' as never, vitalityAfterBattle: { main: 90, dep: 85 },
        });
        const v = roster.map((r) => (r as unknown as { vitality: number }).vitality);
        assert.equals([90 - BATTLE_VITALITY_COST, 85, 100].join(','), v.join(','));
        assert.equals('main', entries.map((e) => e.generalId).join(','));
        assert.isTrue((roster[1] as unknown as { battleRecord?: unknown }).battleRecord === undefined);
    });
    return suite;
}
