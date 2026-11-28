/**
 * LifeSkills.test.ts — 生活技能、生活白因子、同好相性（QLIFE-03，doc_spec_1499，PROG-2-10319）
 * 驗收：TC-LIFE-01～07
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    DEFAULT_LIFE_SKILLS as CFG, DEFAULT_LIFE_SKILLS_PROFILE as PROF, DEFAULT_LINEAGE_COMPAT as COMPAT,
    LifeSkillBook, clampCompat, deriveStartSkills, factorEffectAt, feastPhantomEffect, combineControlResist, levelOfExp, lifeHobbyCompat,
    passRateOf, peerBubbleSkill, practiceFromChoices, sampleLifeFactor, validateLifeSkillsConfig, validateLineageCompat,
} from '../assets/scripts/core/life/LifeSkills';
import type { LifeSkillsConfig } from '../assets/scripts/core/life/LifeSkills';
import { buildPeerHint, buildSkillRows, formatBonus } from '../assets/scripts/ui/life/LifeSkillPresenter';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const I18N = path.join(__dirname, '..', 'assets', 'resources', 'i18n');
const readJson = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const near = (a: number, b: number, msg: string) => assert.isTrue(Math.abs(a - b) < 1e-9, `${msg}：${a} vs ${b}`);

export function createLifeSkillsSuite(): TestSuite {
    const suite = new TestSuite('LifeSkills (QLIFE-03, PROG-2-10319)');

    suite.test('TC-LIFE-01 同好相性：雙方 ≥ Lv3 才 +0.06、共有多項不疊加、夾 ±0.20', () => {
        near(COMPAT.lifeHobby.bonus, 0.06, 'bonus');
        assert.isFalse(COMPAT.lifeHobby.stackable);
        assert.equals(null, lifeHobbyCompat(CFG, COMPAT, { fishing: 3 }, { fishing: 2 }));
        const one = lifeHobbyCompat(CFG, COMPAT, { fishing: 3 }, { fishing: 4 })!;
        assert.equals('fishing', one.skillId);
        near(one.bonus, 0.06, '單項');
        const multi = lifeHobbyCompat(CFG, COMPAT, { fishing: 3, music_tea: 5 }, { fishing: 3, music_tea: 4 })!;
        assert.equals('music_tea', multi.skillId);
        near(multi.bonus, 0.06, '多項仍只算一次');
        // 夾值：0.08＋0.10＋0.06 ＝ 0.24 → 0.20；負向 −0.05 不夾
        near(clampCompat(COMPAT, [0.08, 0.10], one), 0.2, '夾上限');
        near(clampCompat(COMPAT, [0.08], one), 0.14, '未達上限');
        near(clampCompat(COMPAT, [-0.3], null), -0.2, '夾下限');
        // UI 詳情列
        const hint = buildPeerHint({ fishing: 3 }, { fishing: 3 })!;
        assert.equals('life.skill.peer.detail', hint.detailKey);
        assert.equals('+0.06', formatBonus(hint.bonus));
        assert.equals(null, buildPeerHint({ fishing: 2 }, { fishing: 3 }));
    });

    suite.test('TC-LIFE-02 宿敵 −0.05＋同好 +0.06 ＝ +0.01（稀有覺醒 +0.05 屬 1495，不被同好覆蓋）', () => {
        const h = lifeHobbyCompat(CFG, COMPAT, { smithing: 3 }, { smithing: 3 });
        near(clampCompat(COMPAT, [-0.05], h), 0.01, '宿敵抵銷');
        // 同好計算只回加成，不含任何稀有覺醒欄位
        assert.isFalse('rareAwaken' in (h as object));
    });

    suite.test('TC-LIFE-03 Lv4 才進白因子池、Lv5 出手 ×1.25、每位傳承師最多 1 個', () => {
        assert.equals(null, sampleLifeFactor(CFG, { smithing: 3, fishing: 1 }, seq(0, 0, 0)), 'Lv3 不進池');
        const lv4 = sampleLifeFactor(CFG, { smithing: 4 }, seq(0, 0.0, 0))!;
        assert.equals('life_forged', lv4.factorKey);
        assert.equals(1, lv4.stars);
        near(passRateOf(CFG, 4), 0.25, 'Lv4 出手率');
        near(passRateOf(CFG, 5), 0.3125, 'Lv5 出手率 ×1.25');
        // 出手失敗：亂數 ≥ passRate
        assert.equals(null, sampleLifeFactor(CFG, { smithing: 4 }, seq(0, 0.26, 0)));
        assert.isTrue(sampleLifeFactor(CFG, { smithing: 5 }, seq(0, 0.30, 0.99)) !== null, 'Lv5 0.30 仍成功');
        assert.equals(null, sampleLifeFactor(CFG, { smithing: 5 }, seq(0, 0.32, 0)), 'Lv5 0.32 失敗');
        // Lv5 星數表：最低 2★，最高 5★
        assert.equals(2, sampleLifeFactor(CFG, { herbal: 5 }, seq(0, 0, 0))!.stars);
        assert.equals(5, sampleLifeFactor(CFG, { herbal: 5 }, seq(0, 0, 0.99))!.stars);
        // 多個候選仍只回 1 個
        const r = sampleLifeFactor(CFG, { smithing: 5, fishing: 4, herbal: 4 }, seq(0.5, 0, 0));
        assert.isTrue(r !== null && typeof r.factorKey === 'string');
        // 大量抽樣：Lv5 成功率 ≈ 0.3125
        let seed = 12345;
        const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
        let ok = 0;
        for (let i = 0; i < 20000; i++) if (sampleLifeFactor(CFG, { smithing: 5 }, rnd)) ok++;
        assert.inRange(ok / 20000, 0.295, 0.33, 'Lv5 成功率');
    });

    suite.test('TC-LIFE-04 life_feast 觸發靈獸幻影：1～3★ 回血、4★ 起可選延長（暫定數值）', () => {
        near(feastPhantomEffect(CFG, 5, false).healRatio, 0.08, '5★ 回血 8%');
        near(feastPhantomEffect(CFG, 1, false).healRatio, 0.016, '1★ 回血');
        near(feastPhantomEffect(CFG, 5, true).extendTurns, 1, '5★ 延長 1 回合');
        assert.equals(0, feastPhantomEffect(CFG, 3, true).extendTurns, '3★ 不能延長');
        near(feastPhantomEffect(CFG, 3, true).healRatio, 0.048, '3★ 選延長仍回血');
        // 其他白因子的 5★ 上限對得上規格
        const ser = factorEffectAt(CFG, 'life_serenity', 5)!.combat;
        near(ser.confuseTauntResistPerStar, 0.3, '澄心 5★ 30%');
        near(ser.resistCap, 0.75, '澄心上限 0.75（不被星數放大）');
        near(combineControlResist(0.5, 0.3, ser.resistCap), 0.65, '堅韌 0.5 × 澄心 0.3 相乘 = 0.65');
        near(combineControlResist(0.7, 0.3, ser.resistCap), 0.75, '夾上限 0.75');
        near(factorEffectAt(CFG, 'life_forged', 5)!.combat.duelBreakPerStar, 0.06, '百鍊破防 6%');
        near(factorEffectAt(CFG, 'life_angler', 5)!.combat.burstTriggerRatePerStar, 0.04, '靜候 +4%');
        near(factorEffectAt(CFG, 'life_board', 5)!.combat.tacticRatePerStar, 0.04, '觀局 +4%');
        near(factorEffectAt(CFG, 'life_vitality', 5)!.life.lifespanDecayCutPerStar, 0.2, '養生 ×0.80');
        near(factorEffectAt(CFG, 'life_serenity', 5)!.life.moodDropCutPerStar, 0.5, '澄心心情減半');
        assert.equals(null, factorEffectAt(CFG, 'no_such', 3));
    });

    suite.test('TC-LIFE-05 UI 文字無「AI」「系統」字樣；引導官名走 ui.guide.name', () => {
        const keys = new Set<string>();
        for (const s of CFG.skills) { keys.add(s.nameKey); keys.add(s.factorNameKey); }
        for (const k of ['life.skill.lv1', 'life.skill.lv2', 'life.skill.lv3', 'life.skill.lv4', 'life.skill.lv5', 'life.skill.panel.title',
            'life.skill.panel.hobby', 'life.skill.peer.detail', 'life.skill.peer.guide', 'life.skill.peer.bubble', 'ui.guide.name',
            'life.skill.line.lvUp3', 'life.skill.line.practice', 'life.skill.line.peer', 'life.skill.line.tired',
            'life.skill.line.afterRitual', 'life.skill.line.hintPast']) keys.add(k);
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const d = readJson(path.join(I18N, `${loc}.json`));
            for (const k of keys) {
                const v: string = d[k];
                assert.isTrue(typeof v === 'string' && v.length > 0, `${loc} 缺 ${k}`);
                assert.isFalse(/\bAI\b|系統|系统|システム|\bsystem\b/i.test(v), `${loc} ${k} 含禁字：${v}`);
            }
        }
        assert.equals('阿米', readJson(path.join(I18N, 'zh-TW.json'))['ui.guide.name']);
        assert.equals('ui.guide.name', buildPeerHint({ fishing: 3 }, { fishing: 3 })!.guideNameKey);
    });

    suite.test('TC-LIFE-06 練習：場景對應、愛好 ×1.5、疲勞、累癱無效、指導、升等門檻', () => {
        const book = new LifeSkillBook(CFG, { schema: 'x', generals: { a: { skills: {}, hobby: ['fishing'] }, b: { skills: {}, hobby: [] } } });
        near(book.practiceSlot('b', 'out_river')[0].gained, 4, '一般 4');
        near(book.practiceSlot('a', 'out_river')[0].gained, 6, '愛好 6');
        near(book.practiceSlot('a', 'out_river', { energyLevel: 'tired' })[0].gained, 3, '疲勞 ×0.5');
        assert.lengthEquals(0, book.practiceSlot('a', 'out_river', { energyLevel: 'exhausted' }));
        assert.lengthEquals(0, book.practiceSlot('a', 'gov_hall'), '無對應場景不加');
        near(book.practiceSlot('b', 'out_river', { festivals: ['fest_icelake'] })[0].gained, 6, '冰湖節慶 ×1.5');
        assert.lengthEquals(0, book.practiceSlot('b', 'home_garden'), '節慶沒開不加');
        near(book.practiceSlot('b', 'home_garden', { festivals: ['fest_moon'] })[0].gained, 6, '中秋後花園');
        near(book.coach('b', 'mkt_teahouse')[0].gained, 20, '指導 +20');
        assert.lengthEquals(0, book.coach('b', 'mkt_teahouse', { energyLevel: 'exhausted' }));
        assert.equals(0, levelOfExp(CFG, 29));
        assert.equals(1, levelOfExp(CFG, 30));
        assert.equals(3, levelOfExp(CFG, 360));
        assert.equals(5, levelOfExp(CFG, 2000));
        // 接作息：吃 LifeSceneChooser 的 choices
        const out = practiceFromChoices(book, { a: { sceneId: 'out_river' }, b: { sceneId: 'gov_hall' } }, id => (id === 'a' ? 'fresh' : 'ok'));
        assert.isTrue(!!out.a && !out.b);
        // 升等：愛好者在河邊連練到 Lv3
        const hb = new LifeSkillBook(CFG, { schema: 'x', generals: { h: { skills: {}, hobby: ['fishing'] } } });
        let n = 0;
        while (hb.level('h', 'fishing') < 3) { hb.practiceSlot('h', 'out_river'); n++; }
        assert.equals(60, n, '360/6＝60 時段');
        // 存檔往返
        const b2 = new LifeSkillBook(CFG, PROF, hb.snapshot());
        assert.equals(3, b2.level('h', 'fishing'));
        // 名人表起始：周瑜音律茶道 Lv3、貂蟬 Lv2 → 可成同好需貂蟬升到 3
        const book2 = new LifeSkillBook(CFG, PROF);
        assert.equals(3, book2.level('zhou-yu', 'music_tea'));
        assert.equals(2, book2.level('diao-chan', 'music_tea'));
        assert.equals(null, lifeHobbyCompat(CFG, COMPAT, book2.levels('zhou-yu'), book2.levels('diao-chan')));
        while (book2.level('diao-chan', 'music_tea') < 3) book2.practiceSlot('diao-chan', 'mkt_teahouse');
        assert.equals('music_tea', lifeHobbyCompat(CFG, COMPAT, book2.levels('zhou-yu'), book2.levels('diao-chan'))!.skillId);
        // Q 頭泡泡：同場景才冒
        assert.equals('music_tea', peerBubbleSkill(CFG, COMPAT, { scene: 'mkt_teahouse', levels: book2.levels('zhou-yu') }, { scene: 'mkt_teahouse', levels: book2.levels('diao-chan') }));
        assert.equals(null, peerBubbleSkill(CFG, COMPAT, { scene: 'mkt_teahouse', levels: book2.levels('zhou-yu') }, { scene: 'out_bamboo', levels: book2.levels('diao-chan') }));
        // 人物頁列
        const rows = buildSkillRows(book2.snapshot()['zhou-yu'], ['music_tea']);
        assert.equals('music_tea', rows[0].skillId);
        assert.isTrue(rows[0].hobby && rows[0].factorNameKey === null && rows[0].level === 3);
    });

    suite.test('TC-LIFE-07 資料 fail-fast、場景 id、20 位名將、屬性推導', () => {
        const bad = JSON.parse(JSON.stringify(CFG)) as LifeSkillsConfig;
        bad.levelExp = [1, 2];
        assert.throws(() => validateLifeSkillsConfig(bad), 'levelExp 長度');
        const bad2 = JSON.parse(JSON.stringify(CFG)) as LifeSkillsConfig;
        delete (bad2 as unknown as Record<string, unknown>).energyMul;
        assert.throws(() => validateLifeSkillsConfig(bad2), '缺 energyMul');
        const bad3 = JSON.parse(JSON.stringify(CFG)) as LifeSkillsConfig;
        bad3.starTable['4'] = [[1, 0.5]];
        assert.throws(() => validateLifeSkillsConfig(bad3), '機率和');
        assert.throws(() => validateLineageCompat({ schema: 'x', compatCap: 0.2 } as never), '缺 lifeHobby');
        assert.equals(6, CFG.skills.length);
        assert.equals(5, CFG.maxLevel);
        assert.equals(3, CFG.hobbyCompatMinLv);
        assert.equals(4, CFG.whiteFactorMinLv);
        near(CFG.lv5FactorRateMul, 1.25, 'lv5');
        // 場景 id 要嘛在 life-scenes.json 要嘛列入 plannedScenes
        const scenes = new Set<string>((readJson(path.join(DATA, 'life-scenes.json')).scenes as Array<{ id: string }>).map(s => s.id));
        const planned = new Set(CFG.plannedScenes);
        for (const s of CFG.skills) {
            for (const sc of s.scenes) assert.isTrue(scenes.has(sc) || planned.has(sc), `${s.id} 場景 ${sc} 不存在`);
            for (const f of s.festivals) assert.isTrue(scenes.has(f.scene), `${s.id} 節慶場景 ${f.scene}`);
        }
        for (const p of CFG.plannedScenes) assert.isFalse(scenes.has(p), `${p} 已入檔，請移出 plannedScenes`);
        // 20 位名將存在於 generals.json，技能 id 合法，等級 ≤ 3
        const ids = new Set(CFG.skills.map(s => s.id));
        const generals = new Set<string>((readJson(path.join(DATA, 'generals.json')) as Array<{ id: string }>).map(g => g.id));
        const keys = Object.keys(PROF.generals);
        assert.equals(20, keys.length);
        for (const k of keys) {
            assert.isTrue(generals.has(k), `generals.json 沒有 ${k}`);
            for (const sk of Object.keys(PROF.generals[k].skills)) {
                assert.isTrue(ids.has(sk), `${k} 技能 ${sk}`);
                assert.inRange(PROF.generals[k].skills[sk], 1, 3);
            }
            for (const h of PROF.generals[k].hobby) assert.isTrue(PROF.generals[k].skills[h] > 0, `${k} 愛好 ${h} 需已學`);
        }
        // 屬性推導：高武力→鍛造、高智力政務→弈棋書畫
        const d1 = deriveStartSkills(CFG, { str: 100, pol: 60, lea: 85, int: 30, cha: 40 });
        assert.equals(2, d1.levels.smithing);
        assert.equals('smithing', d1.hobby[0]);
        const d2 = deriveStartSkills(CFG, { str: 10, pol: 90, lea: 20, int: 95, cha: 60 });
        assert.equals(2, d2.levels.chess_art);
        const d3 = deriveStartSkills(CFG, { str: 10, pol: 20, lea: 20, int: 20, cha: 20 });
        assert.equals(0, Object.keys(d3.levels).length);
        assert.equals(0, d3.hobby.length);
    });

    return suite;
}
