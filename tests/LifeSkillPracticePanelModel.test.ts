/**
 * LifeSkillPracticePanelModel.test.ts — 練習結算頁的高等級好處列（PROG-2-11148）
 * 驗收：未達門檻只給解鎖提示；Lv4／Lv5 好處列不同；戰場列不帶數值；i18n 分檔四語系鍵齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { buildHighPerkRows } from '../assets/scripts/ui/life/LifeSkillPresenter';
import { DEFAULT_LIFE_SKILLS } from '../assets/scripts/core/life/LifeSkills';

export function createLifeSkillPracticePanelModelSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPracticePanelModel 高等級好處列 (PROG-2-11148)');
    const min = DEFAULT_LIFE_SKILLS.whiteFactorMinLv;

    suite.test('未知技能回空陣列', () => {
        assert.equals(0, buildHighPerkRows('no_such_skill', 5).length, '未知技能');
    });

    suite.test('Lv1、Lv3（< 門檻）只有一列解鎖提示，帶門檻等級', () => {
        for (const lv of [1, 3]) {
            const rows = buildHighPerkRows('smithing', lv);
            assert.equals(1, rows.length, `Lv${lv} 一列`);
            assert.equals('locked', rows[0].kind, '解鎖提示');
            assert.equals(String(min), rows[0].args[0], '門檻等級');
        }
    });

    suite.test('Lv4 與 Lv5 的好處列不同：Lv5 多出額外怪癖列與傳承倍率', () => {
        const kinds4 = buildHighPerkRows('smithing', min).map(r => r.kind);
        const kinds5 = buildHighPerkRows('smithing', DEFAULT_LIFE_SKILLS.maxLevel).map(r => r.kind);
        assert.isTrue(kinds4.indexOf('personality') >= 0, 'Lv4 有個性列');
        assert.isFalse(kinds4.indexOf('personalityExtra') >= 0, 'Lv4 無額外怪癖');
        assert.isTrue(kinds5.indexOf('personalityExtra') >= 0, 'Lv5 有額外怪癖');
        const extra = buildHighPerkRows('smithing', DEFAULT_LIFE_SKILLS.maxLevel).find(r => r.kind === 'personalityExtra')!;
        assert.equals('25', extra.args[0], 'Lv5 額外怪癖 25%');
        const inh5 = buildHighPerkRows('smithing', DEFAULT_LIFE_SKILLS.maxLevel).find(r => r.kind === 'inherit')!;
        assert.equals('life.perk.row.inheritMax', inh5.key, 'Lv5 傳承列帶倍率');
        const inh4 = buildHighPerkRows('smithing', min).find(r => r.kind === 'inherit')!;
        assert.equals('life.perk.row.inherit', inh4.key, 'Lv4 傳承列不帶倍率');
    });

    suite.test('戰場小加成列只標「準備中」，不帶任何數字參數', () => {
        const row = buildHighPerkRows('smithing', DEFAULT_LIFE_SKILLS.maxLevel).find(r => r.kind === 'battle')!;
        assert.isTrue(!!row, '鍛造有戰場小加成列');
        assert.equals(0, row.args.length, '無數值參數');
        assert.equals('life.perk.battleNote.pending', row.argKeys[0], '標準備中');
    });

    suite.test('好處列數不超過面板節點池（5 列）', () => {
        for (const s of DEFAULT_LIFE_SKILLS.skills) {
            assert.isTrue(buildHighPerkRows(s.id, DEFAULT_LIFE_SKILLS.maxLevel).length <= 5, `${s.id} 列數`);
        }
    });

    suite.test('i18n 分檔 T06 四語系鍵齊全且參數佔位一致', () => {
        const dir = path.resolve(__dirname, '../assets/resources/i18n/parts');
        const load = (l: string): Record<string, string> => JSON.parse(fs.readFileSync(path.join(dir, `T06.${l}.json`), 'utf-8'));
        const base = load('zh-TW');
        const keys = Object.keys(base);
        assert.isTrue(keys.length >= 7, '至少 7 鍵');
        for (const l of ['zh-CN', 'en', 'ja']) {
            const o = load(l);
            for (const k of keys) {
                assert.isTrue(typeof o[k] === 'string' && o[k].length > 0, `${l} 缺 ${k}`);
                const ph = (x: string) => (x.match(/\{\d\}/g) ?? []).sort().join(',');
                assert.equals(ph(base[k]), ph(o[k]), `${l} ${k} 佔位一致`);
            }
        }
        for (const r of ['locked', 'personality', 'personalityExtra', 'domestic', 'battle', 'inherit', 'inheritMax']) {
            assert.isTrue(!!base[`life.perk.row.${r}`], `缺 ${r}`);
        }
    });

    return suite;
}
