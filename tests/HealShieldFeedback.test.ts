/**
 * HealShieldFeedback.test.ts — 治療與護盾回饋（PROG-2-10760，審計 1205 heal-dot）
 *
 * 1. 溢出治療的顯示數字是實際回復量（只改顯示，不改數值）。
 * 2. 團隊治療（奧義）會發 UnitHealed（teamRecover 旗標），數字是實際回復量。
 * 3. 護盾實際增加才發 ShieldGranted；已有更大護盾不發。
 * 4. DOT 音節流 reset 可讓同單位再響。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EVENT_NAMES } from '../assets/scripts/core/config/Constants';
import { SkillSourceType } from '../assets/scripts/shared/SkillRuntimeContract';
import { DotTickSfxThrottle } from '../assets/scripts/battle/shared/BattleAudio';
import { gainedHealAmount, shieldGrantedFloatText } from '../assets/scripts/battle/shared/HealShieldFeedback';
import { TestSuite, assert } from './TestRunner';

type Dispatcher = {
    dispatchDirectBattleSkill(skillId: string, sourceType: SkillSourceType, faction: Faction, options?: { ultimateId?: string }): { applied: boolean };
};

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 100, str: 90, int: 60, lea: 90,
        skillId: 'zhao-yun-pierce', battlePrimarySkillId: 'zhao-yun-pierce', tacticSlots: [], ultimateSlots: [], rebirthCount: 1,
    });
}

function troop(id: string, faction: Faction, lane: number, depth: number): TroopUnit {
    const unit = new TroopUnit(id, TroopType.Infantry, faction, { hp: 100000, attack: 10, defense: 1, moveRange: 0, attackRange: 1 });
    unit.moveTo(lane, depth);
    return unit;
}

function setup() {
    services().initialize();
    services().session.setRandomSource(() => 0.99);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    const mine = troop('p-1', Faction.Player, 0, 1);
    ctrl.state.addUnit(mine);
    for (let lane = 0; lane < 5; lane++) ctrl.state.addUnit(troop(`e-${lane}`, Faction.Enemy, lane, 6));
    const dispatcher = (ctrl as unknown as { skillDispatcher: Dispatcher }).skillDispatcher;
    return { mine, dispatcher };
}

function collect<T>(event: string): { items: T[]; off: () => void } {
    const items: T[] = [];
    const off = services().event.on(event, (payload: T) => { items.push(payload); });
    return { items, off: typeof off === 'function' ? off : () => undefined };
}

export function createHealShieldFeedbackSuite(): TestSuite {
    const suite = new TestSuite('HealShieldFeedback (治療與護盾回饋 PROG-2-10760)');
    const cast = (dispatcher: Dispatcher, ultimateId: string) =>
        dispatcher.dispatchDirectBattleSkill('zhao-yun-pierce', SkillSourceType.Ultimate, Faction.Player, { ultimateId });

    suite.test('gainedHealAmount：溢出不計，滿血為 0，不為負', () => {
        assert.equals(20000, gainedHealAmount(50000, 100000, 20000));
        assert.equals(10000, gainedHealAmount(90000, 100000, 20000));
        assert.equals(0, gainedHealAmount(100000, 100000, 20000));
        assert.equals(0, gainedHealAmount(120000, 100000, 5));
    });

    suite.test('shieldGrantedFloatText：增加量為 0 不飄；否則走 i18n key 帶數字', () => {
        assert.equals('', shieldGrantedFloatText(0, (k) => k));
        let seen = '';
        const text = shieldGrantedFloatText(15000, (k, ...args) => { seen = `${k}|${args.join(',')}`; return 'ok'; });
        assert.equals('ok', text);
        assert.equals('ui.battle.shield_granted.float|15000', seen);
    });

    suite.test('團隊治療：UnitHealed 數字是實際回復量，並帶 teamRecover 旗標', () => {
        const { mine, dispatcher } = setup();
        mine.takeDamage(50000);
        const heals = collect<{ unitId: string; amount: number; teamRecover?: boolean }>(EVENT_NAMES.UnitHealed);
        assert.isTrue(cast(dispatcher, 'ult-liu-bei-3').applied);
        heals.off();
        const mineHeal = heals.items.find((h) => h.unitId === mine.id);
        assert.isTrue(!!mineHeal, '團隊治療要發 UnitHealed');
        assert.equals(20000, mineHeal!.amount);
        assert.isTrue(mineHeal!.teamRecover === true);
        assert.equals(70000, mine.currentHp, '數值不變');
    });

    suite.test('團隊治療溢出：只飄實際回復的 10000，血量仍不越上限', () => {
        const { mine, dispatcher } = setup();
        mine.takeDamage(10000);
        const heals = collect<{ unitId: string; amount: number }>(EVENT_NAMES.UnitHealed);
        assert.isTrue(cast(dispatcher, 'ult-liu-bei-3').applied);
        heals.off();
        const mineHeal = heals.items.find((h) => h.unitId === mine.id);
        assert.equals(10000, mineHeal!.amount);
        assert.equals(100000, mine.currentHp);
    });

    suite.test('團隊護盾：護盾實際增加時發 ShieldGranted（amount 等於增加量）', () => {
        const { mine, dispatcher } = setup();
        const shields = collect<{ unitId: string; amount: number }>(EVENT_NAMES.ShieldGranted);
        assert.isTrue(cast(dispatcher, 'ult-sun-quan-4').applied);
        shields.off();
        const grant = shields.items.find((g) => g.unitId === mine.id);
        assert.isTrue(!!grant, '護盾增加要發 ShieldGranted');
        assert.equals(mine.shield, grant!.amount, '護盾由 0 增加，增加量即為目前護盾');
        assert.isTrue(grant!.amount > 0);
    });

    suite.test('DOT 音節流 reset 後同單位可再響', () => {
        const t = new DotTickSfxThrottle(1000);
        assert.isTrue(t.shouldPlay('u1', 0));
        assert.isFalse(t.shouldPlay('u1', 100));
        t.reset();
        assert.isTrue(t.shouldPlay('u1', 100));
    });

    return suite;
}
