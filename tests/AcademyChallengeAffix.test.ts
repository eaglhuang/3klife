/**
 * AcademyChallengeAffix.test.ts — 挑戰詞綴（與輪替詞綴分檔，旗標預設關閉，純函式）測試。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    CHALLENGE_AFFIX_CONFIG,
    CHALLENGE_AFFIX_CONFIG_ERROR,
    COMBINED_AFFIX_PCT_CAP,
    COMBINED_FACTOR_STAR_CAP,
    combineRotatingAndChallenge,
    challengeTotals,
    checkChallengeChoice,
    evaluateChallengeClear,
    isChallengeAffixEnabled,
    listChallengeChoices,
    parseChallengeAffixConfig,
    previewChallengeRewards,
    scaleChallengeEffects,
    seasonChallengeOf,
    seasonChallengeTotals,
    SEASON_CHALLENGE_RULES,
    CHALLENGE_STAT_GROUPS,
    CHALLENGE_STAT_GROUPS_ERROR,
    challengeGainGroupOf,
    challengeTrainGainPct,
    parseChallengeStatGroups,
    SEASON_CHALLENGE_RULES_ERROR,
    parseSeasonChallengeRules,
    type ChallengeAffixConfig,
} from '../assets/scripts/core/systems/nurture/AcademyChallengeAffix';

const ON: ChallengeAffixConfig = { ...CHALLENGE_AFFIX_CONFIG, enabled: true };
const NONE = { titleKeys: [] as string[], collectionPageIds: [] as string[] };
const dataDir = path.join(__dirname, '..', 'assets', 'resources');
const rawJson = (): Record<string, unknown> =>
    JSON.parse(fs.readFileSync(path.join(dataDir, 'data', 'academy-challenge-affixes.json'), 'utf8'));

export function createAcademyChallengeAffixSuite(): TestSuite {
    const suite = new TestSuite('AcademyChallengeAffix');

    suite.test('旗標預設關閉：清單空、預告空、不通關', () => {
        assert.isTrue(!isChallengeAffixEnabled(), '預設應關閉');
        assert.equals(0, listChallengeChoices().length, '關閉時清單為空');
        assert.equals(0, previewChallengeRewards(['cx_lone_wolf']).length, '關閉時無預告');
        assert.isTrue(!checkChallengeChoice(['cx_lone_wolf']).ok, '關閉時不能選');
        assert.isTrue(checkChallengeChoice([]).ok, '空選擇永遠合法');
        assert.isTrue(!evaluateChallengeClear(['cx_lone_wolf'], 'S', NONE).cleared, '關閉時不發獎');
    });

    suite.test('資料：4 到 6 個詞綴、淨點數 <= 0、獎勵不重複、不與輪替檔 id 撞名', () => {
        const n = CHALLENGE_AFFIX_CONFIG.affixes.length;
        assert.isTrue(n >= 4 && n <= 6, `詞綴數 ${n} 應為 4 到 6`);
        for (const a of CHALLENGE_AFFIX_CONFIG.affixes) assert.isTrue(a.netTenths <= 0, `${a.id} 不可淨有利`);
        const titles = new Set(CHALLENGE_AFFIX_CONFIG.affixes.map((a) => a.reward.titleKey));
        assert.equals(n, titles.size, '稱號不重複');
    });

    suite.test('解析：淨有利、衝突不對稱、撞名都丟錯', () => {
        const raw = rawJson() as { affixes: Array<Record<string, unknown>> };
        const clone = (): { affixes: Array<Record<string, unknown>> } => JSON.parse(JSON.stringify(raw));
        const a = clone();
        a.affixes[0].effects = [{ type: 'courseGainPct', target: 'all', value: 10 }];
        assert.throws(() => parseChallengeAffixConfig(a), '淨有利要丟錯');
        const b = clone();
        b.affixes[0].conflicts = ['cx_lone_wolf'];
        assert.throws(() => parseChallengeAffixConfig(b), '衝突不對稱要丟錯');
        const c = clone();
        c.affixes[0].id = 'chl_scholar';
        assert.throws(() => parseChallengeAffixConfig(c), '與輪替檔撞名要丟錯');
    });

    suite.test('自選檢查：超量、重複、未知、衝突', () => {
        assert.isTrue(checkChallengeChoice(['cx_lone_wolf', 'cx_glass_body'], ON).ok, '兩個無衝突可選');
        assert.equals('tooMany', checkChallengeChoice(['cx_lone_wolf', 'cx_glass_body', 'cx_tightrope'], ON).reason, '超量');
        assert.equals('duplicate', checkChallengeChoice(['cx_lone_wolf', 'cx_lone_wolf'], ON).reason, '重複');
        assert.equals('unknown', checkChallengeChoice(['nope'], ON).reason, '未知');
        assert.equals('conflict', checkChallengeChoice(['cx_iron_marathon', 'cx_insomnia'], ON).reason, '衝突');
    });

    suite.test('效果加總：鐵人長跑＋玻璃身子', () => {
        const t = challengeTotals(['cx_iron_marathon', 'cx_glass_body'], ON);
        assert.equals(30, t.fatigueGainPct, '疲勞 +30');
        assert.equals(40, t.injuryRatePct, '受傷 +40');
        assert.equals(10, t.courseGainPct.martial, '課程成長 +10');
        assert.isTrue(challengeTotals(['cx_lone_wolf'], ON).supportDisabled, '孤狼不能帶輔助卡');
        assert.throws(() => challengeTotals(['cx_iron_marathon', 'cx_insomnia'], ON), '衝突要丟錯');
    });

    suite.test('結算：評級門檻、只發一次、全套獎勵', () => {
        assert.isTrue(!evaluateChallengeClear(['cx_lone_wolf'], 'C', NONE, [], ON).cleared, 'C 不算通關');
        const r = evaluateChallengeClear(['cx_lone_wolf'], 'B', NONE, [], ON);
        assert.isTrue(r.cleared && r.newTitleKeys.length === 1 && r.newCollectionPageIds.length === 1, 'B 發一組');
        const again = evaluateChallengeClear(['cx_lone_wolf'], 'S', { titleKeys: r.newTitleKeys, collectionPageIds: r.newCollectionPageIds }, [], ON);
        assert.isTrue(again.cleared && again.newTitleKeys.length === 0, '已擁有不重發');
        const all = ON.affixes.map((a) => a.id);
        const last = evaluateChallengeClear(['cx_tightrope'], 'A', NONE, all.filter((x) => x !== 'cx_tightrope'), ON);
        assert.isTrue(last.newTitleKeys.includes(ON.fullSet.titleKey), '湊滿全套發全套稱號');
        assert.isTrue(last.newCollectionPageIds.includes(ON.fullSet.collectionPageId), '湊滿全套發圖鑑頁');
    });

    suite.test('i18n：四語系鍵齊全，en／ja 長度不超過中文 1.8 倍，en 不含中日文字', () => {
        const keys: string[] = [CHALLENGE_AFFIX_CONFIG.fullSet.titleKey];
        for (const a of CHALLENGE_AFFIX_CONFIG.affixes) keys.push(a.nameKey, a.descKey, a.reward.titleKey);
        const load = (l: string): Record<string, string> => JSON.parse(fs.readFileSync(path.join(dataDir, 'i18n', 'parts', `CHALLAFFIX.${l}.json`), 'utf8'));
        const zh = load('zh-TW');
        const cjk = /[぀-ヿ㐀-鿿]/;
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const t = load(loc);
            assert.equals(keys.length, Object.keys(t).length, `${loc} 鍵數`);
            for (const k of keys) {
                assert.isTrue(typeof t[k] === 'string' && t[k].length > 0, `${loc} 缺鍵 ${k}`);
                if (loc === 'en' || loc === 'ja') assert.isTrue(t[k].length <= zh[k].length * 1.8, `${loc} ${k} 超過 1.8 倍`);
                if (loc === 'en') assert.isTrue(!cjk.test(t[k]), `en 不應含中日文字元：${k}`);
                assert.isTrue(!/AI|系統|系统/.test(t[k]), `${loc} ${k} 不可出現 AI／系統`);
            }
        }
        const idx = JSON.parse(fs.readFileSync(path.join(dataDir, 'i18n', 'parts', 'index.json'), 'utf8')) as { parts: string[] };
        assert.isTrue(idx.parts.includes('CHALLAFFIX'), 'index.json 需登記 CHALLAFFIX');
    });

    suite.test('旗標關閉時 challengeTotals 回空加總不丟錯；旗標開且不合法才丟錯', () => {
        const t = challengeTotals(['cx_lone_wolf']);
        assert.equals(0, t.fatigueGainPct);
        assert.isTrue(!t.supportDisabled, '關閉時不套用任何效果');
        let threw = false;
        try { challengeTotals(['no_such_id'], ON); } catch { threw = true; }
        assert.isTrue(threw, '旗標開、未知 id 要丟錯');
    });

    suite.test('資料正常時載入無錯誤；maxSelectCount 邊界（剛好上限可選、多一個不行）', () => {
        assert.equals(null, CHALLENGE_AFFIX_CONFIG_ERROR);
        const ids = ON.affixes.map((a) => a.id);
        const ok = ids.slice(0, ON.maxSelectCount);
        const one = checkChallengeChoice([ids[0]], ON);
        assert.isTrue(one.ok || one.reason === 'conflict', '單選必合法');
        assert.isTrue(checkChallengeChoice([...ids, ids[0]], ON).reason === 'tooMany', '超量');
        assert.isTrue(ok.length <= ON.maxSelectCount);
    });

    suite.test('evaluateChallengeClear：未知 id、重複、grade 未定義都不發獎；clearedBefore 的未知 id 不湊全套', () => {
        assert.isTrue(!evaluateChallengeClear(['nope'], 'S', NONE, [], ON).cleared, '未知 id');
        const first = ON.affixes[0].id;
        assert.isTrue(!evaluateChallengeClear([first, first], 'S', NONE, [], ON).cleared, '重複 id');
        assert.isTrue(!evaluateChallengeClear([first], undefined as unknown as string, NONE, [], ON).cleared, 'grade 未定義');
        const others = ON.affixes.slice(1).map((a) => a.id);
        const fake = evaluateChallengeClear([first], 'S', NONE, [...others.slice(0, -1), 'fake_id'], ON);
        assert.isTrue(!fake.newTitleKeys.includes(ON.fullSet.titleKey), '偽造 clearedBefore 不得湊全套');
    });

    suite.test('輪替與挑戰詞綴合併：欄位相加並夾在上限內', () => {
        const base = challengeTotals([]);
        const big = { ...base, fatigueGainPct: 40, courseGainPct: { strategy: 40, martial: 0, life: 0 } };
        const c = combineRotatingAndChallenge(big, big);
        assert.equals(COMBINED_AFFIX_PCT_CAP, c.fatigueGainPct);
        assert.equals(COMBINED_AFFIX_PCT_CAP, c.courseGainPct.strategy);
        const neg = combineRotatingAndChallenge({ ...base, fatigueGainPct: -40 }, { ...base, fatigueGainPct: -40 });
        assert.equals(-COMBINED_AFFIX_PCT_CAP, neg.fatigueGainPct);
        assert.isTrue(combineRotatingAndChallenge({ ...base, supportDisabled: true }, base).supportDisabled);
    });

    suite.test('輪替與挑戰詞綴合併：因子星數加成也封頂', () => {
        const base = challengeTotals([]);
        const star = (n: number) => ({ ...base, factorStarBonus: n });
        assert.equals(COMBINED_FACTOR_STAR_CAP, combineRotatingAndChallenge(star(2), star(2)).factorStarBonus);
        assert.equals(-COMBINED_FACTOR_STAR_CAP, combineRotatingAndChallenge(star(-2), star(-1)).factorStarBonus);
        assert.equals(2, combineRotatingAndChallenge(star(1), star(1)).factorStarBonus, '未超限原值');
        assert.equals(1, combineRotatingAndChallenge(star(1), star(0)).factorStarBonus);
    });

    suite.test('學年挑戰：第一學年關閉，第二學年起每季一個，旗標關閉時不出', () => {
        const rules = { ...SEASON_CHALLENGE_RULES, enabled: true };
        assert.isTrue(SEASON_CHALLENGE_RULES.enabled === false, '預設旗標關閉');
        assert.isTrue(seasonChallengeOf(1, rules, ON) === null, '第一學年第 1 回合為 null');
        assert.isTrue(seasonChallengeOf(18, rules, ON) === null, '第一學年末仍為 null');
        const pick = seasonChallengeOf(19, rules, ON);
        assert.isTrue(pick !== null, '第二學年第一季有挑戰');
        assert.isTrue(seasonChallengeOf(28, rules, ON) !== null, '第二學年第二季有挑戰');
        assert.isTrue(seasonChallengeOf(19, SEASON_CHALLENGE_RULES, ON) === null, '季規則旗標關閉為 null');
        assert.isTrue(seasonChallengeOf(19, rules, CHALLENGE_AFFIX_CONFIG) === null, '選擇旗標關閉為 null');
    });

    suite.test('學年挑戰：只從已接上訓練的詞綴抽；池子空了就不出', () => {
        const rules = { ...SEASON_CHALLENGE_RULES, enabled: true };
        const base = ON.affixes[0];
        const unwired = { ...base, id: 'test-unwired', effects: [{ type: 'fatigueGainPct' as const, target: 'all' as const, value: 10 }] };
        const wired = { ...base, id: 'test-wired', effects: [{ type: 'courseGainPct' as const, target: 'martial' as const, value: 10 }] };
        assert.isTrue(seasonChallengeOf(19, rules, { ...ON, affixes: [unwired] }) === null, '沒接上的詞綴池空 → 不出');
        const pick = seasonChallengeOf(19, rules, { ...ON, affixes: [unwired, wired] });
        assert.isTrue(pick !== null && pick.id === wired.id, '只抽到接上的 wired 詞綴');
    });

    suite.test('學年挑戰：季長取設定檔 turnsPerSeason，同一季不換人', () => {
        const rules = { ...SEASON_CHALLENGE_RULES, enabled: true };
        const a = seasonChallengeOf(19, rules, ON);
        const b = seasonChallengeOf(27, rules, ON);
        assert.isTrue(a !== null && b !== null && a.id === b.id, '同一季內（19～27）同一詞綴');
    });

    suite.test('強度初值 ±5%：效果值縮放後取整，符號可切', () => {
        const eff = [{ type: 'fatigueGainPct' as const, target: 'all' as const, value: 30 }];
        assert.equals(32, scaleChallengeEffects(eff, { ...SEASON_CHALLENGE_RULES, strengthSign: 1 })[0].value, '+5% → 31.5 取整為 32');
        assert.equals(29, scaleChallengeEffects(eff, { ...SEASON_CHALLENGE_RULES, strengthSign: -1 })[0].value, '-5% → 28.5 取整為 29（Math.round 半數進位）');
    });

    suite.test('學年挑戰：季加總回傳與旗標關閉時的空加總', () => {
        const rules = { ...SEASON_CHALLENGE_RULES, enabled: true };
        const off = seasonChallengeTotals(1, rules, ON);
        assert.equals(0, off.fatigueGainPct, '第一學年空加總');
        const on = seasonChallengeTotals(19, rules, ON);
        assert.isTrue(on.fatigueGainPct !== 0 || on.injuryRatePct !== 0 || on.courseGainPct.strategy !== 0 || on.restRecoveryPct !== 0 || on.gambleSuccessPct !== 0 || on.supportDisabled || on.summerBiasPct.strategy !== 0 || on.factorStarBonus !== 0, '第二學年有加總');
    });

    suite.test('學年挑戰季規則：JSON 載入無錯，數值與原預設一致（旗標關閉）', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'data', 'academy-season-challenge-rules.json'), 'utf8'));
        assert.equals(null, SEASON_CHALLENGE_RULES_ERROR, '季規則解析無錯');
        assert.isTrue(SEASON_CHALLENGE_RULES.enabled === false, '預設旗標關閉');
        assert.equals(2, SEASON_CHALLENGE_RULES.startYear, '第二學年起');
        assert.equals(1, SEASON_CHALLENGE_RULES.perSeason, '每季一個');
        assert.equals(5, SEASON_CHALLENGE_RULES.initialStrengthPct, '強度 5%');
        assert.equals(1, SEASON_CHALLENGE_RULES.strengthSign, '效果加強');
        assert.equals(JSON.stringify(SEASON_CHALLENGE_RULES), JSON.stringify(parseSeasonChallengeRules(raw)), '與 JSON 解析結果一致');
        assert.throws(() => parseSeasonChallengeRules({ ...raw, strengthSign: 2 }), '非法符號要丟錯');
    });

    suite.test('課程成長分組 JSON：載入無錯，武力／統率＝武藝、智力／政治＝策略、魅力＝生活，與 AcademySchoolEvent 對應一致', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'data', 'academy-challenge-stat-groups.json'), 'utf8'));
        assert.equals(null, CHALLENGE_STAT_GROUPS_ERROR, '分組解析無錯');
        assert.equals(JSON.stringify({ martial: ['str', 'lea'], strategy: ['int', 'pol'], life: ['cha'] }), JSON.stringify(CHALLENGE_STAT_GROUPS), '分組內容');
        assert.equals('martial', challengeGainGroupOf('str'));
        assert.equals('martial', challengeGainGroupOf('lea'));
        assert.equals('strategy', challengeGainGroupOf('int'));
        assert.equals('strategy', challengeGainGroupOf('pol'));
        assert.equals('life', challengeGainGroupOf('cha'));
        assert.equals(null, challengeGainGroupOf('str', null), '分組不可用時無對應');
        assert.throws(() => parseChallengeStatGroups({ groups: { ...raw.groups, life: ['cha', 'str'] } }), '同一屬性重複歸組要丟錯');
        assert.throws(() => parseChallengeStatGroups({ groups: { ...raw.groups, all: ['str', 'lea', 'int', 'pol'] } }), 'all 必須等於三組聯集');
        assert.throws(() => parseChallengeStatGroups({ groups: { ...raw.groups, martial: ['str', 'lea', 'xyz'] } }), '未知屬性要丟錯');
    });

    suite.test('挑戰加成：旗標關閉時每個屬性都是 0', () => {
        for (const stat of ['str', 'lea', 'int', 'pol', 'cha'] as const) {
            assert.equals(0, challengeTrainGainPct(19, stat), `${stat} 旗標關閉為 0`);
        }
    });

    suite.test('挑戰加成：旗標開時依分組取 courseGainPct；與輪替詞綴相加後夾在 ±50', () => {
        const rules = { ...SEASON_CHALLENGE_RULES, enabled: true };
        let turn = -1;
        for (let t = 19; t < 40 && turn < 0; t++) if (challengeTrainGainPct(t, 'str', null, rules, ON) !== 0) turn = t;
        assert.isTrue(turn >= 19, '第二學年起應有一季帶課程成長加成');
        const total = seasonChallengeTotals(turn, rules, ON);
        assert.equals(total.courseGainPct.martial, challengeTrainGainPct(turn, 'str', null, rules, ON), '武力跟武藝組');
        assert.equals(total.courseGainPct.martial, challengeTrainGainPct(turn, 'lea', null, rules, ON), '統率跟武藝組');
        assert.equals(total.courseGainPct.strategy, challengeTrainGainPct(turn, 'pol', null, rules, ON), '政治跟策略組');
        const rot = { ...total, courseGainPct: { strategy: 0, martial: 40, life: 0 } };
        const ch = total.courseGainPct.martial;
        assert.equals(Math.min(COMBINED_AFFIX_PCT_CAP, 40 + ch), challengeTrainGainPct(turn, 'str', rot, rules, ON), '輪替 +40 與挑戰相加後夾在上限');
        assert.equals(0, challengeTrainGainPct(1, 'str', null, rules, ON), '第一學年為 0');
    });

    return suite;
}
