/**
 * 戰場玩家可見文字 i18n 第五批（PROG-2-11108）
 *
 * 鎖定：新增鍵四語系齊全、佔位符數量一致、繁中不出現禁用字、純邏輯檔預設回繁中、
 * 傳入 tr 時走翻譯鍵、呼叫端（戰報、部署提示、推薦戰法檢核、主將列、開戰教學提示）有接線。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { loadoutCheckLogLine, counterTagLabel, type LoadoutCheckResult } from '../assets/scripts/core/systems/LoadoutCheck';
import { tutorialEnemyLaneHintLine, tutorialUnguardedLaneHintLine } from '../assets/scripts/battle/runtime/phases/BattleEnemyDeployPhase';

const NEW_KEYS = [
    'battle.log.side_player',
    'battle.log.side_enemy',
    'battle.log.general_player',
    'battle.log.general_enemy',
    'battle.log.deploy',
    'battle.log.deploy_wait',
    'battle.toast.deployed',
    'battle.log.unit_damage',
    'battle.log.crit',
    'battle.log.crit_general',
    'battle.log.general_damage',
    'battle.log.general_dodge',
    'battle.log.shield_absorb',
    'battle.log.attack_miss',
    'battle.log.blocked',
    'battle.log.heal',
    'battle.log.swap_advance',
    'battle.log.forced_move',
    'battle.log.advance',
    'battle.log.death',
    'battle.log.combo_assist',
    'battle.counter.siege',
    'battle.counter.anti_stealth',
    'battle.counter.breakthrough',
    'battle.counter.anti_water',
    'battle.counter.night',
    'battle.counter.water',
    'battle.counter.fire',
    'battle.counter.ranged',
    'battle.counter.defend',
    'battle.counter.rally',
    'battle.counter.anti_chaos',
    'battle.counter.pin',
    'battle.counter.snipe',
    'battle.counter.sep',
    'battle.loadout.high_risk',
    'battle.loadout.missing',
    'battle.loadout.ready',
    'battle.lane.label',
    'battle.lane.join',
    'battle.tutorial.unguarded',
    'battle.tutorial.enemy_lane',
    'battle.terrain.plain',
    'battle.terrain.river',
    'battle.terrain.mountain',
    'battle.terrain.fortress',
    'battle.terrain.desert',
    'battle.terrain.forest',
    'battle.weather.clear',
    'battle.weather.rain',
    'battle.weather.fog',
    'battle.weather.windy',
    'battle.weather.night',
    'battle.weather.thunder',
    'battle.weather.snow',
    'battle.weather.sandstorm',
];

const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];

function read(relative: string): string {
    return fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
}

function locale(lang: string): Record<string, string> {
    return JSON.parse(read(`assets/resources/i18n/${lang}.json`));
}

function placeholders(text: string): string {
    return (text.match(/\{\d+\}/g) ?? []).sort().join(',');
}

/** 測試用翻譯：查得到鍵就用 en 字典，查不到退回繁中預設 */
function enTr(key: string, zh: string, ...args: (string | number)[]): string {
    const en = locale('en');
    const text = en[key] ?? zh;
    return text.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
}

function result(state: LoadoutCheckResult['state'], gaps: string[]): LoadoutCheckResult {
    return { state, gaps, canChallenge: true } as LoadoutCheckResult;
}

export function createBattleI18nBatch5Suite(): TestSuite {
    const suite = new TestSuite('BattleI18nBatch5（戰場文字 i18n 第五批，PROG-2-11108）');

    suite.test('第五批新鍵四語系齊全，且佔位符一致', () => {
        const zh = locale('zh-TW');
        for (const key of NEW_KEYS) {
            for (const lang of LANGS) {
                const value = locale(lang)[key];
                assert.isTrue(typeof value === 'string' && value.length > 0, `${lang} 缺少 ${key}`);
                assert.equals(placeholders(zh[key]), placeholders(value), `${lang} ${key} 佔位符不一致`);
            }
        }
    });

    suite.test('繁中新鍵不出現「AI」或「系統」', () => {
        const zh = locale('zh-TW');
        for (const key of NEW_KEYS) {
            assert.isFalse(/AI|系統/.test(zh[key]), `${key} 含禁用字`);
        }
    });

    suite.test('推薦戰法檢核：不傳 tr 時回繁中原句，對策名稱照原字', () => {
        assert.equals('推薦戰法檢核：缺少破城、反隱', loadoutCheckLogLine(result('missing', ['破城', '反隱'])));
        assert.equals('推薦戰法檢核：高風險，仍可挑戰（缺少抗混亂）', loadoutCheckLogLine(result('high-risk', ['抗混亂'])));
        assert.equals('推薦戰法檢核：已具備', loadoutCheckLogLine(result('ready', [])));
        assert.equals('未知標籤', counterTagLabel('未知標籤'));
    });

    suite.test('推薦戰法檢核：傳入 tr 時對策名稱與整句都走翻譯', () => {
        assert.equals('Recommended tactics check: missing Siege, Anti-Ambush', loadoutCheckLogLine(result('missing', ['破城', '反隱']), enTr));
        assert.equals('Siege', counterTagLabel('破城', enTr));
    });

    suite.test('開戰教學提示：預設回繁中，傳入 tr 時走翻譯', () => {
        assert.equals('敵軍從第 1 路、第 3 路來襲！部隊只打同一路正面的敵人，派剋制的兵種到同一路迎擊', tutorialEnemyLaneHintLine([2, 0]));
        assert.equals('第 2 路沒人守，敵軍正逼近主將！派兵到這一路攔截', tutorialUnguardedLaneHintLine([1]));
        assert.equals('Enemies attack from Lane 1, Lane 3! Units only fight the enemy in front of them on their own lane, so send counter troops to that lane',
            tutorialEnemyLaneHintLine([2, 0], enTr));
    });

    suite.test('呼叫端接線：戰報、部署提示、推薦戰法檢核、主將列與教學提示都走翻譯', () => {
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(bridge.includes("hlTranslate('battle.log.deploy'"));
        assert.isTrue(bridge.includes("hlTranslate('battle.toast.deployed'"));
        assert.isTrue(bridge.includes("hlTranslate('battle.log.unit_damage'"));
        assert.isTrue(bridge.includes("hlTranslate('battle.log.attack_miss'"));
        assert.isTrue(bridge.includes('loadoutCheckLogLine(result, hlTranslate)'));
        assert.isTrue(bridge.includes('gaps: this._loadoutGaps.map((g) => counterTagLabel(g, hlTranslate))'));
        assert.isFalse(bridge.includes("`${side}部署 ${unitName}"));
        assert.isFalse(bridge.includes("'我方' : '敵方';\n    this.appendLog"));

        const hud = read('assets/scripts/battle/shared/StrategistHudSource.ts');
        assert.isTrue(hud.includes('weatherLabelOf(state.weather, tr)'));
        assert.isTrue(hud.includes('terrainLabelOf(cell.terrain, tr)'));
        assert.isTrue(hud.includes('missingCounters.map((g) => counterTagLabel(g, tr))'));

        const phase = read('assets/scripts/battle/runtime/phases/BattleEnemyDeployPhase.ts');
        assert.isTrue(phase.includes('tutorialEnemyLaneHintLine(spawnedLanes, context.tr)'));
        assert.isTrue(phase.includes('tutorialUnguardedLaneHintLine(fresh, context.tr)'));

        const controller = read('assets/scripts/battle/controllers/BattleController.ts');
        assert.isTrue(controller.includes('tr: battleTr,'));
    });

    return suite;
}
