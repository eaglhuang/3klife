/**
 * AcademySummerGradEvents.test.ts — 學府夏訓（夏季）與結業事件資料完整性（PROG-2-12607 資料層）
 *
 * 1. 夏訓 5 則、結業 5 則；id 不重複；夏訓事件標 season: 1（夏季）
 * 2. 每則剛好兩個選項 A／B，效果欄位合法：statDelta 只用五維 key，值為 1～5 整數；moodDelta 為 -6～8 整數
 * 3. 文案 key 格式正確，且每個 key 都在 i18n-requests/PROG-2-12607.json 有 zhTW 非空的請求（文字交翻譯管理員）
 * 4. 請求中的 key 不得已存在於 zh-TW 語系檔（避免覆蓋既有文字）
 */
import { assert, TestSuite } from './TestRunner';
import summerGrad from '../assets/resources/data/academy-summer-grad-events.json';
import zhTWLocale from '../assets/resources/i18n/zh-TW.json';
import requestFile from '../i18n-requests/PROG-2-12607.json';

type RawOption = {
    id: string;
    labelKey: string;
    statDelta: Record<string, number>;
    moodDelta: number;
};

type RawEvent = {
    id: string;
    season?: number;
    titleKey: string;
    lineKey: string;
    options: RawOption[];
};

type RequestRow = { key: string; zhTW: string; screen: string; maxWidth: number; note: string };

const SUMMER = summerGrad.summer as unknown as readonly RawEvent[];
const GRADUATION = summerGrad.graduation as unknown as readonly RawEvent[];
const ALL: readonly RawEvent[] = [...SUMMER, ...GRADUATION];
const STAT_KEYS = ['str', 'lea', 'int', 'pol', 'cha'];
const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;
const REQUESTS = new Map<string, RequestRow>(
    (requestFile.requests as unknown as RequestRow[]).map((r) => [r.key, r]),
);
const LOCALE = zhTWLocale as unknown as Record<string, string>;

function eventKeys(e: RawEvent): string[] {
    return [e.titleKey, e.lineKey, ...e.options.map((o) => o.labelKey)];
}

export function createAcademySummerGradEventsSuite(): TestSuite {
    const suite = new TestSuite('AcademySummerGradEvents (學府夏訓／結業事件資料完整性)');

    suite.test('1. 夏訓 5 則（夏季 season=1）、結業 5 則，id 不重複', () => {
        assert.equals(5, SUMMER.length, '夏訓事件應為 5 則');
        assert.equals(5, GRADUATION.length, '結業事件應為 5 則');
        for (const e of SUMMER) assert.equals(1, e.season, `${e.id} 應標夏季 season=1`);
        const ids = ALL.map((e) => e.id);
        assert.equals(ids.length, new Set(ids).size, '事件 id 不可重複');
    });

    suite.test('2. 每則剛好兩個選項 A／B，效果欄位合法', () => {
        for (const e of ALL) {
            assert.equals(2, e.options.length, `${e.id} 應有兩個選項`);
            assert.equals('A', e.options[0].id, `${e.id} 第一選項 id 應為 A`);
            assert.equals('B', e.options[1].id, `${e.id} 第二選項 id 應為 B`);
            for (const o of e.options) {
                assert.isTrue(Number.isInteger(o.moodDelta), `${e.id}.${o.id} moodDelta 非整數`);
                assert.inRange(o.moodDelta, -6, 8, `${e.id}.${o.id} moodDelta 超出 -6～8`);
                for (const [stat, v] of Object.entries(o.statDelta)) {
                    assert.isTrue(STAT_KEYS.includes(stat), `${e.id}.${o.id} statDelta 含未知維度 ${stat}`);
                    assert.isTrue(Number.isInteger(v) && v >= 1 && v <= 5, `${e.id}.${o.id} statDelta.${stat} 須為 1～5 整數`);
                }
            }
        }
    });

    suite.test('3. 文案 key 格式正確，且在 PROG-2-12607 請求檔有 zhTW 非空的請求', () => {
        const missing: string[] = [];
        for (const e of ALL) {
            for (const key of eventKeys(e)) {
                assert.isTrue(KEY_PATTERN.test(key), `${key} 格式不合法`);
                const row = REQUESTS.get(key);
                if (!row || row.zhTW.trim().length === 0) missing.push(key);
            }
        }
        assert.equals(0, missing.length, `請求檔缺少或空白的文案 key：${missing.join(', ')}`);
    });

    suite.test('4. 請求的 key 不得已存在於 zh-TW 語系檔', () => {
        const clashes = [...REQUESTS.keys()].filter((k) => Object.prototype.hasOwnProperty.call(LOCALE, k));
        assert.equals(0, clashes.length, `以下 key 已存在於 zh-TW：${clashes.join(', ')}`);
    });

    return suite;
}
