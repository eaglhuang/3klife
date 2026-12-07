/**
 * BattleDamageSourceLabel — 戰鬥日誌不得把內部傷害來源代號印給玩家（PROG-2-9375）
 *
 * 線上實打看到「受到 27 傷害（troop-counter）」；另外兵種動態相剋觸發時，舊的剋制句不該同時出現。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { battleDamageSourceLabel, battleEndLogLine, battleCellLabel } from '../assets/scripts/battle/shared/BattleDamageSourceLabel';
import { teamRecoverNoticeText, type TeamRecoveredEvent } from '../assets/scripts/battle/shared/TeamRecover';

function read(relative: string): string {
    return fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
}

export function createBattleDamageSourceLabelSuite(): TestSuite {
    const suite = new TestSuite('BattleDamageSourceLabel（戰鬥日誌傷害來源說明，PROG-2-9375）');

    suite.test('認得的代號換成中文', () => {
        assert.equals('拒馬反擊', battleDamageSourceLabel('troop-counter'));
        assert.equals('夜襲先制', battleDamageSourceLabel('night-raid-opening-strike'));
        assert.equals('中毒', battleDamageSourceLabel('poison'));
        assert.equals('落石', battleDamageSourceLabel('hazard-rock'));
    });

    suite.test('帶編號的代號用前綴判斷', () => {
        assert.equals('水流', battleDamageSourceLabel('river-current:boundary'));
        assert.equals('傷害分攤', battleDamageSourceLabel('linked-share:skill-01'));
        assert.equals('反擊', battleDamageSourceLabel('counter:tally-evade'));
    });

    suite.test('不認得或沒有來源時不顯示', () => {
        assert.equals('', battleDamageSourceLabel('some-new-internal-id'));
        assert.equals('', battleDamageSourceLabel(undefined));
        assert.equals('', battleDamageSourceLabel(null));
        assert.equals('', battleDamageSourceLabel(''));
    });

    suite.test('程式裡寫死的傷害來源代號都有中文說明', () => {
        const files = [
            'assets/scripts/battle/runtime/BattleCombatResolver.ts',
            'assets/scripts/battle/runtime/phases/BattleTileEffectPhase.ts',
        ];
        const found = new Set<string>();
        for (const file of files) {
            const source = read(file);
            for (const match of source.matchAll(/damageSource: '([^']+)'/g)) found.add(match[1]);
            for (const match of source.matchAll(/damageSource: `([a-z-]+:)\$\{/g)) found.add(match[1] + 'x');
        }
        assert.isTrue(found.size >= 8, '至少掃到 8 個寫死的代號');
        for (const id of found) {
            assert.isTrue(battleDamageSourceLabel(id) !== '', `${id} 沒有中文說明`);
        }
    });

    suite.test('戰鬥日誌不再直接印出傷害來源代號', () => {
        const source = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(!source.includes('`（${data.damageSource}）`'), '不得直接印 damageSource');
        assert.isTrue(source.includes('battleDamageSourceLabel(data.damageSource, hlTranslate)'));
    });

    suite.test('觸發兵種動態相剋時不再同時播舊的剋制句', () => {
        const source = read('assets/scripts/battle/runtime/BattleCombatResolver.ts');
        const guard = source.indexOf('if (!counter?.mechanic) {');
        const take = source.indexOf('this.counterAnnouncer.take(attacker.type, defender.type)');
        assert.isTrue(guard > 0 && take > guard, '舊剋制句要放在「沒觸發動態相剋」的判斷裡');
        assert.equals(take, source.lastIndexOf('this.counterAnnouncer.take(attacker.type, defender.type)'), '只能有一處');
    });

    suite.test('戰鬥結束那行寫中文結果，不印內部代號（PROG-2-9379）', () => {
        assert.equals('戰鬥結束：我方獲勝', battleEndLogLine('player-win'));
        assert.equals('戰鬥結束：敵方獲勝', battleEndLogLine('enemy-win'));
        assert.equals('戰鬥結束：平手', battleEndLogLine('draw'));
        assert.equals('戰鬥結束', battleEndLogLine('some-new-code'));
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(bridge.includes('this.appendLog(battleEndLogLine(data.result, hlTranslate));'));
        assert.isFalse(bridge.includes('戰鬥結束：${data.result}'));
    });

    suite.test('傷害來源與戰鬥結束文字的鍵四語系齊全、佔位符一致，且走傳入的翻譯', () => {
        const keys = [
            'battle.damage_source.night_raid', 'battle.damage_source.troop_counter', 'battle.damage_source.tally_splash',
            'battle.damage_source.tally_guard', 'battle.damage_source.kin_rescue', 'battle.damage_source.naval_combined',
            'battle.damage_source.kin_combo', 'battle.damage_source.mass_debuff_dot', 'battle.damage_source.hazard_fire',
            'battle.damage_source.hazard_rock', 'battle.damage_source.river_current', 'battle.damage_source.linked_share',
            'battle.damage_source.counter', 'battle.log.end.player_win', 'battle.log.end.enemy_win',
            'battle.log.end.draw', 'battle.log.end.plain',
        ];
        assert.equals(17, keys.length);
        const locale = (lang: string): Record<string, string> =>
            JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/i18n', `${lang}.json`), 'utf8'));
        const zh = locale('zh-TW');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = locale(lang);
            for (const key of keys) assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺 ${key}`);
        }
        for (const key of keys) assert.isTrue(typeof zh[key] === 'string', `zh-TW 缺 ${key}`);
        const tr = (key: string) => `[${key}]`;
        assert.equals('[battle.damage_source.troop_counter]', battleDamageSourceLabel('troop-counter', tr));
        assert.equals('[battle.damage_source.linked_share]', battleDamageSourceLabel('linked-share:skill-01', tr));
        assert.equals('[battle.status.poison]', battleDamageSourceLabel('poison', tr));
        assert.equals('[battle.log.end.enemy_win]', battleEndLogLine('enemy-win', tr));
        assert.equals('[battle.log.end.plain]', battleEndLogLine('x', tr));
    });

    suite.test('日誌的格子寫成「第 N 路第 M 格」，不印 L／D 代號（PROG-2-9383）', () => {
        assert.equals('第 1 路第 2 格', battleCellLabel(0, 2));
        assert.equals('第 5 路第 0 格', battleCellLabel(4, 0));
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isFalse(bridge.includes('L${data.lane + 1} D${data.depth}'));
    });

    suite.test('第二批戰場玩家文字（格子名、出陣戰報、HUD 提示）四語系齊全、佔位符一致，且改走 battleTr（PROG-2-11094）', () => {
        const keys = [
            'battle.log.cell', 'battle.log.auto_sortie', 'battle.log.sortie_at', 'battle.log.waiting_cell',
            'battle.toast.need_general_first', 'battle.hud.deploy_done', 'battle.hud.deploy_progress',
            'battle.toast.tactic_not_loaded', 'battle.toast.tactic_no_tp', 'battle.toast.pick_cell',
            'battle.toast.general_on_field', 'battle.toast.front_full', 'battle.toast.general_dead',
            'battle.toast.flow_blocked', 'battle.toast.battle_ended', 'battle.toast.sortie_only_gate',
            'battle.toast.back_row_blocked', 'battle.toast.general_sortie_bonus',
        ];
        assert.isTrue(keys.length <= 40);
        const locale = (lang: string): Record<string, string> =>
            JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/i18n', `${lang}.json`), 'utf8'));
        const zh = locale('zh-TW');
        const placeholders = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort().join(',');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = locale(lang);
            for (const key of keys) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺 ${key}`);
                assert.equals(placeholders(zh[key]), placeholders(dict[key]), `${lang} ${key} 佔位符不一致`);
            }
        }
        const tr = (key: string, _zh: string, ...args: (string | number)[]) => `[${key}:${args.join(',')}]`;
        assert.equals('[battle.log.cell:2,5]', battleCellLabel(1, 5, tr));
        const turnFlow = read('assets/scripts/battle/views/TurnFlowManager.ts');
        assert.isTrue(turnFlow.includes("battleTr('battle.toast.need_general_first'"));
        assert.isTrue(turnFlow.includes("battleTr('battle.hud.deploy_progress'"));
    });

    suite.test('第三批戰報句（團隊回復、全隊增益、自身爆發、全體減益）四語系齊全、佔位符一致，純邏輯檔收 tr（PROG-2-11097）', () => {
        const keys = [
            'battle.log.side.our_army', 'battle.log.side.enemy_army', 'battle.log.side.ours', 'battle.log.side.enemy',
            'battle.log.list_sep', 'battle.buff.ability_up', 'battle.buff.control_immune',
            'battle.team_recover.heal', 'battle.team_recover.cleanse', 'battle.team_recover.morale',
            'battle.team_recover.shield', 'battle.team_recover.line',
            'battle.team_aura.ended', 'battle.team_aura.line', 'battle.team_aura.attack', 'battle.team_aura.defense',
            'battle.team_aura.dmg_reduce', 'battle.team_aura.counter', 'battle.team_aura.resist',
            'battle.team_aura.accuracy', 'battle.team_aura.vs_debuffed',
            'battle.self_burst.ended', 'battle.self_burst.line', 'battle.self_burst.attack', 'battle.self_burst.crit',
            'battle.enemy_mass.ended', 'battle.enemy_mass.line', 'battle.enemy_mass.accuracy', 'battle.enemy_mass.crit',
            'battle.enemy_mass.attack', 'battle.enemy_mass.taken', 'battle.enemy_mass.dot',
        ];
        assert.isTrue(keys.length <= 40);
        const locale = (lang: string): Record<string, string> =>
            JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/i18n', `${lang}.json`), 'utf8'));
        const zh = locale('zh-TW');
        const placeholders = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort().join(',');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = locale(lang);
            for (const key of keys) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺 ${key}`);
                assert.equals(placeholders(zh[key]), placeholders(dict[key]), `${lang} ${key} 佔位符不一致`);
            }
        }
        const tr = (key: string, _zh: string, ...args: (string | number)[]) => `[${key}:${args.join(',')}]`;
        const event = { faction: 'p', ultimateId: 'x', outcomes: [{ healed: 5, cleansed: [], moraleGained: 0, shield: 0 }] } as unknown as TeamRecoveredEvent;
        const line = teamRecoverNoticeText(event, true, tr);
        assert.isTrue(line.startsWith('[battle.team_recover.line:'));
        assert.isTrue(line.includes('[battle.team_recover.heal:1,5]'));
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(bridge.includes('teamRecoverNoticeText(data, data.faction === Faction.Player, hlTranslate)'));
        assert.isTrue(bridge.includes('enemyMassDebuffNoticeText(data, data.faction === Faction.Player, hlTranslate)'));
    });

    return suite;
}
