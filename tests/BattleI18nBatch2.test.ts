// @spec-source → 戰場畫面寫死中文稽核 第二批（audit-1205 battle-i18n-audit §2、§4）
/**
 * BattleI18nBatch2.test.ts
 *
 * 鎖住：
 *  1. 第二批新增的 battle.* 鍵四語系齊全、值非空、佔位符數與繁中一致。
 *  2. 場景戰法摘要：未傳翻譯回繁中原文；傳入翻譯走對應鍵（battle.gambit.<id>.label/.desc）。
 */
import { TestSuite, assert } from './TestRunner';
import { BattleTactic } from '../assets/scripts/shared/CommonEnums';
import { buildSceneGambitSummary } from '../assets/scripts/battle/views/BattleSceneGambitSummary';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const readLocale = (lang: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8'));
const placeholders = (text: string): string => (text.match(/\{\d+\}/g) ?? []).sort().join(',');

const BATCH2_KEYS: string[] = [
    'battle.log.turn_start', 'battle.log.restart', 'battle.tutorial.turn_limit',
    'battle.error.load_failed',
    'battle.bg.toggle', 'battle.bg.switched', 'battle.bg.night', 'battle.bg.day',
    'battle.toast.target_cancel', 'battle.toast.effect_applied',
    'battle.tutorial.sp_hint_known', 'battle.tutorial.sp_hint_unknown',
    'battle.troop.engineer', 'battle.troop.medic', 'battle.troop.navy',
    ...['fire', 'flood', 'rock', 'ambush', 'night_raid', 'siege'].flatMap(id => [`battle.gambit.${id}.label`, `battle.gambit.${id}.desc`]),
    'battle.gambit.default.label', 'battle.gambit.default.desc',
];

export function createBattleI18nBatch2Suite(): TestSuite {
    const suite = new TestSuite('BattleI18nBatch2 (戰場畫面 i18n 第二批)');

    suite.test('第二批鍵四語系齊全、非空、佔位符與繁中一致', () => {
        const zh = readLocale('zh-TW');
        assert.equals(29, BATCH2_KEYS.length);
        for (const lang of LANGS) {
            const dict = readLocale(lang);
            for (const key of BATCH2_KEYS) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺 ${key}`);
                assert.equals(placeholders(zh[key]), placeholders(dict[key]), `${lang} ${key} 佔位符不一致`);
            }
        }
    });

    suite.test('場景戰法摘要：未傳翻譯回繁中；傳入翻譯走對應鍵', () => {
        const siege = buildSceneGambitSummary(BattleTactic.Siege);
        assert.equals('攻城戰', siege!.label);
        const tr = (key: string) => `[${key}]`;
        const translated = buildSceneGambitSummary(BattleTactic.Siege, tr);
        assert.equals('[battle.gambit.siege.label]', translated!.label);
        assert.equals('[battle.gambit.siege.desc]', translated!.description);
        assert.isTrue(buildSceneGambitSummary(BattleTactic.Normal, tr) === null);
    });

    return suite;
}
