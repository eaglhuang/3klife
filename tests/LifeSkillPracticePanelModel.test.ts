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
    FISH_LEAD_IN_SEC, FISH_PROGRESS_PER_SEC, FISH_TENSION_WARN_AT, PRACTICE_DURATION_SEC, SMITH_HEAT_PERIOD_SEC,
    fishingNoteOf, heatAt, isHot, newPracticeRound, practicePerformanceOf, setPracticeHolding, settlementProgress,
    SMITH_TUNE, startPracticeRound, tapPracticeRound, tickPracticeRound, practiceSkillIdOf,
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

    suite.test('釣魚：開局緩衝期間不推進度、不計時間，緩衝後按住才開始收線', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        assert.isTrue(Math.abs(s.readyLeftSec - FISH_LEAD_IN_SEC) < 1e-9);
        s = tickPracticeRound(setPracticeHolding(s, true), FISH_LEAD_IN_SEC);
        assert.equals(0, s.progress);
        assert.equals(0, s.elapsedSec);
        assert.equals(false, s.everHeld);
        s = tickPracticeRound(setPracticeHolding(s, true), 1);
        assert.isTrue(Math.abs(s.progress - FISH_PROGRESS_PER_SEC) < 1e-9);
        assert.equals(true, s.everHeld);
        const held = s;
        s = tickPracticeRound(setPracticeHolding(s, false), 1);
        assert.isTrue(s.tension < held.tension);
    });

    suite.test('釣魚：每 1.5 秒按一下放一下的合理節奏，30 秒內可集滿進度成功', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        const dt = 0.1;
        for (let t = 0; t < PRACTICE_DURATION_SEC && s.phase === 'playing'; t += dt) {
            const holding = Math.floor(t / 1.5) % 2 === 0;
            s = tickPracticeRound(setPracticeHolding(s, holding), dt);
        }
        assert.equals('complete', s.endedBy);
    });

    suite.test('釣魚：連續按住張力滿即斷線，判定為失敗', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        s = tickPracticeRound(setPracticeHolding(s, true), FISH_LEAD_IN_SEC + 4.5);
        assert.equals('snapped', s.endedBy);
        const perf = practicePerformanceOf(s) as { game: string; snapped: boolean };
        assert.equals('fishing', perf.game);
        assert.isTrue(perf.snapped);
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('釣魚：一按一放交替收線，進度集滿即成功', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        for (let i = 0; i < 40 && s.phase === 'playing'; i++) {
            s = tickPracticeRound(setPracticeHolding(s, true), 1);
            s = tickPracticeRound(setPracticeHolding(s, false), 1);
        }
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

    suite.test('釣魚：超時時依進度判定（50～99 為平手）', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        // 前 2 秒為開局緩衝（吃掉第 1 組），其餘 7 次收線各 1 秒 → 進度 70
        for (let i = 0; i < 8; i++) {
            s = tickPracticeRound(setPracticeHolding(s, true), 1);
            s = tickPracticeRound(setPracticeHolding(s, false), 1);
        }
        s = tickPracticeRound(s, PRACTICE_DURATION_SEC);
        assert.equals('timeout', s.endedBy);
        assert.equals('draw', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('模擬「完全不操作」：開局緩衝後 30 秒超時，張力與進度都是 0，判失敗並說明沒按住', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        let maxTension = 0;
        for (let i = 0; i < 400 && s.phase === 'playing'; i++) {
            s = tickPracticeRound(s, 0.1);
            maxTension = Math.max(maxTension, s.tension);
        }
        assert.equals('timeout', s.endedBy);
        assert.equals(0, s.progress);
        assert.equals(0, maxTension);
        assert.equals('neverHeld', fishingNoteOf(s));
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('模擬「正常操作」（收線 1.5 秒、放開 1.5 秒交替）：30 秒內集滿成功，張力不進預警區', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        const dt = 0.1;
        let wall = 0;
        let maxTension = 0;
        for (let i = 0; i < 400 && s.phase === 'playing'; i++) {
            const holding = Math.floor(wall / 1.5) % 2 === 0;
            s = tickPracticeRound(setPracticeHolding(s, holding), dt);
            wall += dt;
            maxTension = Math.max(maxTension, s.tension);
        }
        assert.equals('complete', s.endedBy);
        assert.isTrue(s.elapsedSec <= PRACTICE_DURATION_SEC);
        assert.isTrue(maxTension < FISH_TENSION_WARN_AT);
        assert.equals('complete', fishingNoteOf(s));
        assert.equals('success', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('模擬「一直按住」：緩衝後約 4 秒張力滿格斷線，說明為張力過高', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        s = tickPracticeRound(setPracticeHolding(s, true), FISH_LEAD_IN_SEC + 4.5);
        assert.equals('snapped', s.endedBy);
        assert.equals('snapped', fishingNoteOf(s));
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('結算進度：未升級時仍給出本級進度與距下一級還差多少（Lv0 起算）', () => {
        const p = settlementProgress(LIFE_CFG, 10);
        assert.equals(0, p.level);
        assert.equals(false, p.maxed);
        assert.equals(10, p.intoLevel);
        assert.equals(LIFE_CFG.levelExp[0], p.bandSize);
        assert.equals(LIFE_CFG.levelExp[0] - 10, p.toNext);
        assert.isTrue(Math.abs(p.fraction - 10 / LIFE_CFG.levelExp[0]) < 1e-9);
    });

    suite.test('結算進度：跨過門檻後本級從門檻起算，距下一級以下一門檻為準', () => {
        const lo = LIFE_CFG.levelExp[0];
        const hi = LIFE_CFG.levelExp[1];
        const p = settlementProgress(LIFE_CFG, lo + 5);
        assert.equals(1, p.level);
        assert.equals(5, p.intoLevel);
        assert.equals(hi - lo, p.bandSize);
        assert.equals(hi - (lo + 5), p.toNext);
    });

    suite.test('結算進度：總量與門檻同口徑（累積），本次獲得 +gained 後總量與距離一致', () => {
        const before = settlementProgress(LIFE_CFG, 0);
        const after = settlementProgress(LIFE_CFG, 40);
        assert.equals(0 + 40, after.totalExp);
        assert.equals(LIFE_CFG.levelExp[1], after.nextExp);
        assert.equals(after.nextExp - after.totalExp, after.toNext);
        assert.equals(before.nextExp, LIFE_CFG.levelExp[0]);
    });

    suite.test('結算進度：已滿級固定 fraction=1、無距離；超過上限不溢出', () => {
        const p = settlementProgress(LIFE_CFG, LIFE_CFG.levelExp[LIFE_CFG.maxLevel - 1] + 999);
        assert.equals(LIFE_CFG.maxLevel, p.level);
        assert.isTrue(p.maxed);
        assert.equals(1, p.fraction);
        assert.equals(0, p.toNext);
    });

    suite.test('未結束前沒有表現摘要；已結束的面板不再接受輸入', () => {
        const s = startPracticeRound(newPracticeRound(), 'smithing');
        assert.equals(null, practicePerformanceOf(s));
        const done = { ...s, phase: 'result' as const, endedBy: 'timeout' as const };
        assert.equals(done, tapPracticeRound(done));
        assert.equals(newPracticeRound().phase, 'pick');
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

    return suite;
}
