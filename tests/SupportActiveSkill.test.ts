// @spec-source → docs/battle-ui-spec-shards/battle-ui-general-actions.md (doc_other_4248) §8.1；PROG-2-10495
/**
 * SupportActiveSkill.test.ts
 *
 * 鎖住底排武將主動技（方案 A）：
 *  1. 冷卻狀態機：就緒 → 發動 → 冷卻中 → 回合遞減 → 歸零可再用；同回合重複同步不重複扣；冷卻中不能發動。
 *  2. 主動技來源：只認戰法庫標 activeSlot 的招、略過主戰法、目標模式只收不需點格的、沒填冷卻用全域預設、沒標就沒有。
 *  3. 底排檢視：冷卻環進度、剩餘回合、冷卻中灰階鈕、就緒才可按。
 *  4. 資料檔與接線：tactic-library 標記的招都有 battleSkillId；四語系鍵齊全；橋接層綁 onActivate、控制器單一入口。
 */
import { TestSuite, assert } from './TestRunner';
import {
    SupportCooldownTracker,
    resolveSupportActiveSkill,
    pickMostInjuredAllyId,
    isAutoActiveTargetMode,
    type ActiveTacticDef,
} from '../assets/scripts/core/systems/SupportActiveSkill';
import {
    DEFAULT_BATTLE_SUPPORT_ROW,
    buildSupportSlotView,
    parseBattleSupportRowConfig,
    supportCardLines,
    supportCardShowsActivate,
    supportCardShowsCooling,
} from '../assets/scripts/core/systems/BattleSupportRow';
import { resolveBattleSkillProfile } from '../assets/scripts/core/systems/BattleSkillProfiles';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p: string): any => JSON.parse(read(p));
const t = (key: string, ...args: string[]): string => `${key}|${args.join(',')}`;
const LIB = new Map<string, ActiveTacticDef>([
    ['a', { id: 'a', displayName: '鼓舞', battleSkillId: 'mentor-morale', activeSlot: true, activeCooldown: 3, targetMode: 'ally-all' }],
    ['b', { id: 'b', displayName: '八陣', battleSkillId: 'eight-formation', activeSlot: true, targetMode: 'self' }],
    ['c', { id: 'c', displayName: '單體', battleSkillId: 'x', activeSlot: true, targetMode: 'line' }],
    ['e', { id: 'e', displayName: '緩速', battleSkillId: 'mentor-slow', activeSlot: true, activeCooldown: 3, targetMode: 'enemy-single' }],
    ['d', { id: 'd', displayName: '沒標', battleSkillId: 'y', targetMode: 'self' }],
]);
const GENERAL = { id: 'g1', name: '關羽' };

export function createSupportActiveSkillSuite(): TestSuite {
    const suite = new TestSuite('SupportActiveSkill');

    suite.test('冷卻狀態機：就緒→發動→冷卻中→逐回合遞減→歸零可再用', () => {
        const tr = new SupportCooldownTracker();
        tr.register('staff', 3);
        tr.syncTurn(2);
        assert.equals('ready', tr.stateOf('staff'));
        assert.isTrue(tr.activate('staff'));
        assert.equals('activated', tr.stateOf('staff'));
        assert.equals(3, tr.cooldownOf('staff')!.remaining);
        assert.isFalse(tr.activate('staff'), '冷卻中不能再發動');
        tr.syncTurn(2);
        assert.equals(3, tr.cooldownOf('staff')!.remaining, '同回合重複同步不重複扣');
        tr.syncTurn(3);
        assert.equals('cooling', tr.stateOf('staff'));
        assert.equals(2, tr.cooldownOf('staff')!.remaining);
        tr.syncTurn(4);
        assert.equals(1, tr.cooldownOf('staff')!.remaining);
        tr.syncTurn(5);
        assert.equals('ready', tr.stateOf('staff'));
        assert.isTrue(tr.activate('staff'), '冷卻結束可再用');
    });

    suite.test('跳回合一次扣多格、不低於 0；施放失敗退回不扣冷卻；沒登記的槽沒有狀態', () => {
        const tr = new SupportCooldownTracker();
        tr.register('logistics', 4);
        tr.syncTurn(1);
        tr.activate('logistics');
        tr.syncTurn(3);
        assert.equals(2, tr.cooldownOf('logistics')!.remaining);
        tr.syncTurn(9);
        assert.equals(0, tr.cooldownOf('logistics')!.remaining);
        tr.activate('logistics');
        tr.refund('logistics');
        assert.equals('ready', tr.stateOf('logistics'));
        assert.equals(null, tr.stateOf('strategist'));
        assert.equals(null, tr.cooldownOf('strategist'));
        assert.isFalse(tr.activate('strategist'));
    });

    suite.test('重複登記相同冷卻不重置進度；冷卻回合改變才重置', () => {
        const tr = new SupportCooldownTracker();
        tr.register('staff', 3);
        tr.activate('staff');
        tr.register('staff', 3);
        assert.equals(3, tr.cooldownOf('staff')!.remaining);
        tr.register('staff', 5);
        assert.equals('ready', tr.stateOf('staff'));
        tr.reset();
        assert.isFalse(tr.has('staff'));
    });

    suite.test('主動技來源：只認標 activeSlot、有技能、不需點格；略過主戰法；沒填冷卻用預設', () => {
        const slots = [{ tacticId: 'd' }, { tacticId: 'c' }, { tacticId: 'a' }, { tacticId: 'b' }];
        const first = resolveSupportActiveSkill(slots, LIB, 4)!;
        assert.equals('a', first.tacticId);
        assert.equals(3, first.activeCooldown);
        assert.equals('mentor-morale', first.battleSkillId);
        const skipPrimary = resolveSupportActiveSkill(slots, LIB, 4, 'a')!;
        assert.equals('b', skipPrimary.tacticId);
        assert.equals(4, skipPrimary.activeCooldown, '沒填冷卻用全域預設');
        assert.equals(null, resolveSupportActiveSkill([{ tacticId: 'd' }, { tacticId: 'c' }], LIB, 4), '沒標或需要點目標的不進底排');
        assert.equals('e', resolveSupportActiveSkill([{ tacticId: 'e' }], LIB, 4)!.tacticId, '自動瞄準的單體招可進底排');
        assert.equals(null, resolveSupportActiveSkill(undefined, LIB, 4));
        assert.equals(null, resolveSupportActiveSkill([{ tacticId: 'zzz' }], LIB, 4), '戰法庫查不到不補預設技能');
    });

    suite.test('底排檢視：冷卻環進度、剩餘回合、冷卻中灰階鈕、就緒才可按', () => {
        const cooling = buildSupportSlotView(t, { role: 'staff', general: GENERAL, cooldown: { remaining: 2, total: 4 }, activeSkillName: '鼓舞' });
        assert.equals(0.5, cooling.cooldownProgress);
        assert.equals(2, cooling.cooldownRemaining);
        assert.equals('鼓舞', cooling.activeSkillName);
        assert.isFalse(supportCardShowsActivate(cooling));
        assert.isTrue(supportCardShowsCooling(cooling));
        assert.isTrue(supportCardLines(t, cooling).some((l) => l.startsWith('battle.support.card.activeSkill|鼓舞')));
        const ready = buildSupportSlotView(t, { role: 'staff', general: GENERAL, cooldown: { remaining: 0, total: 4 }, activeSkillName: '鼓舞' });
        assert.isTrue(supportCardShowsActivate(ready));
        assert.isFalse(supportCardShowsCooling(ready));
        const none = buildSupportSlotView(t, { role: 'staff', general: GENERAL });
        assert.equals(null, none.cooldownProgress);
        assert.equals(null, none.activeSkillName);
        assert.isFalse(supportCardShowsCooling(none));
        const disabled = buildSupportSlotView(t, { role: 'staff', general: GENERAL, cooldown: { remaining: 1, total: 4 }, disabledReason: 'x' });
        assert.isFalse(supportCardShowsCooling(disabled), '失能不顯示冷卻');
    });

    suite.test('全域預設冷卻回合：資料檔與程式一致、壞值退回預設', () => {
        assert.equals(DEFAULT_BATTLE_SUPPORT_ROW.defaultActiveCooldownTurns, json('assets/resources/data/battle-support-row.json').defaultActiveCooldownTurns);
        assert.equals(7, parseBattleSupportRowConfig({ defaultActiveCooldownTurns: 7.9 }).defaultActiveCooldownTurns);
        assert.equals(4, parseBattleSupportRowConfig({ defaultActiveCooldownTurns: 0 }).defaultActiveCooldownTurns);
        assert.equals(4, parseBattleSupportRowConfig({ defaultActiveCooldownTurns: 'x' }).defaultActiveCooldownTurns);
    });

    suite.test('資料檔：標 activeSlot 的招效果已實作、無施放條件、不需點格，冷卻 3～5', () => {
        const lib = json('assets/resources/data/master/tactic-library.json').data as Array<ActiveTacticDef & { tcond?: unknown[]; manualTargeting?: boolean }>;
        const marked = lib.filter((x) => x.activeSlot === true);
        for (const m of marked) {
            const profile = resolveBattleSkillProfile(m.battleSkillId ?? '');
            assert.isTrue(!!profile && profile.pendingEffect !== true, `${m.id} 效果未實作`);
            assert.equals(m.targetMode, profile!.targetMode, `${m.id} 目標模式與戰法效果不一致`);
            assert.isTrue(isAutoActiveTargetMode(m.targetMode) && m.manualTargeting !== true, `${m.id} 需要點目標`);
            // 底排發動不檢查施放條件，有條件的招不可標，免得繞過限制
            assert.isFalse(!!m.tcond?.length, `${m.id} 帶施放條件`);
            const cd = m.activeCooldown as number;
            assert.isTrue(Number.isInteger(cd) && cd >= 3 && cd <= 5, `${m.id} 冷卻需為 3～5`);
        }
    });

    suite.test('覆蓋率：八成以上武將的戰法槽帶得到主動技', () => {
        const lib = new Map((json('assets/resources/data/master/tactic-library.json').data as ActiveTacticDef[]).map((x) => [x.id, x]));
        const raw = json('assets/resources/data/generals.json');
        const generals = (Array.isArray(raw) ? raw : raw.data) as Array<{ tacticSlots?: Array<{ tacticId?: string }> }>;
        const covered = generals.filter((g) => resolveSupportActiveSkill(g.tacticSlots, lib, 4) !== null).length;
        assert.isTrue(covered / generals.length >= 0.8, `覆蓋 ${covered}/${generals.length}`);
    });

    suite.test('單體治療挑受傷比例最高者；沒人受傷或已陣亡不選', () => {
        const u = (id: string, currentHp: number, maxHp = 100) => ({ id, currentHp, maxHp });
        assert.equals('b', pickMostInjuredAllyId([u('a', 80), u('b', 30), u('c', 0), u('d', 100)]));
        assert.equals(null, pickMostInjuredAllyId([u('a', 100), u('c', 0)]));
        assert.equals(null, pickMostInjuredAllyId([]));
    });

    suite.test('四語系鍵齊全且不含「AI」「系統」字樣', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const d = json(`assets/resources/i18n/${lang}.json`);
            for (const k of ['battle.support.card.activeSkill', 'battle.support.cooldownRemain', 'battle.support.activate.log', 'battle.support.activate.failed', 'battle.support.activate.locked', 'battle.support.activate.cooling']) {
                assert.isTrue(typeof d[k] === 'string' && d[k].length > 0, `${lang} 缺 ${k}`);
                assert.isFalse(/\bAI\b|系統|系统|システム/.test(d[k]), `${lang} ${k} 不得出現 AI／系統`);
            }
        }
    });

    suite.test('接線：橋接層綁 onActivate 並走控制器單一入口；UI 不直接改冷卻', () => {
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.contains(bridge, 'row.onActivate = (role) => this._onSupportActivate(role)');
        assert.contains(bridge, 'ctrl.activateSupportSkill(role)');
        // 冷卻中點發動要 toast 剩餘回合（PROG-2-11120），不可靜默
        assert.contains(bridge, "result === 'cooling'");
        assert.contains(bridge, "t('battle.support.activate.cooling', String(remaining))");
        assert.contains(bridge, 'configureSupportActiveSkills');
        const comp = read('assets/scripts/ui/components/BattleSupportRowComposite.ts');
        assert.isFalse(/SupportCooldownTracker/.test(comp), 'UI 層不得持有冷卻表');
        const ctrl = read('assets/scripts/battle/controllers/BattleController.ts');
        assert.contains(ctrl, 'public activateSupportSkill(');
        assert.contains(ctrl, 'this.runDelegateSupportSkills();');
    });

    return suite;
}
