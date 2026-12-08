/**
 * BattleUltimateUsageReset.test.ts ── 奧義「每場一次」的使用紀錄重置（BattleSkillDispatcher.resetUltimateUsage）
 *
 * 覆蓋：同一奧義施放後本場不可再施放（被擋）；resetUltimateUsage 清空後可再施放；
 * 新戰場 initBattle 時自動重置。
 */
import { EVENT_NAMES, Faction } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { seedUltimateDataForHeadless } from '../assets/scripts/battle/views/BattleSceneLoader';
import { SkillSourceType } from '../assets/scripts/shared/SkillRuntimeContract';
import { TestSuite, assert } from './TestRunner';

const SHARED_SKILL = 'cao-cao-revelry';
const ULT_A = 'reset-ult-a';

function hero(id: string): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction: Faction.Player, hp: 100000, maxSp: 100, initialSp: 100, str: 60, int: 60, lea: 60,
        skillId: SHARED_SKILL, battlePrimarySkillId: SHARED_SKILL, tacticSlots: [],
        ultimateSlots: [{ slot: 1, ultimateId: ULT_A, unlockReincarnation: 1 }],
        rebirthCount: 1,
    });
}

function foe(id: string): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction: Faction.Enemy, hp: 100000, maxSp: 100, initialSp: 0, str: 60, int: 60, lea: 60,
        tacticSlots: [], ultimateSlots: [], rebirthCount: 1,
    });
}

/** 上場並把 SP 補滿，讓奧義的 SP 條件不成為阻擋原因 */
function startWith(ctrl: BattleController, h: GeneralUnit): void {
    ctrl.initBattle(h, foe(`${h.id}-foe`));
    ctrl.placeGeneralOnBoard(2, 2);
    h.currentSp = 100;
}

function castUltimate(ctrl: BattleController, h: GeneralUnit): boolean {
    h.currentSp = 100;
    return ctrl.triggerPlayerBattleSkill(SHARED_SKILL, SkillSourceType.Ultimate, { ultimateId: ULT_A });
}

function seed(): void {
    seedUltimateDataForHeadless([
        { id: ULT_A, name: 'A', slot: 1, unlockReincarnation: 1, battleSkillId: SHARED_SKILL },
    ], {});
}

function dispatcherOf(ctrl: BattleController): { resetUltimateUsage(): void } {
    return (ctrl as unknown as { skillDispatcher: { resetUltimateUsage(): void } }).skillDispatcher;
}

export function createBattleUltimateUsageResetSuite(): TestSuite {
    const suite = new TestSuite('BattleUltimateUsageReset (奧義每場一次的重置)');

    suite.test('同一奧義施放後，本場再次施放會被擋', () => {
        seed();
        services().initialize();
        services().session.setRandomSource(() => 0.99);
        const ctrl = new BattleController();
        const h = hero('reset-p1');
        startWith(ctrl, h);

        let applied = 0;
        const off = services().event.on(EVENT_NAMES.GeneralSkillUsed, (d?: { faction: Faction; sourceType?: SkillSourceType }) => {
            if (d?.faction === Faction.Player && d.sourceType === SkillSourceType.Ultimate) applied += 1;
        }) as () => void;

        assert.isTrue(castUltimate(ctrl, h), '第一次應施放成功');
        assert.isFalse(castUltimate(ctrl, h), '同場第二次應被擋');
        off();
        assert.equals(1, applied, '只應真正施放一次');
    });

    suite.test('resetUltimateUsage 清空使用紀錄後，同一奧義可再次施放', () => {
        seed();
        services().initialize();
        services().session.setRandomSource(() => 0.99);
        const ctrl = new BattleController();
        const h = hero('reset-p2');
        startWith(ctrl, h);

        assert.isTrue(castUltimate(ctrl, h));
        assert.isFalse(castUltimate(ctrl, h));
        dispatcherOf(ctrl).resetUltimateUsage();
        assert.isTrue(castUltimate(ctrl, h), '重置後應可再施放');
    });

    suite.test('新戰場 initBattle 會自動重置奧義使用紀錄', () => {
        seed();
        services().initialize();
        services().session.setRandomSource(() => 0.99);
        const ctrl = new BattleController();
        const first = hero('reset-p3a');
        startWith(ctrl, first);
        assert.isTrue(castUltimate(ctrl, first));

        const second = hero('reset-p3b');
        startWith(ctrl, second);
        assert.isTrue(castUltimate(ctrl, second), '新戰場開始後應可再施放同一奧義');
    });

    return suite;
}
