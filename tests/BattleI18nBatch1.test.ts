// @spec-source → 戰場畫面寫死中文稽核 第一批（audit-1205 battle-i18n-audit §3～§4、單挑後備彈窗）
/**
 * BattleI18nBatch1.test.ts
 *
 * 鎖住：
 *  1. 第一批 24 個 battle.* 鍵四語系齊全、值非空、佔位符數與繁中一致。
 *  2. statusEffectFloatText／blockFloatText 傳入翻譯函式時走翻譯，不傳時維持原繁中（既有測試不變）。
 *  3. 未知狀態仍回空字串（不飄）。
 */
import { TestSuite, assert } from './TestRunner';
import { StatusEffect } from '../assets/scripts/shared/CommonEnums';
import { statusEffectFloatText, STATUS_EFFECT_KEY } from '../assets/scripts/battle/shared/StatusEffectLabel';
import { blockFloatText, BLOCK_FLOAT_KEY } from '../assets/scripts/battle/shared/BlockFeedback';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const readLocale = (lang: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8'));
const placeholders = (text: string): string => (text.match(/\{\d+\}/g) ?? []).sort().join(',');

const BATCH1_KEYS: string[] = [
    ...Object.values(STATUS_EFFECT_KEY),
    'battle.status.burn', 'battle.status.poison',
    ...Object.values(BLOCK_FLOAT_KEY),
    'battle.unit.general_tag', 'battle.unit.stat.atk', 'battle.unit.stat.hp',
    'battle.unit.name_loading', 'battle.unit.name_tactic_piece',
    'battle.duel.challenge.title', 'battle.duel.challenge.win_rate', 'battle.duel.challenge.hint',
    'battle.duel.challenge.accept', 'battle.duel.challenge.reject',
];

export function createBattleI18nBatch1Suite(): TestSuite {
    const suite = new TestSuite('BattleI18nBatch1 (戰場畫面 i18n 第一批)');

    suite.test('第一批鍵四語系齊全、非空、佔位符與繁中一致', () => {
        const zh = readLocale('zh-TW');
        assert.equals(24, BATCH1_KEYS.length);
        for (const lang of LANGS) {
            const dict = readLocale(lang);
            for (const key of BATCH1_KEYS) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺 ${key}`);
                assert.equals(placeholders(zh[key]), placeholders(dict[key]), `${lang} ${key} 佔位符不一致`);
            }
        }
    });

    suite.test('狀態飄字：未傳翻譯回繁中；傳入翻譯走翻譯', () => {
        assert.equals('暈眩', statusEffectFloatText(StatusEffect.Stun));
        assert.equals('燃燒', statusEffectFloatText('burn'));
        assert.equals('', statusEffectFloatText('unknown'));
        const tr = (key: string) => `[${key}]`;
        assert.equals('[battle.status.stun]', statusEffectFloatText(StatusEffect.Stun, tr));
        assert.equals('[battle.status.poison]', statusEffectFloatText('poison', tr));
        assert.equals('', statusEffectFloatText('unknown', tr));
    });

    suite.test('擋下飄字：未傳翻譯回繁中；傳入翻譯走對應鍵', () => {
        assert.equals('格擋', blockFloatText('shield'));
        assert.equals('免戰', blockFloatText('flee-immune'));
        const tr = (key: string) => key;
        assert.equals('battle.block.shield', blockFloatText('shield', tr));
        assert.equals('battle.block.invincible', blockFloatText('invincible', tr));
        assert.equals('battle.block.flee_immune', blockFloatText('flee-immune', tr));
    });

    return suite;
}
