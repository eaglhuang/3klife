/**
 * LifeSkillPracticePanelModel.test.ts — 練習結算頁的高等級好處列（PROG-2-11148）
 * 驗收：未達門檻只給解鎖提示；Lv4／Lv5 好處列不同；戰場列不帶數值；i18n 分檔四語系鍵齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { buildHighPerkRows } from '../assets/scripts/ui/life/LifeSkillPresenter';
import { DEFAULT_LIFE_SKILLS } from '../assets/scripts/core/life/LifeSkills';
import {
    FISH_PROGRESS_PER_SEC, PRACTICE_DURATION_SEC, SMITH_HEAT_PERIOD_SEC,
    heatAt, isHot, newPracticeRound, practicePerformanceOf, setPracticeHolding, settlementProgress,
    SMITH_TUNE, startPracticeRound, tapPracticeRound, tickPracticeRound, practiceSkillIdOf,
    PORTRAIT_PANEL_ASPECT, practicePanelRect,
} from '../assets/scripts/ui/life/LifeSkillPracticePanelModel';
import { DEFAULT_LIFE_SKILLS as LIFE_CFG, DEFAULT_LIFE_SKILLS_PROFILE as PROF, findLifeSkillDef, lifeSkillDefs } from '../assets/scripts/core/life/LifeSkills';
import { parseLifeSkillPracticeConfig, resolvePractice } from '../assets/scripts/core/life/LifeSkillPracticeEngine';
import practiceJson from '../assets/resources/data/life-skill-practice-mini.json';
import hotspotsJson from '../assets/resources/data/life-practice-hotspots.json';

const CFG = parseLifeSkillPracticeConfig(practiceJson as unknown);
const HOT_T = SMITH_HEAT_PERIOD_SEC / 4; // 熱度 0.5，位於紅熱區正中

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

    suite.test('通用按時機：沿用資料檔節奏與紅區，敲滿 taps 次即結束並回報 timing 表現', () => {
        const t = CFG.games.timing;
        const tune = { taps: t.taps, periodSec: t.periodSec, hotMin: t.hotMin, hotMax: t.hotMax };
        let s = startPracticeRound(newPracticeRound(), 'timing', tune);
        assert.equals('timing', s.game);
        assert.isTrue(isHot(t.periodSec / 4, tune.hotMin, tune.hotMax, tune.periodSec));
        assert.isFalse(isHot(0, tune.hotMin, tune.hotMax, tune.periodSec));
        for (let i = 0; i < t.taps; i++) {
            s = tapPracticeRound({ ...s, elapsedSec: t.periodSec / 4 });
        }
        assert.equals('result', s.phase);
        assert.equals('complete', s.endedBy);
        const perf = practicePerformanceOf(s);
        assert.equals('timing', perf!.game);
        assert.equals(t.taps, (perf as { hits: number }).hits);
    });

    suite.test('通用按時機未傳節奏時退回鍛造預設；非敲擊玩法不接受敲擊', () => {
        const s = startPracticeRound(newPracticeRound(), 'timing');
        assert.equals(SMITH_TUNE, s.tune);
        assert.equals(s, startPracticeRound(s, 'timing'));
        const f = startPracticeRound(newPracticeRound(), 'fishing');
        assert.equals(f, tapPracticeRound(f));
    });

    suite.test('技能鍵解析：smithing／fishing 即自身；timing 缺 skillId 回 null，不產生 undefined 鍵', () => {
        assert.equals('smithing', practiceSkillIdOf('smithing'));
        assert.equals('fishing', practiceSkillIdOf('fishing', null));
        assert.equals('cooking', practiceSkillIdOf('timing', 'cooking'));
        assert.equals(null, practiceSkillIdOf('timing'));
        assert.equals(null, practiceSkillIdOf('timing', '  '));
        assert.equals(null, practiceSkillIdOf('timing', 'undefined'));
        assert.equals(null, practiceSkillIdOf(null));
    });

    suite.test('每個練習熱區入口都能解析到 skillId，且組出的鍵不含 undefined', () => {
        const spots = (hotspotsJson as unknown as { hotspots: Array<{ game: 'smithing' | 'fishing' | 'timing'; skillId?: string }> }).hotspots;
        assert.isTrue(spots.length > 0);
        for (const spot of spots) {
            const id = practiceSkillIdOf(spot.game, spot.skillId);
            assert.isTrue(id !== null && id.length > 0);
            assert.isTrue(findLifeSkillDef(LIFE_CFG, id!) !== undefined);
            assert.isFalse(`life.practice.${id}.name`.includes('undefined'));
        }
    });

    suite.test('第二批技能（自帶 levelExp）：結算進度用該技能曲線，不沿用全域表', () => {
        const second = lifeSkillDefs(LIFE_CFG).find((d) => Array.isArray(d.levelExp) && d.levelExp.length > 0 && d.id !== 'smithing' && d.id !== 'fishing');
        assert.isTrue(second !== undefined);
        const def = findLifeSkillDef(LIFE_CFG, second!.id);
        assert.isTrue(def !== undefined);
        const curve = def!.levelExp!;
        const p = settlementProgress(LIFE_CFG, curve[0] + 5, curve);
        assert.equals(1, p.level);
        assert.equals(5, p.intoLevel);
        assert.equals(curve[1] - curve[0], p.bandSize);
        assert.equals(curve[1] - (curve[0] + 5), p.toNext);
        const top = settlementProgress(LIFE_CFG, curve[curve.length - 1], curve);
        assert.equals(curve.length, top.level);
        assert.isTrue(top.maxed);
    });

    suite.test('練習面板版面：橫式不變；直式近滿版且不被拉長', () => {
        const land = practicePanelRect(1920, 1080);
        assert.isTrue(land.fx === 0.2 && land.fy === 0.18 && land.fw === 0.6 && land.fh === 0.64, '橫式維持原版面');
        for (const [w, h] of [[1080, 1920], [1080, 2340], [768, 1024]]) {
            const r = practicePanelRect(w, h);
            const aspect = (r.fw * w) / (r.fh * h);
            assert.isTrue(Math.abs(aspect - PORTRAIT_PANEL_ASPECT) < 0.01, `${w}x${h} 寬高比 ${aspect.toFixed(2)}`);
            assert.isTrue(r.fw >= 0.9 && r.fx >= 0 && r.fy >= 0 && r.fx + r.fw <= 1 && r.fy + r.fh <= 1, `${w}x${h} 不出畫面`);
        }
    });

    return suite;
}
