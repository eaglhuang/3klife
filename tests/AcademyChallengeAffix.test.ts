/**
 * AcademyChallengeAffix.test.ts — 挑戰詞綴（與輪替詞綴分檔，旗標預設關閉，純函式）測試。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    CHALLENGE_AFFIX_CONFIG,
    challengeTotals,
    checkChallengeChoice,
    evaluateChallengeClear,
    isChallengeAffixEnabled,
    listChallengeChoices,
    parseChallengeAffixConfig,
    previewChallengeRewards,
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

    return suite;
}
