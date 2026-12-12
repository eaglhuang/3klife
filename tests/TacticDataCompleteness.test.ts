/**
 * TacticDataCompleteness.test.ts — 戰法資料完整性（圖示、四語名稱與說明、施放音效、施放特效）
 *
 * 鎖住 tactic-library.json 裡每一筆戰法都有：
 * - 圖示：icon 欄位指向 assets/resources/sprites 下實際存在的 png（缺圖時指向同類既有圖示）；
 * - 四語名稱：battle.skill_name.<battleSkillId> 在 zh-TW／zh-CN／en／ja 都有值，且不是 id；ja 不可與繁中相同（要真日文）；
 * - 四語說明：有 descKey 的看 <descKey>（本身已含 tactic.desc. 前綴），否則看 battle.skill_effect.<battleSkillId>；四語都有值，ja 含假名；
 * - 施放音效：戰法落在某個特效分組（tacticVfxGroupOf 非 null），該分組在 battle-audio-layers.json 的 tactic.clips 有音檔；
 * - 施放特效：同一分組在 TACTIC_VFX_RECIPES 有配方。
 *
 * 只讀資料，不改任何戰場規則或數值。
 */
import { assert, TestSuite } from './TestRunner';
import { tacticVfxGroupOf, TACTIC_VFX_RECIPES } from '../assets/scripts/battle/shared/TacticVfxGroups';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const ROOT = path.resolve(__dirname, '..');
const KANA = /[぀-ヿ]/;

interface TacticRow {
    id: string;
    displayName: string;
    category: string;
    battleSkillId: string;
    descKey?: string;
    icon?: string;
}

function readJson<T>(rel: string): T {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;
}

export function createTacticDataCompletenessSuite(): TestSuite {
    const suite = new TestSuite('TacticDataCompleteness (戰法圖示／四語名說明／施放音效特效)');
    const tactics = readJson<{ data: TacticRow[] }>('assets/resources/data/master/tactic-library.json').data;
    const locales: Record<string, Record<string, string>> = {};
    for (const loc of LOCALES) locales[loc] = readJson<Record<string, string>>(`assets/resources/i18n/${loc}.json`);
    const audio = readJson<{ tactic: { clips: Record<string, string[]> } }>('assets/resources/data/battle-audio-layers.json').tactic;

    suite.test('戰法庫非空，且每筆都有圖示欄位指向存在的 png', () => {
        assert.isTrue(tactics.length >= 50, `戰法筆數異常：${tactics.length}`);
        const noIcon: string[] = [];
        const badIcon: string[] = [];
        for (const t of tactics) {
            if (!t.icon) { noIcon.push(t.id); continue; }
            if (!fs.existsSync(path.join(ROOT, 'assets/resources/sprites', `${t.icon}.png`))) badIcon.push(`${t.id}→${t.icon}`);
        }
        assert.equals('', noIcon.join(','), `缺 icon 的戰法：${noIcon.join(',')}`);
        assert.equals('', badIcon.join(','), `icon 指向不存在的圖：${badIcon.join(',')}`);
    });

    suite.test('每筆戰法的招式名在四語系都有值、不是 id；ja 不與繁中相同（真日文）', () => {
        const missing: string[] = [];
        const notJa: string[] = [];
        for (const t of tactics) {
            const key = `battle.skill_name.${t.battleSkillId}`;
            for (const loc of LOCALES) {
                const v = locales[loc][key];
                if (!v || v === t.battleSkillId) missing.push(`${loc}:${t.battleSkillId}`);
            }
            if (locales.ja[key] && locales.ja[key] === locales['zh-TW'][key]) notJa.push(t.battleSkillId);
        }
        assert.equals('', Array.from(new Set(missing)).join(','), `招式名缺漏：${Array.from(new Set(missing)).join(',')}`);
        assert.equals('', Array.from(new Set(notJa)).join(','), `ja 招式名仍是繁中：${Array.from(new Set(notJa)).join(',')}`);
    });

    suite.test('每筆戰法的說明在四語系都有值；ja 說明含假名（真日文）', () => {
        const missing: string[] = [];
        const notJa: string[] = [];
        const noDescKey: string[] = [];
        for (const t of tactics) {
            if (!t.descKey) noDescKey.push(t.id);
            const key = t.descKey ? t.descKey : `battle.skill_effect.${t.battleSkillId}`;
            for (const loc of LOCALES) {
                if (!locales[loc][key]) missing.push(`${loc}:${key}`);
            }
            if (locales.ja[key] && !KANA.test(locales.ja[key])) notJa.push(key);
        }
        assert.equals('', noDescKey.join(','), `缺 descKey 的戰法：${noDescKey.join(',')}`);
        assert.equals('', missing.join(','), `說明缺漏：${missing.join(',')}`);
        assert.equals('', notJa.join(','), `ja 說明沒有假名（疑似未翻譯）：${notJa.join(',')}`);
    });

    suite.test('每筆戰法都有施放分組，分組有音效（battle-audio-layers tactic.clips）與特效配方', () => {
        const noGroup: string[] = [];
        const noClip: string[] = [];
        const noRecipe: string[] = [];
        for (const t of tactics) {
            const group = tacticVfxGroupOf(t.battleSkillId);
            if (!group) { noGroup.push(`${t.id}(${t.battleSkillId})`); continue; }
            if (!(audio.clips[group] ?? []).length) noClip.push(group);
            if (!TACTIC_VFX_RECIPES[group]) noRecipe.push(group);
        }
        assert.equals('', noGroup.join(','), `沒有施放特效分組（會落到通用光效、無專屬音效）：${noGroup.join(',')}`);
        assert.equals('', noClip.join(','), `分組沒有音效：${noClip.join(',')}`);
        assert.equals('', noRecipe.join(','), `分組沒有特效配方：${noRecipe.join(',')}`);
    });

    return suite;
}
