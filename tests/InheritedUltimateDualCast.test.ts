/**
 * InheritedUltimateDualCast.test.ts — 繼承奧義與主技能「兩招都能放」（需求 1223，待勝率試算）
 *
 * - 有繼承奧義且有主技能：選招清單＝奧義槽（繼承奧義在前）＋主技能（primary-extra）。
 * - 沒有繼承奧義的武將、成年武將：清單與改動前完全相同（只有奧義槽／後備主技能）。
 * - 繼承奧義不扣 SP（INHERITED_ULTIMATE_SHARES_SP = false）；主技能照常扣 SP，主技能頻率不變。
 * - 自動（委任代打）：SP 滿先放未用過的繼承奧義，SP 仍滿就接主技能；繼承奧義用過後只剩主技能。
 * - INHERITED_ULTIMATE_SHARES_SP = true（舊行為）以 choiceSpendsSp(..., true) 驗證。
 */
import * as fs from 'fs';
import * as path from 'path';
import { EVENT_NAMES, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit, type GeneralUltimateSlotConfig } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { buildUltimateSkills } from '../assets/scripts/battle/views/BattleSceneLoader';
import {
    INHERITED_ULTIMATE_SHARES_SP,
    choiceSpendsSp,
    resolveUltimateChoices,
    type UltimateChoiceSlot,
} from '../assets/scripts/core/systems/UltimateChoice';
import { aiDifficultyEntryOf, parseAiDifficultyTable, type AiDifficultyEntry } from '../assets/scripts/core/systems/AiDifficultyTable';
import { SkillSourceType } from '../assets/scripts/shared/SkillRuntimeContract';
import { TestSuite, assert } from './TestRunner';

const DIFFICULTY_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'ai-difficulty.json');

function hardEntry(): AiDifficultyEntry {
    const { table, errors } = parseAiDifficultyTable(JSON.parse(fs.readFileSync(DIFFICULTY_PATH, 'utf8')));
    assert.equals(0, errors.length);
    return aiDifficultyEntryOf(table!, 'hard');
}

const MAIN_SKILL_ID = 'cao-cao-tactics';
const OWN_ULT_ID = 'test-own-ultimate';
const INHERITED_ULT_ID = 'test-inherited-ultimate';
const GENERIC_ID = 'generic-test';

const ownSlot: UltimateChoiceSlot = { slot: 1, ultimateId: OWN_ULT_ID, unlockReincarnation: 1 };
const inheritedSlot: UltimateChoiceSlot = { slot: 2, ultimateId: INHERITED_ULT_ID, unlockReincarnation: 1, inherited: true };

/** 純函式測試用：奧義定義沒有 battleSkillId，槽內奧義就落回主技能 */
function choicesOf(slots: UltimateChoiceSlot[], primary: string | null = MAIN_SKILL_ID) {
    return resolveUltimateChoices(
        { ultimateSlots: slots, rebirthCount: 1, battlePrimarySkillId: primary, skillId: primary },
        new Map(),
        GENERIC_ID,
    );
}

/** 戰場用：主將 SP 滿；ultimateSlots 由參數決定（有繼承奧義＝子嗣） */
function battleGeneral(id: string, faction: Faction, int: number, slots: GeneralUltimateSlotConfig[]): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 100, str: 60, int, lea: 90,
        skillId: MAIN_SKILL_ID, battlePrimarySkillId: MAIN_SKILL_ID, tacticSlots: [],
        ultimateSlots: slots, rebirthCount: 1,
    });
}

function troop(id: string, faction: Faction, lane: number, row: number): TroopUnit {
    const unit = new TroopUnit(id, TroopType.Infantry, faction, { hp: 100000, attack: 1, defense: 1, moveRange: 0, attackRange: 0 });
    unit.moveTo(lane, row);
    return unit;
}

/** 委任代打戰場（沿用 AiDelegateUltimateFlow 的 HIGH 落後設定，確保 IQ 門檻通過） */
function delegateBattle(slots: GeneralUltimateSlotConfig[]): { ctrl: BattleController; player: GeneralUnit } {
    services().initialize();
    services().session.setRandomSource(() => 0.99);
    const player = battleGeneral('p', Faction.Player, 90, slots);
    const ctrl = new BattleController();
    ctrl.initBattle(player, battleGeneral('e', Faction.Enemy, 50, []));
    ctrl.configureAiDifficulty(hardEntry());
    ctrl.placeGeneralOnBoard(2, 2);
    player.currentSp = player.maxSp;
    ctrl.state.addUnit(troop('p-0', Faction.Player, 0, 1));
    [0, 1, 3].forEach((lane) => ctrl.state.addUnit(troop(`e-${lane}`, Faction.Enemy, lane, 6)));
    ctrl.enableDelegateFromGeneral();
    return { ctrl, player };
}

/** 跑一次委任代打放招，回傳依序施放的奧義 id（主技能為 null） */
function runDelegateCasts(ctrl: BattleController): Array<string | null> {
    const casts: Array<string | null> = [];
    const off = services().event.on(EVENT_NAMES.GeneralSkillUsed, (data?: { faction?: Faction; sourceType?: SkillSourceType; ultimateId?: string }) => {
        if (data?.faction === Faction.Player && data.sourceType === SkillSourceType.Ultimate) casts.push(data.ultimateId ?? null);
    });
    ctrl.runDelegateSkillPhase();
    off();
    return casts;
}

export function createInheritedUltimateDualCastSuite(): TestSuite {
    const suite = new TestSuite('InheritedUltimateDualCast (繼承奧義與主技能兩招都能放)');

    suite.test('選招：沒有繼承奧義的武將（成年）清單不變，主技能不另給', () => {
        const own = choicesOf([ownSlot]);
        assert.equals(1, own.length);
        assert.equals('slot', own[0].source);
        assert.equals(undefined, own[0].inherited);
        const none = choicesOf([]);
        assert.equals(1, none.length);
        assert.equals('primary', none[0].source);
    });

    suite.test('選招：子嗣只有繼承奧義＋主技能 → 繼承奧義在前、主技能第二（primary-extra）', () => {
        const list = choicesOf([inheritedSlot]);
        assert.equals(2, list.length);
        assert.equals('slot', list[0].source);
        assert.equals(true, list[0].inherited === true);
        assert.equals(INHERITED_ULT_ID, list[0].ultimateId ?? '');
        assert.equals('primary-extra', list[1].source);
        assert.equals(MAIN_SKILL_ID, list[1].skillId);
        assert.equals(null, list[1].ultimateId);
    });

    suite.test('選招：子嗣自己的奧義槽＋繼承奧義 → 自己的在前、繼承第二、主技能最後', () => {
        const list = choicesOf([ownSlot, inheritedSlot]);
        assert.equals(3, list.length);
        assert.equals(OWN_ULT_ID, list[0].ultimateId ?? '');
        assert.equals(INHERITED_ULT_ID, list[1].ultimateId ?? '');
        assert.equals('primary-extra', list[2].source);
    });

    suite.test('選招：繼承奧義沒解鎖、沒有主技能 → 不給主技能額外一招', () => {
        const locked = resolveUltimateChoices(
            { ultimateSlots: [{ ...inheritedSlot, unlockReincarnation: 9 }], rebirthCount: 1, battlePrimarySkillId: MAIN_SKILL_ID, skillId: MAIN_SKILL_ID },
            new Map(),
            GENERIC_ID,
        );
        assert.equals(1, locked.length);
        assert.equals('primary', locked[0].source);
        // 槽內奧義沒有招式又沒有主技能：與改動前相同，落到通用奧義
        const noPrimary = choicesOf([inheritedSlot], null);
        assert.equals(1, noPrimary.length);
        assert.equals('generic', noPrimary[0].source);
    });

    suite.test('SP：繼承奧義不扣 SP（現行常數 false），一般招與舊常數 true 都扣', () => {
        assert.equals(false, INHERITED_ULTIMATE_SHARES_SP);
        assert.equals(false, choiceSpendsSp({ inherited: true }));
        assert.equals(false, choiceSpendsSp({ inherited: true }, false));
        assert.equals(true, choiceSpendsSp({ inherited: true }, true));
        assert.equals(true, choiceSpendsSp({ inherited: undefined }));
        assert.equals(true, choiceSpendsSp({ inherited: false }, false));
    });

    suite.test('手動：子嗣的選招按鈕含繼承奧義與主技能（primaryExtra 標記）', () => {
        const { player } = delegateBattle([inheritedSlot]);
        const items = buildUltimateSkills(player);
        assert.equals(2, items.length);
        assert.equals(true, items[0].inherited === true);
        assert.equals(true, items[1].primaryExtra === true);
        assert.equals(undefined, items[1].inherited);
    });

    suite.test('手動：成年武將的按鈕不帶 inherited／primaryExtra 標記', () => {
        const { player } = delegateBattle([ownSlot]);
        const items = buildUltimateSkills(player);
        assert.equals(1, items.length);
        assert.equals(undefined, items[0].inherited);
        assert.equals(undefined, items[0].primaryExtra);
    });

    suite.test('施放：繼承奧義施放後 SP 仍滿；接著主技能施放後 SP 歸零', () => {
        const { ctrl, player } = delegateBattle([inheritedSlot]);
        assert.equals(true, ctrl.triggerPlayerBattleSkill(MAIN_SKILL_ID, SkillSourceType.Ultimate, { ultimateId: INHERITED_ULT_ID }));
        assert.equals(100, player.currentSp);
        assert.equals(true, ctrl.triggerPlayerBattleSkill(MAIN_SKILL_ID, SkillSourceType.Ultimate, { ultimateId: null }));
        assert.equals(0, player.currentSp);
    });

    suite.test('施放：同一繼承奧義每場只能放一次（E-9），第二次不生效', () => {
        const { ctrl, player } = delegateBattle([inheritedSlot]);
        assert.equals(true, ctrl.triggerPlayerBattleSkill(MAIN_SKILL_ID, SkillSourceType.Ultimate, { ultimateId: INHERITED_ULT_ID }));
        assert.equals(false, ctrl.triggerPlayerBattleSkill(MAIN_SKILL_ID, SkillSourceType.Ultimate, { ultimateId: INHERITED_ULT_ID }));
        assert.equals(100, player.currentSp);
    });

    suite.test('自動：子嗣 SP 滿 → 先放繼承奧義，同回合再放主技能（共兩招）', () => {
        const { ctrl, player } = delegateBattle([inheritedSlot]);
        const casts = runDelegateCasts(ctrl);
        assert.equals(2, casts.length);
        assert.equals(INHERITED_ULT_ID, casts[0] ?? '');
        assert.equals(null, casts[1]);
        assert.equals(0, player.currentSp);
    });

    suite.test('自動：繼承奧義用過後，下次 SP 滿只放主技能', () => {
        const { ctrl, player } = delegateBattle([inheritedSlot]);
        runDelegateCasts(ctrl);
        player.currentSp = player.maxSp;
        const casts = runDelegateCasts(ctrl);
        assert.equals(1, casts.length);
        assert.equals(null, casts[0]);
    });

    suite.test('自動：成年武將（無繼承）SP 滿只放一招，行為不變', () => {
        const { ctrl, player } = delegateBattle([ownSlot]);
        const casts = runDelegateCasts(ctrl);
        assert.equals(1, casts.length);
        assert.equals(OWN_ULT_ID, casts[0] ?? '');
        assert.equals(0, player.currentSp);
    });

    return suite;
}
