/**
 * HealShieldFeedback.test.ts — 治療與護盾回饋（PROG-2-10760，審計 1205 heal-dot）
 *
 * 只改顯示與事件，不改數值：
 * 1. 團隊治療（奧義）會發 UnitHealed（teamRecover 旗標），數字是實際回復量（溢出不計）。
 * 2. 護盾實際增加才發 ShieldGranted。
 * 3. 數值不變：同一個種子，有沒有人聽事件，施放後血量與護盾完全一樣；也等於改動前的固定數字。
 * 4. 一般治療（醫護兵、治療技）的 UnitHealed.amount 仍是原本的治療量（溢出時也不縮）。
 */
import { seedUltimateDataForHeadless } from '../assets/scripts/battle/views/BattleSceneLoader';
import { Faction, TroopType, EVENT_NAMES } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { SkillSourceType } from '../assets/scripts/shared/SkillRuntimeContract';
import { DotTickSfxThrottle } from '../assets/scripts/battle/shared/BattleAudio';
import { shieldGrantedFloatText } from '../assets/scripts/battle/shared/HealShieldFeedback';
import { TestSuite, assert } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';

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
    // 奧義資料表是模組層快取：別的測試檔灌過正式資料會改變治療量，這裡固定回到未載入狀態
    seedUltimateDataForHeadless([], {});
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

    suite.test('shieldGrantedFloatText：增加量為 0 不飄；否則走 tr 並帶數字，缺譯退回中文原文', () => {
        assert.equals('', shieldGrantedFloatText(0, (k) => k));
        let seen = '';
        const text = shieldGrantedFloatText(15000, (k, zh, ...args) => { seen = `${k}|${zh}|${args.join(',')}`; return 'ok'; });
        assert.equals('ok', text);
        assert.equals('ui.battle.shield_granted.float|護盾 +{0}|15000', seen);
    });

    suite.test('團隊治療：UnitHealed 數字是實際回復量，並帶 teamRecover 旗標', () => {
        const { mine, dispatcher } = setup();
        mine.takeDamage(50000);
        const heals = collect<{ unitId: string; amount: number; teamRecover?: boolean }>(EVENT_NAMES.UnitHealed);
        assert.isTrue(cast(dispatcher, 'ult-liu-bei-3').applied);
        heals.off();
        const mineHeal = heals.items.find((h) => h.unitId === mine.id);
        assert.isTrue(!!mineHeal, '團隊治療要發 UnitHealed');
        assert.equals(40000, mineHeal!.amount);
        assert.isTrue(mineHeal!.teamRecover === true);
        assert.equals(90000, mine.currentHp, '數值不變');
    });

    suite.test('團隊治療溢出：綠字只飄實際回復的 10000，血量仍不越上限', () => {
        const { mine, dispatcher } = setup();
        mine.takeDamage(10000);
        const heals = collect<{ unitId: string; amount: number }>(EVENT_NAMES.UnitHealed);
        assert.isTrue(cast(dispatcher, 'ult-liu-bei-3').applied);
        heals.off();
        assert.equals(10000, heals.items.find((h) => h.unitId === mine.id)!.amount);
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

    suite.test('數值不變：同種子下有無事件監聽，施放後血量與護盾完全相同（且等於改動前的固定值）', () => {
        const runOnce = (listen: boolean) => {
            const { mine, dispatcher } = setup();
            mine.takeDamage(50000);
            const offs = listen ? [collect(EVENT_NAMES.UnitHealed), collect(EVENT_NAMES.ShieldGranted)] : [];
            cast(dispatcher, 'ult-liu-bei-3');
            cast(dispatcher, 'ult-sun-quan-4');
            offs.forEach((o) => o.off());
            return { hp: mine.currentHp, shield: mine.shield };
        };
        const a = runOnce(false);
        const b = runOnce(true);
        assert.equals(a.hp, b.hp);
        assert.equals(a.shield, b.shield);
        assert.equals(EXPECTED_HP, a.hp, '血量與改動前一致');
        assert.equals(EXPECTED_SHIELD, a.shield, '護盾與改動前一致');
    });

    suite.test('一般治療不縮數字：醫護兵與治療技的 UnitHealed.amount 仍是原治療量（原始碼守門）', () => {
        const medic = readFileSync(join(__dirname, '../assets/scripts/battle/runtime/phases/BattleSpecialResolvePhase.ts'), 'utf8');
        const disp = readFileSync(join(__dirname, '../assets/scripts/battle/runtime/BattleSkillDispatcher.ts'), 'utf8');
        assert.isFalse(medic.includes('gainedHealAmount'));
        assert.isFalse(disp.includes('gainedHealAmount'));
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

// 在 origin/master（改動前）實測取得的固定值
const EXPECTED_HP = 90000;
const EXPECTED_SHIELD = 20000;
