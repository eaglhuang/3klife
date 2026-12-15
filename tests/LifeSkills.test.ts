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
import { SKILL_CARD, SKILL_POOL, skillWindow, buildPeerHint, buildSkillRows, formatBonus, layoutSkillCard, lifeIdOfCast } from '../assets/scripts/ui/life/LifeSkillPresenter';
import { findPeerPair, gatherTargets, pairKey, settleStreetSlot } from '../assets/scripts/ui/life/StreetSkillModel';
import type { StreetSkillActor } from '../assets/scripts/ui/life/StreetSkillModel';
import type { StreetQHeadConfig } from '../assets/scripts/ui/life/StreetQHeadModel';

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
                assert.isFalse(/血統|血统|遺傳|遗传|血脈|血脉|遺伝|bloodline|genetic|heredit/i.test(v), `${loc} ${k} 含禁字（血統／遺傳）：${v}`);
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
        assert.isTrue(!book.practiceSlot('b', 'home_garden').some(r => r.skillId === 'music_tea'), '節慶沒開不加（music_tea）');
        // home_garden 也有第二批的醃菜，故以技能 id 取值
        const moon = book.practiceSlot('b', 'home_garden', { festivals: ['fest_moon'] }).find(r => r.skillId === 'music_tea');
        near(moon!.gained, 6, '中秋後花園');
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

    suite.test('TC-LIFE-07 資料 fail-fast、場景 id、235 位名將、屬性推導', () => {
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
        const hosted = CFG.hostedScenes ?? {};
        for (const [from, host] of Object.entries(hosted)) {
            assert.isTrue(scenes.has(host), `承載場景 ${host} 要在 life-scenes.json`);
            assert.isFalse(planned.has(from), `${from} 已由 ${host} 承載，不可再列 plannedScenes`);
        }
        for (const s of CFG.skills) {
            for (const sc of s.scenes) assert.isTrue(scenes.has(sc) || planned.has(sc) || sc in hosted, `${s.id} 場景 ${sc} 不存在`);
            for (const f of s.festivals) assert.isTrue(scenes.has(f.scene), `${s.id} 節慶場景 ${f.scene}`);
        }
        for (const p of CFG.plannedScenes) assert.isFalse(scenes.has(p), `${p} 已入檔，請移出 plannedScenes`);
        // 235 位名將存在於 generals.json，技能 id 合法，等級 ≤ 3
        const ids = new Set<string>([...CFG.skills.map(s => s.id), ...(readJson(path.join(DATA, "life-skill-catalog.json")).skills as Array<{ id: string }>).map(s => s.id)]);
        const generals = new Set<string>((readJson(path.join(DATA, 'generals.json')) as Array<{ id: string }>).map(g => g.id));
        const keys = Object.keys(PROF.generals);
        assert.equals(235, keys.length);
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

    suite.test('TC-LIFE-08 人物頁生活技能卡：版位走比例、最多六格、Lv0 不列、空則高度 0', () => {
        assert.equals(0, layoutSkillCard(520, 0).height);
        assert.equals(0, layoutSkillCard(520, 0).cells.length);
        const six = layoutSkillCard(520, 6);
        assert.equals(6, six.cells.length);
        assert.equals(SKILL_CARD.padY * 2 + SKILL_CARD.titleH + 3 * SKILL_CARD.rowH, six.height);
        assert.equals(SKILL_POOL, layoutSkillCard(520, 99).cells.length);
        // 技能不限數量：視窗只取 SKILL_POOL 格，捲動可到最後一列，節點數不隨技能數增加
        const w0 = skillWindow(50, 0);
        assert.equals(SKILL_POOL, w0.end - w0.start);
        const wEnd = skillWindow(50, 999);
        assert.equals(50, wEnd.end);
        assert.equals(wEnd.maxScrollRow, wEnd.scrollRow);
        assert.equals(0, skillWindow(0, 5).end);
        assert.equals(0, skillWindow(3, 5).scrollRow);
        // 兩欄不出卡片、不重疊
        const [c0, c1] = six.cells;
        assert.isTrue(c0.x + c0.w < c1.x, '兩欄不重疊');
        assert.isTrue(c1.x + c1.w <= 260 + 1e-6, '右欄不出卡');
        assert.isTrue(c0.x >= -260 - 1e-6, '左欄不出卡');
        // 寬度翻倍，欄寬與位置同比例變化
        const wide = layoutSkillCard(1040, 6);
        near(wide.cells[0].w, six.cells[0].w * 2, '欄寬隨卡寬');
        near(wide.cells[1].x, six.cells[1].x * 2, '右欄位置隨卡寬');
        // 列由上往下排、經驗條在文字下方
        assert.isTrue(six.cells[0].labelY > six.cells[2].labelY && six.cells[2].labelY > six.cells[4].labelY);
        assert.isTrue(six.cells[0].barY < six.cells[0].labelY);
        // 帳本→列：只列 Lv≥1，愛好標記、等級高者在前
        const book = new LifeSkillBook(CFG, PROF);
        book.practiceSlot('zhou-yu', 'mkt_teahouse');
        const exps: Record<string, number> = {};
        for (const sk of CFG.skills) exps[sk.id] = book.exp('zhou-yu', sk.id);
        const rows = buildSkillRows(exps, CFG.skills.filter(sk => book.isHobby('zhou-yu', sk.id)).map(sk => sk.id));
        assert.equals('music_tea', rows[0].skillId);
        assert.isTrue(rows[0].hobby);
        assert.isTrue(rows.every(r => r.level >= 1));
        // 存檔往返：快照還原後經驗一致
        const again = new LifeSkillBook(CFG, PROF, book.snapshot());
        near(again.exp('zhou-yu', 'music_tea'), book.exp('zhou-yu', 'music_tea'), '存檔往返');
        assert.equals('zhang-fei', lifeIdOfCast('zhang_fei'));
    });

    suite.test('TC-LIFE-09 市井大街：時段結算只算站定者、場景對應、疲勞、承載場景', () => {
        const book = new LifeSkillBook(CFG, { schema: 'x', generals: {} });
        const actors: StreetSkillActor[] = [
            { castId: 'a_one', venue: 'mkt_smithy', settled: true, x: 0 },
            { castId: 'b_two', venue: 'mkt_smithy', settled: false, x: 0 },
            { castId: 'c_three', venue: 'mkt_street', settled: true, x: 0 },
        ];
        const res = settleStreetSlot(book, actors, () => 'ok');
        // 市井大街現也承載第二批技能（交易、攤販）；b_two 走路中不結算
        assert.isTrue(!res['b_two'], '走路中不算');
        assert.isTrue(res['c_three'].every(r => ['trading', 'street_stall'].indexOf(r.skillId) >= 0), '大街技能應為交易／攤販');
        assert.equals('smithing', res['a_one'][0].skillId);
        near(book.exp('a-one', 'smithing'), 4, '站定者 +4');
        near(book.exp('b-two', 'smithing'), 0, '走路中不算');
        const tired = settleStreetSlot(book, [actors[0]], () => 'tired');
        near(tired['a_one'][0].gained, 2, '疲勞減半');
        assert.equals(0, Object.keys(settleStreetSlot(book, [actors[0]], () => 'exhausted')).length);
        // 藥鋪由醫館承載：兩處都練岐黃採藥
        assert.equals('mkt_clinic', CFG.hostedScenes!['mkt_pharmacy']);
        assert.equals('herbal', book.practiceSlot('x', 'mkt_pharmacy')[0].skillId);
        assert.equals('herbal', book.practiceSlot('x', 'mkt_clinic')[0].skillId);
    });

    suite.test('TC-LIFE-10 同道中人：同場景＋同技能雙方 ≥ Lv3 才靠攏冒泡；冷卻；靠攏不疊', () => {
        const prof = { schema: 'x', generals: {
            'zhou-yu': { skills: { music_tea: 3 }, hobby: [] }, 'diao-chan': { skills: { music_tea: 3 }, hobby: [] },
            'da-qiao': { skills: { music_tea: 2 }, hobby: [] }, 'hua-tuo': { skills: { herbal: 3 }, hobby: [] },
        } };
        const book = new LifeSkillBook(CFG, prof);
        const at = (id: string, venue: string, settled = true): StreetSkillActor => ({ castId: id, venue, settled, x: 100 });
        const peers = [at('zhou_yu', 'mkt_teahouse'), at('diao_chan', 'mkt_teahouse')];
        const f = findPeerPair(book, peers, new Set())!;
        assert.equals('music_tea', f.skillId);
        assert.equals('zhou_yu', f.aId);
        assert.equals(null, findPeerPair(book, [at('zhou_yu', 'mkt_teahouse'), at('da_qiao', 'mkt_teahouse')], new Set()), 'Lv2 不算');
        assert.equals(null, findPeerPair(book, [at('zhou_yu', 'mkt_teahouse'), at('diao_chan', 'mkt_tavern')], new Set()), '不同場景不算');
        assert.equals(null, findPeerPair(book, [at('zhou_yu', 'mkt_teahouse'), at('diao_chan', 'mkt_teahouse', false)], new Set()), '走路中不算');
        assert.equals(null, findPeerPair(book, [at('zhou_yu', 'mkt_teahouse'), at('hua_tuo', 'mkt_teahouse')], new Set()), '不同技能不算');
        assert.equals(null, findPeerPair(book, peers, new Set([pairKey('diao_chan', 'zhou_yu')])), '冷卻中不重複');
        // 靠攏：間距＝need、左右順序不變、不疊
        const g = gatherTargets(100, 700, 140);
        near(g.bx - g.ax, 140, '間距');
        near((g.ax + g.bx) / 2, 400, '中點');
        const g2 = gatherTargets(700, 100, 140);
        assert.isTrue(g2.ax > g2.bx);
        // 設定：靠攏間距不小於最小間距（否則會被推開）；泡泡短暫
        const cfg = readJson(path.join(DATA, 'street-qhead-proto.json')) as StreetQHeadConfig;
        assert.isTrue(cfg.skill.gatherGapD >= cfg.box.minGapD, '靠攏間距 ≥ minGapD');
        assert.inRange(cfg.skill.peerBubbleSec, 1, 5);
        // 同道中人相性說明字串
        assert.equals('+0.06', formatBonus(buildPeerHint(book.levels('zhou-yu'), book.levels('diao-chan'))!.bonus));
        // 頭框色規則不變：女粉紅、男淺藍
        assert.equals('F', cfg.cast.find(c => c.id === 'diao_chan')!.gender);
        assert.isTrue(cfg.box.frameColor.F !== cfg.box.frameColor.M);
    });

    return suite;
}
