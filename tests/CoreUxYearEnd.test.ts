import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { awardsScreen, lotScreen, reviewScreen } from '../assets/scripts/ui/coreux/YearEndLayout';
import { YEAR_END_LOTS, yearEndLot, yearEndView, type YearEndPerson } from '../assets/scripts/ui/coreux/YearEndModel';
import { YEAR_END_TEXT, yearEndText } from '../assets/scripts/ui/coreux/YearEndText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = yearEndText();
const PEOPLE: YearEndPerson[] = [
    { id: 'a', name: '公孫大娘' }, { id: 'b', name: '諸葛亮' }, { id: 'c', name: '夏侯惇' },
    { id: 'd', name: '劉小虎', graduationRating: 'A', graduatedSeason: 7 }, { id: 'e', name: '劉老大', graduationRating: 'S', graduatedSeason: 2 },
];
type Book = Record<string, Record<string, number>>;
const FULL: Book = { a: { 'kills.total': 12345, 'kills.battleCount': 120 }, b: { 'gov.totalOutput': 123999, 'gov.q1.farming': 100000, 'gov.q3.farming': 23456, 'gov.q2.commerce': 300, 'gov.q4.scouting': 30, 'gov.q4.arms': 213 }, c: { 'kills.total': 3, 'kills.battleCount': 4 } };
const view = (book: Book, people = PEOPLE, year = 1) => yearEndView({ people, year, totalSeasons: 8, heroId: 'a', metric: (id, key) => book[id]?.[key] ?? 0 }, t);
const LOT = { grade: '上上', poem: ['茶館有緣', '戰場不慌'], say: '明年去茶館，容易遇到好朋友。打仗嘛，記得先吃飽再出門！' };

export function createCoreUxYearEndSuite(): TestSuite {
    const suite = new TestSuite('CoreUxYearEnd（年終典禮三頁 PROG-2-12406）');

    suite.test('回顧：數字全部來自帳本，去年以前畢業的不算', () => {
        const v = view(FULL);
        assert.equals('124 人次|1 位|糧草 123456', v.rows.map((r) => r.num).join('|'));
        assert.equals('最常上場：公孫大娘|恭喜劉小虎|還有黃金 330等', v.rows.map((r) => r.note).join('|'));
    });

    suite.test('內政收成分種類寫單位；只有一種才寫誰最出力', () => {
        const of = (b: Record<string, number>) => view({ b: { 'gov.totalOutput': 1, ...b } }).rows[2];
        assert.equals('黃金 100|最出力：諸葛亮', [of({ 'gov.q1.commerce': 100 })].map((r) => `${r.num}|${r.note}`).join());
        assert.equals('兵力 80|還有名聲 40', [of({ 'gov.q1.arms': 80, 'gov.q2.diplomacy': 40 })].map((r) => `${r.num}|${r.note}`).join());
        assert.equals('收成糧草 123456', view(FULL).awards.find((a) => a.id === 'b')!.num);
    });

    suite.test('頒獎：最多三位、一人一獎；沒有資料就沒有獎', () => {
        assert.equals('a,d,b', view(FULL).awards.map((a) => a.id).join());
        // 甲包辦斬敵與出戰：只領一項，也不會把出戰獎改發給第二名
        assert.equals('a', view({ a: FULL.a, c: FULL.c }, PEOPLE.slice(0, 3)).awards.map((a) => a.id).join());
        const idle = view({}, PEOPLE.slice(0, 3));
        assert.equals(0, idle.awards.length);
        assert.equals('', idle.thanks);
        assert.equals(YEAR_END_TEXT['ui.yearEnd.review.sayIdle'], idle.say);
    });

    suite.test('感謝詞用典禮既有感言，帶得主名字、每年換句', () => {
        const lines = [1, 2, 3, 4, 5].map((y) => view(FULL, PEOPLE, y).thanks);
        assert.equals(5, new Set(lines).size);
        assert.isTrue(lines.some((l) => l.includes('公孫大娘')));
        assert.isFalse(lines.some((l) => /\{\d\}/.test(l)));
    });

    suite.test('籤文還沒交稿：空表抽不到籤，也不顯示抽籤按鈕', () => {
        assert.equals(0, YEAR_END_LOTS.length);
        assert.equals(null, yearEndLot(0.5, (k) => k));
        const labels = awardsScreen(390, 844, view(FULL), false, t).items.flatMap((d) => (d.k === 'button' ? [d.label] : []));
        assert.isFalse(labels.includes(YEAR_END_TEXT['ui.yearEnd.toLot']));
        const lots = [{ grade: 'g1', poem: ['p'], say: 's' }, { grade: 'g2', poem: ['p'], say: 's' }];
        assert.equals('g1|g2|g2', [0, 0.6, 1].map((r) => yearEndLot(r, (k) => k, lots)!.grade).join('|'));
    });

    suite.test('各種螢幕：不出界、不重疊、字與按鈕夠大', () => {
        const errors: string[] = [];
        const one = view({ b: FULL.b }, PEOPLE.slice(0, 3));
        const two = view({ a: FULL.a, b: FULL.b }, PEOPLE.slice(0, 3));
        for (const size of UX_TEST_SIZES) {
            const { w, h, insets } = size;
            const screens = [
                ...[1, 2, 3, 4, 5].map((y) => awardsScreen(w, h, view(FULL, PEOPLE, y), true, t, insets)),
                ...[one, two].map((v) => awardsScreen(w, h, v, false, t, insets)),
                reviewScreen(w, h, view(FULL), false, t, insets), reviewScreen(w, h, view({}), true, t, insets),
                lotScreen(w, h, LOT, t, insets), lotScreen(w, h, { ...LOT, poem: ['宜出門'] }, t, insets),
                lotScreen(w, h, { ...LOT, grade: 'Great', poem: ['Tea brings luck', 'Stay calm'] }, t, insets),
            ];
            for (const s of screens) errors.push(...checkUxScreen(size, s.frame, s.items));
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('翻譯申請檔與備援表同值；沿用的舊字與正式語系檔同值', () => {
        const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
        const asked = new Map<string, string>(read('i18n-requests/PROG-2-12406.json').requests.map((r: { key: string; zhTW: string }) => [r.key, r.zhTW]));
        const zh = read('assets/resources/i18n/zh-TW.json') as Record<string, string>;
        for (const [key, text] of Object.entries(YEAR_END_TEXT)) assert.equals(text, asked.get(key) ?? zh[key], key);
    });

    return suite;
}
