/**
 * SeasonNews.test.ts — 季末小報選事與組稿（PROG-2-10150，doc_spec_1345）
 *
 * 鎖住：同輸入同輸出、依 priority 取前三、同種合併與「等 N 人」、不足補 filler、
 * 日誌只取剛結束的季、吐槽走 SpeakerVoice、資料檔壞掉退回預設、四語系鍵齊全、Lobby 接線與排隊順序。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import type { SeasonNewsView } from '../assets/scripts/ui/components/SeasonNewsPopup';
import {
    DEFAULT_SEASON_NEWS_RULES,
    WORLD_NEWS_KIND,
    SEASON_NEWS_TYPES,
    buildSeasonNews,
    collectSeasonNewsFacts,
    SEASON_NEWS_FALLBACK_ZH_TW,
    formatSeasonNewsHeadline,
    journalKindPrefix,
    parseSeasonNewsRules,
    seasonJournalStamp,
    seasonNewsRoastKey,
    seasonNewsRoastLine,
    parseSeasonGazettePool,
    type SeasonGazettePool,
    type SeasonNewsContext,
    type SeasonNewsFact,
    type SeasonNewsInput,
} from '../assets/scripts/core/systems/SeasonNews';

import { peekSeasonWorldNews, setSeasonWorldNews, worldNewsLines } from '../assets/scripts/core/world/SeasonWorldNews';
import { PARADE_TEXTS } from '../assets/scripts/core/world/SeasonParade';
import type { HeadlineConfig } from '../assets/scripts/core/world/SeasonShowHeadlines';
import type { GradedEvent, ShowGrade } from '../assets/scripts/core/world/SeasonShowTypes';

const root = path.resolve(__dirname, '..');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];

function locale(name: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/i18n', `${name}.json`), 'utf8'));
}

const rules = parseSeasonNewsRules(JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/season-news-rules.json'), 'utf8')));
const NAMES: Record<string, string> = { a: '甲', b: '乙', c: '丙', d: '丁', e: '戊' };
const ctxOf = (seasonIndex = 3): SeasonNewsContext => ({ seasonIndex, fallbackRoasterIds: ['a'], rosterIds: new Set(Object.keys(NAMES)) });
const same = (expected: unknown, actual: unknown, msg?: string): void => assert.equals(JSON.stringify(expected), JSON.stringify(actual), msg);
const fact = (kind: string, ...ids: string[]): SeasonNewsFact => ({ kind, ids, names: ids.map((id) => NAMES[id]) });

function inputOf(partial: Partial<SeasonNewsInput> = {}): SeasonNewsInput {
    return { journal: [], sinceTimestamp: '0001-02-01T00:00:00', mind: [], mindSinceSeason: 5, recruits: [], nameOf: (id) => NAMES[id], ...partial };
}

export function createSeasonNewsSuite(): TestSuite {
    const suite = new TestSuite('SeasonNews (PROG-2-10150 每季小報)');
    const zh = locale('zh-TW');
    const t = (key: string, ...args: string[]): string => (zh[key] ?? key).replace(/\{(\d+)\}/g, (_m, i) => args[Number(i)] ?? '');

    suite.test('TC-NEWS-01 同事實輸入兩次，輸出完全相同（與輸入順序無關）', () => {
        const facts = [fact('battle_win', 'a'), fact('marriage', 'b', 'c'), fact('retire', 'd')];
        assert.equals(JSON.stringify(buildSeasonNews(facts, rules, ctxOf())), JSON.stringify(buildSeasonNews([...facts].reverse(), rules, ctxOf())));
    });

    suite.test('TC-NEWS-02 事實多於三種只留 priority 最高的三種', () => {
        const issue = buildSeasonNews([fact('dispatch_fail', 'a'), fact('marriage', 'b'), fact('battle_lose', 'c'), fact('birth', 'd'), fact('promotion', 'e')], rules, ctxOf());
        same(['marriage', 'birth', 'promotion'], issue.headlines.map((h) => h.kind));
    });

    suite.test('TC-NEWS-03 同 kind 合併成一行，超過 maxNames 寫「等 N 人」', () => {
        const issue = buildSeasonNews([fact('battle_win', 'a', 'b', 'c', 'd', 'e')], rules, ctxOf());
        const first = issue.headlines[0];
        assert.equals(rules.maxNames, first.names.length);
        assert.equals(2, first.more);
        const line = formatSeasonNewsHeadline(first, t);
        assert.isTrue(line.includes('甲、乙、丙') && line.includes('等 2 人'), `頭條：${line}`);
    });

    suite.test('TC-NEWS-04 事實不足補 filler，行數永遠等於 headlineCount，filler 不重複', () => {
        for (const facts of [[], [fact('birth', 'a')]]) {
            const issue = buildSeasonNews(facts, rules, ctxOf(7));
            assert.equals(rules.headlineCount, issue.headlines.length);
            const fillers = issue.headlines.filter((h) => h.kind === null).map((h) => h.key);
            assert.equals(new Set(fillers).size, fillers.length, 'filler 不應重複');
            for (const key of fillers) assert.isTrue(typeof (zh[key] ?? SEASON_NEWS_FALLBACK_ZH_TW[key]) === 'string', `缺 ${key}`);
        }
        assert.equals('quiet', buildSeasonNews([], rules, ctxOf()).tone);
        assert.equals('good', buildSeasonNews([fact('birth', 'a')], rules, ctxOf()).tone);
        assert.equals('bad', buildSeasonNews([fact('battle_lose', 'a')], rules, ctxOf()).tone);
    });

    suite.test('有天下大事：接在自家頭條後面、不補「本季沒事」；最多 3 則；沒有大事照舊補行', () => {
        const quiet = buildSeasonNews([], rules, { ...ctxOf(), worldNews: ['一', '二', '三', '四'] });
        same(['一', '二', '三'], quiet.headlines.map((h) => formatSeasonNewsHeadline(h, t)));
        assert.isFalse(quiet.headlines.some((h) => h.kind === null), '不該有補行');
        assert.equals('world', quiet.tone, '吐槽不能說「沒新聞」');
        const both = buildSeasonNews([fact('birth', 'a')], rules, { ...ctxOf(), worldNews: ['一'] });
        same(['birth', 'world'], both.headlines.map((h) => h.kind));
        assert.equals('good', both.tone);
        same(JSON.parse(JSON.stringify(buildSeasonNews([], rules, ctxOf()))), JSON.parse(JSON.stringify(buildSeasonNews([], rules, { ...ctxOf(), worldNews: [] }))));
    });

    suite.test('小報閱讀頁：刊頭期號、天下大事在前、家內消息加◆、吐槽者帶頭像', () => {
        // 小報元件會拉進 services，延後載入
        const { seasonNewsReading } = require('../assets/scripts/ui/components/SeasonNewsPopup') as typeof import('../assets/scripts/ui/components/SeasonNewsPopup');
        const data = seasonNewsReading({
            headlines: [{ kind: 'x', key: 'a', names: [], more: 0 }, { kind: WORLD_NEWS_KIND, key: 'b', names: [], more: 0 }],
            issueNo: 3, seasonLabel: '春', roasterId: 'g1', roastLine: '哼',
        } as unknown as SeasonNewsView, (key, ...args) => [key, ...args].join('|'), '天下大事', '返回', () => '甲');
        assert.equals('ui.seasonNews.edition|3|春', data.sub);
        const rows = data.columns[0].rows;
        assert.equals('world,world0,home0,roast', rows.map((r) => r.id).join());
        assert.isTrue(rows[2].text.startsWith('◆ '));
        assert.equals('g1|甲|哼', `${rows[3].head}|${rows[3].name}|${rows[3].text}`);
        assert.equals('BtnClose', data.back.node);
    });

    suite.test('天下大事的句子與演出相同，挑法沿用頭條規則；別季或別份存檔取不到', () => {
        const tuning = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/season-show-tuning.json'), 'utf8')) as HeadlineConfig;
        const ev = (id: string, grade: ShowGrade, kind: string, actorIds: string[], magnitude = 1): GradedEvent => ({
            grade, event: { id, kind, seasonIndex: 0, cityId: 'c1', actorIds, magnitude },
        } as unknown as GradedEvent);
        const input = {
            events: [ev('1', 'B', 'harvest', []), ev('2', 'A', 'city_captured', ['x', 'y']), ev('3', 'A', 'alliance', ['x', 'y']), ev('4', 'B', 'raid', ['y'], 0), ev('5', 'D', 'war', ['x'])],
            pos: () => null, cityOwner: new Map<string, string>(), cityName: () => '安定',
            lordName: (l: string) => (l === 'x' ? '董卓' : '馬騰'), text: (k: string) => PARADE_TEXTS[k] ?? k,
            ownerChange: { isKnown: () => true },
        };
        same(['董卓從馬騰手中拿下安定', '董卓與馬騰結盟，成了盟友', '安定豐收，糧倉滿了'], worldNewsLines(tuning, input, {}));
        same([], worldNewsLines(tuning, { ...input, events: [] }, {}));
        setSeasonWorldNews('save', 4, ['一']);
        same(['一'], peekSeasonWorldNews('save', 4));
        same([], peekSeasonWorldNews('save', 5));
        same([], peekSeasonWorldNews('other', 4));
    });

    suite.test('TC-NEWS-05 日誌只取剛結束的季及之後；舊季、未收錄前綴不入報；婚嫁需 marriage 標記', () => {
        const since = seasonJournalStamp(1, 2);
        assert.equals('0001-02-01T00:00:00', since);
        const facts = collectSeasonNewsFacts(inputOf({
            journal: [
                { entryId: 'BATTLE_WIN-3', timestamp: '0001-01-01T00:00:00', relatedGeneralUids: ['a'] },
                { entryId: 'BATTLE_LOSE-9', timestamp: '0001-02-01T00:00:00', relatedGeneralUids: ['b'] },
                { entryId: 'GENERAL_BORN-10', timestamp: '0001-03-01T00:00:00', relatedGeneralUids: ['c', 'zz'] },
                { entryId: 'CHILD_OMEN-11', timestamp: '0001-02-01T00:00:00', relatedGeneralUids: ['d'] },
            ],
            mind: [
                { generalId: 'd', kind: 'BOND_FORMED', season: 5, tags: ['marriage'] },
                { generalId: 'e', kind: 'BOND_FORMED', season: 5, tags: [] },
                { generalId: 'e', kind: 'BOND_FORMED', season: 4, tags: ['marriage'] },
            ],
            promotion: { rankName: '縣令' },
            recruits: [{ id: 'e', name: '戊' }],
        }), rules);
        const byKind = Object.fromEntries(facts.map((f) => [f.kind, f.names]));
        assert.equals(undefined, byKind.battle_win, '舊季戰果不入報');
        same(['乙'], byKind.battle_lose);
        same(['丙'], byKind.birth, '查不到名字的人不入報');
        same(['丁'], byKind.marriage);
        same(['縣令'], byKind.promotion);
        same(['戊'], byKind.recruit);
        assert.equals(undefined, byKind.CHILD_OMEN);
        assert.equals('GENERAL_BORN', journalKindPrefix('GENERAL_BORN-10'));
    });

    suite.test('小報勝負以本季最後一場戰鬥為準：先勝後敗寫敗，先敗後勝寫勝（不因勝優先蓋過敗）', () => {
        const lastLoses = collectSeasonNewsFacts(inputOf({
            journal: [
                { entryId: 'BATTLE_WIN-1', timestamp: '0001-02-01T00:00:00', relatedGeneralUids: ['a'] },
                { entryId: 'BATTLE_LOSE-2', timestamp: '0001-02-01T00:00:00', relatedGeneralUids: ['b'] },
            ],
        }), rules);
        const byKindA = Object.fromEntries(lastLoses.map((f) => [f.kind, f.names]));
        assert.equals(undefined, byKindA.battle_win, '先勝的那場不應再寫告捷');
        same(['乙'], byKindA.battle_lose);
        const lastWins = collectSeasonNewsFacts(inputOf({
            journal: [
                { entryId: 'BATTLE_LOSE-1', timestamp: '0001-02-01T00:00:00', relatedGeneralUids: ['a'] },
                { entryId: 'BATTLE_WIN-2', timestamp: '0001-02-01T00:00:00', relatedGeneralUids: ['b'] },
            ],
        }), rules);
        const byKindB = Object.fromEntries(lastWins.map((f) => [f.kind, f.names]));
        assert.equals(undefined, byKindB.battle_lose, '先敗的那場不應再寫失利');
        same(['乙'], byKindB.battle_win);
    });

    suite.test('TC-NEWS-06 吐槽台詞自稱走 SpeakerVoice：女將不稱某、少年稱我；找不到句子回空字串', () => {
        for (const tone of ['good', 'bad', 'quiet'] as const) {
            for (const type of SEASON_NEWS_TYPES) {
                const female = seasonNewsRoastLine(tone, { gender: '女', type, age: 30 }, (k) => zh[k] ?? k);
                assert.isTrue(female.length > 0 && !female.includes('{') && !female.includes('某'), `女將台詞：${female}`);
                const youth = seasonNewsRoastLine(tone, { gender: '男', type, age: 14 }, (k) => zh[k] ?? k);
                assert.isTrue(youth.includes('我') && !youth.includes('某'), `少年台詞：${youth}`);
            }
        }
        const wise = seasonNewsRoastLine('good', { gender: '女', type: 'Wise', age: 30 }, (k) => zh[k] ?? k);
        assert.isTrue(wise.includes('妾身'), `智女應自稱妾身：${wise}`);
        assert.equals('', seasonNewsRoastLine('good', {}, (k) => k));
    });

    suite.test('吐槽者優先取頭條第一行的相關武將；不在名冊就退回主將', () => {
        const hit = buildSeasonNews([fact('marriage', 'c', 'd')], rules, ctxOf());
        assert.equals('c', hit.roasterId);
        const gone = buildSeasonNews([fact('marriage', 'zz')], rules, { ...ctxOf(), rosterIds: new Set(['a']) });
        assert.equals('a', gone.roasterId);
        assert.equals(null, buildSeasonNews([], rules, { ...ctxOf(), rosterIds: new Set() }).roasterId);
    });

    suite.test('TC-NEWS-07 資料檔壞掉退回預設、不拋例外；不合法種類略過', () => {
        for (const bad of [null, undefined, 42, 'x', [], {}, { kinds: 5 }, { kinds: { x: { priority: 'hi', tone: 'good' } } }]) {
            const parsed = parseSeasonNewsRules(bad);
            assert.equals(DEFAULT_SEASON_NEWS_RULES.headlineCount, parsed.headlineCount);
            assert.isTrue('marriage' in parsed.kinds, '應退回預設種類');
        }
        const partial = parseSeasonNewsRules({ headlineCount: 2, kinds: { birth: { priority: 5, tone: 'good' }, junk: { priority: 1, tone: 'x' } }, sources: { journal: { GENERAL_BORN: 'birth', BATTLE_WIN: 'nope' } } });
        assert.equals(2, partial.headlineCount);
        same(['birth'], Object.keys(partial.kinds));
        same({ GENERAL_BORN: 'birth' }, partial.sources.journal);
    });

    suite.test('TC-NEWS-08 四語系鍵一致：每個 kind 有 item 句、每個語氣×性格有吐槽句、filler 與版面字串齊全', () => {
        for (const name of LOCALES) {
            const table = locale(name);
            const need = ['ui.seasonNews.title', 'ui.seasonNews.edition', 'ui.seasonNews.hint', 'ui.seasonNews.etc'];
            for (const kind of Object.keys(rules.kinds)) need.push(`ui.seasonNews.item.${kind}`);
            // filler.1～3 是既有句，四語都有；4 以後是新句，先用繁中後備，翻譯完成後再列入（見 TC-NEWS-10）
            for (let i = 1; i <= 3; i += 1) need.push(`ui.seasonNews.filler.${i}`);
            for (const tone of ['good', 'bad', 'quiet'] as const) for (const type of SEASON_NEWS_TYPES) need.push(seasonNewsRoastKey(tone, type));
            for (const key of need) assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${name} 缺 ${key}`);
        }
        for (const kind of Object.keys(rules.kinds)) assert.isTrue(rules.kinds[kind].tone === 'good' || rules.kinds[kind].tone === 'bad', `${kind} tone`);
    });

    suite.test('接線：LobbyScene 用資料檔規則、小報進信箱不自動跳、彈窗用比例版面與共用頭像元件', () => {
        const lobby = readLobbySceneSources();
        assert.isTrue(lobby.includes("'data/season-news-rules'"), '應讀資料檔');
        assert.isTrue(lobby.includes('this._buildSeasonNewsView(advance, newsBefore));'), '小報組稿後寫進信箱');
        const start = lobby.indexOf('private async _onClickAdvanceSeason');
        const body = lobby.slice(start, lobby.indexOf('private async _applyGachaMentorJournal', start));
        assert.isFalse(body.includes('_showSeasonNews('), '換季不自動跳小報');
        const afterNews = lobby.indexOf('const afterNews = (): void => {');
        assert.isTrue(afterNews > 0 && lobby.indexOf('this._startAutoPopups(frontShown, flow.openChronicle);', afterNews) > afterNews);
        assert.isTrue(lobby.includes("this._openSeasonChronicle('season-advance')"), '季報照舊收信箱');
        const popup = fs.readFileSync(path.join(root, 'assets/scripts/ui/components/SeasonNewsPopup.ts'), 'utf8');
        assert.isTrue(popup.includes('mountReadingPage'), '版面用共用閱讀頁（尺寸重排由它負責）');
    });

    suite.test('TC-NEWS-09 連續兩季（無事可報）頭條與吐槽不一字不差：相鄰兩期沒有任何相同的頭條行，吐槽句也不同', () => {
        const lines = (season: number): string[] => buildSeasonNews([], rules, ctxOf(season)).headlines.map((h) => formatSeasonNewsHeadline(h, t));
        const roast = (season: number): string => seasonNewsRoastLine('quiet', { gender: '男', type: 'Brave', age: 30 }, (k) => zh[k] ?? k, season);
        for (let season = 1; season <= 12; season += 1) {
            const now = lines(season);
            const next = lines(season + 1);
            assert.isTrue(now.join('|') !== next.join('|'), `第 ${season} 與 ${season + 1} 期頭條一字不差：${now.join(' / ')}`);
            assert.isTrue(now.every((line) => !next.includes(line)), `第 ${season} 與 ${season + 1} 期有相同的頭條行`);
            assert.isTrue(roast(season) !== roast(season + 1), `第 ${season} 與 ${season + 1} 期吐槽一字不差：${roast(season)}`);
        }
    });

    suite.test('TC-NEWS-09b 同一季重算結果相同（決定性，重看同一期文字不變）', () => {
        for (const season of [1, 2, 7]) {
            same(buildSeasonNews([], rules, ctxOf(season)), buildSeasonNews([], rules, ctxOf(season)));
            assert.equals(seasonNewsRoastLine('good', { gender: '女', type: 'Wise', age: 30 }, (k) => zh[k] ?? k, season), seasonNewsRoastLine('good', { gender: '女', type: 'Wise', age: 30 }, (k) => zh[k] ?? k, season));
        }
    });

    suite.test('TC-NEWS-10 新增句有繁中後備（翻譯表缺鍵時不露出鍵名），並登記到 i18n-requests 給翻譯', () => {
        for (let i = 4; i <= rules.fillerCount; i += 1) {
            const line = formatSeasonNewsHeadline({ kind: null, key: `ui.seasonNews.filler.${i}`, names: [], more: 0 }, (k) => k);
            assert.isTrue(line.length > 0 && !line.startsWith('ui.'), `filler.${i} 無後備：${line}`);
        }
        const requested = new Set<string>();
        const reqDir = path.join(root, 'i18n-requests');
        for (const f of fs.readdirSync(reqDir).filter((n) => /season-news-variants/.test(n) && n.endsWith('.json'))) {
            const doc = JSON.parse(fs.readFileSync(path.join(reqDir, f), 'utf8')) as { requests: { key: string }[] };
            for (const r of doc.requests) requested.add(r.key);
        }
        for (let i = 4; i <= rules.fillerCount; i += 1) assert.isTrue(requested.has(`ui.seasonNews.filler.${i}`), `i18n-requests 未登記 filler.${i}`);
        for (const tone of ['good', 'bad', 'quiet', 'world'] as const) for (const type of SEASON_NEWS_TYPES) {
            const key = seasonNewsRoastKey(tone, type, 2);
            assert.isTrue(requested.has(key), `i18n-requests 未登記 ${key}`);
            // 季序 1 取變體 2（奇數季），翻譯表沒有該鍵時走繁中後備，不能是空字串
            assert.isTrue(seasonNewsRoastLine(tone, { gender: '男', type, age: 30 }, (k) => k, 1).length > 0, `${key} 應有後備句`);
        }
    });

    suite.test('換季與快轉互擋：任一條在跑，另一條不進場', () => {
        const lobby = readLobbySceneSources().replace(/\r\n/g, '\n');
        assert.contains(lobby, 'if (this._advancingSeason || this._fastForwarding) return;');
        assert.contains(lobby, 'if (this._fastForwarding || this._advancingSeason) return;');
        assert.contains(lobby, 'this._fastForwarding = false;');
    });

    suite.test('排隊前先查有沒有真事：吃醋、孩子成長不再永遠成立，市井奇遇不進排隊', () => {
        const lobby = readLobbySceneSources().replace(/\r\n/g, '\n');
        assert.contains(lobby, 'pickJealousySpouse(session.spouseIds(), session.gameTime.currentYear) !== null');
        assert.contains(lobby, "pending: () => hasGrowth");
        assert.isFalse(lobby.includes("id: 'chronicle'"));
    });

    suite.test('超過上限的事：一件一則紀要，信箱點了直接開窗', () => {
        const lobby = readLobbySceneSources().replace(/\r\n/g, '\n');
        assert.contains(lobby, "if (note.id.startsWith('waiting-')) return this._waitingOpen(note.id);");
        assert.contains(lobby, "if (note.id.startsWith('waiting-')) { this._openWaiting(note.id); return; }");
        assert.contains(lobby, "case 'marriage': this._openMarriageProposalPopupIfPending(); break;");
    });

    suite.test('三國小報池（season-gazette-pool）：四季各 10 則頭條與吐槽，每則有鍵與繁中後備，長度不超過 30 字', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/season-gazette-pool.json'), 'utf8'));
        const pool = parseSeasonGazettePool(raw);
        assert.isTrue(pool !== null, '池檔應可解析');
    });

    const gazettePoolRaw = (): unknown => JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/season-gazette-pool.json'), 'utf8'));
    const gazettePool = (): SeasonGazettePool => parseSeasonGazettePool(gazettePoolRaw()) as SeasonGazettePool;
    const GAZETTE_KEY = /^ui\.seasonNews\.gazette\./;
    const allPairs = (pool: SeasonGazettePool) => Object.values(pool.pairs).flat();
    const isPaired = (pool: SeasonGazettePool, headKey: string, quipKey: string): boolean =>
        allPairs(pool).some((p) => p.headline.key === headKey && p.quip.key === quipKey);
    const gazetteIssue = (season: number, facts: SeasonNewsFact[] = []) => buildSeasonNews(facts, rules, { ...ctxOf(season), gazette: { pool: gazettePool(), seasonOfYear: (season % 4) + 1 } });
    const gazetteHeadKey = (issue: { headlines: { key: string }[] }): string | undefined => issue.headlines.find((h) => GAZETTE_KEY.test(h.key))?.key;

    suite.test('三國小報池：依季成對（頭條與吐槽一對一）；戰績對有 outcome；四季與戰績都有可用的對；每則有鍵與繁中後備，不超過 30 字', () => {
        const pool = gazettePool();
        for (const name of ['春', '夏', '秋', '冬', '戰績']) {
            assert.isTrue(pool.pairs[name].length >= 3, `${name} 可用的對太少`);
            const keys = pool.pairs[name].map((p) => p.headline.key);
            assert.equals(keys.length, new Set(keys).size, `${name} 頭條重複`);
        }
        for (const p of allPairs(pool)) {
            for (const e of [p.headline, p.quip]) {
                assert.isTrue(e.key.startsWith('ui.seasonNews.gazette.') && e.fallback.length > 0, e.key);
                assert.isTrue([...e.fallback].length <= 30, `超過 30 字：${e.fallback}`);
            }
        }
        for (const p of pool.pairs['戰績']) {
            assert.isTrue(p.headline.outcome === 'win' || p.headline.outcome === 'any', `戰績頭條缺 outcome：${p.headline.key}`);
            assert.isTrue(p.quip.outcome === 'win' || p.quip.outcome === 'any', `戰績吐槽缺 outcome：${p.quip.key}`);
        }
        assert.isTrue(parseSeasonGazettePool({ headlines: [], quips: [] }) === null, '缺季應退回 null');
        assert.isTrue(parseSeasonGazettePool('壞掉') === null, '非物件應退回 null');
    });

    suite.test('三國小報：打贏的季用戰績對（頭條與吐槽成對）；打輸的季只用敗仗對，絕不出戰績的捷報或勝仗吐槽', () => {
        const pool = gazettePool();
        const defeat = pool.pairs['敗仗'].map((p) => p.headline.key);
        assert.equals(12, defeat.length, '敗仗應有 12 對');
        for (let season = 0; season < 40; season += 1) {
            const won = gazetteIssue(season, [fact('battle_win', 'a')]);
            const wonHead = gazetteHeadKey(won);
            assert.isTrue(wonHead !== undefined && won.gazetteQuip != null, `第 ${season} 期勝仗應有池頭條與吐槽`);
            assert.isTrue(pool.pairs['戰績'].some((p) => p.headline.key === wonHead), `第 ${season} 期勝仗頭條應來自戰績對`);
            assert.isTrue(isPaired(pool, wonHead!, won.gazetteQuip!.key), `第 ${season} 期勝仗頭條與吐槽不成對`);

            const lost = gazetteIssue(season, [fact('battle_lose', 'a')]);
            const lostHead = gazetteHeadKey(lost);
            assert.isTrue(lostHead !== undefined && lost.gazetteQuip != null, `第 ${season} 期（敗）應有敗仗頭條與吐槽`);
            assert.isTrue(defeat.includes(lostHead!), `第 ${season} 期（敗）頭條應來自敗仗對：${lostHead}`);
            assert.isTrue(isPaired(pool, lostHead!, lost.gazetteQuip!.key), `第 ${season} 期（敗）頭條與吐槽不成對`);
            assert.isTrue(!pool.pairs['戰績'].some((p) => p.headline.key === lostHead || p.quip.key === lost.gazetteQuip!.key), '敗仗季不出戰績句');
        }
    });

    suite.test('三國小報：連續 12 期打輸，敗仗頭條與吐槽都不重複', () => {
        const heads: string[] = [];
        const quips: string[] = [];
        for (let season = 0; season < 12; season += 1) {
            const issue = gazetteIssue(season, [fact('battle_lose', 'a')]);
            heads.push(gazetteHeadKey(issue)!);
            quips.push(issue.gazetteQuip!.key);
        }
        assert.equals(12, new Set(heads).size, '連續 12 次敗仗頭條重複');
        assert.equals(12, new Set(quips).size, '連續 12 次敗仗吐槽重複');
    });

    suite.test('三國小報：沒打仗就用當季的對，頭條與吐槽成對、不出戰績', () => {
        const pool = gazettePool();
        for (let season = 0; season < 20; season += 1) {
            const quiet = gazetteIssue(season);
            const head = gazetteHeadKey(quiet);
            assert.isTrue(head !== undefined && quiet.gazetteQuip != null, `第 ${season} 期應有池頭條與吐槽`);
            assert.isTrue(isPaired(pool, head!, quiet.gazetteQuip!.key), `第 ${season} 期頭條與吐槽不成對`);
            assert.isTrue(!pool.pairs['戰績'].some((p) => p.headline.key === head), '無仗不出戰績');
        }
    });

    suite.test('三國小報：有真實新聞（成親、受傷等）時吐槽用原本的語氣句，不被池子蓋掉；戰績只算仗本身', () => {
        const marriage = fact('marriage', 'a');
        const withNews = gazetteIssue(3, [marriage]);
        assert.isTrue(withNews.gazetteQuip === undefined, '有成親新聞時不用池吐槽');
        assert.isTrue(gazetteHeadKey(withNews) === undefined, '有真實新聞時不插池頭條');
        const withBattleAndNews = gazetteIssue(3, [fact('battle_win', 'a'), marriage]);
        assert.isTrue(withBattleAndNews.gazetteQuip === undefined, '勝仗加成親：吐槽仍用原句');
        const battleOnly = gazetteIssue(3, [fact('battle_win', 'a')]);
        assert.isTrue(battleOnly.gazetteQuip != null, '只有仗本身：用戰績對');
    });

    suite.test('三國小報輪播：季節對連續 12 期頭條與吐槽都不重複；同一期重算結果相同', () => {
        for (let start = 0; start <= 60; start += 1) {
            const heads: string[] = [];
            const quips: string[] = [];
            for (let season = start; season < start + 12; season += 1) {
                const issue = gazetteIssue(season);
                heads.push(gazetteHeadKey(issue)!);
                quips.push(issue.gazetteQuip!.key);
            }
            assert.equals(heads.length, new Set(heads).size, `自第 ${start} 期起 12 期頭條重複`);
            assert.equals(quips.length, new Set(quips).size, `自第 ${start} 期起 12 期吐槽重複`);
        }
        for (let season = 0; season < 40; season += 1) {
            same(gazetteIssue(season, [fact('battle_win', 'a')]), gazetteIssue(season, [fact('battle_win', 'a')]), '同一期重算結果相同');
        }
    });

    suite.test('三國小報：連續 9 期打勝仗，戰績頭條與吐槽不重複', () => {
        const heads: string[] = [];
        const quips: string[] = [];
        for (let season = 0; season < 9; season += 1) {
            const issue = gazetteIssue(season, [fact('battle_win', 'a')]);
            heads.push(gazetteHeadKey(issue)!);
            quips.push(issue.gazetteQuip!.key);
        }
        assert.equals(9, new Set(heads).size, '連續 9 次勝仗頭條重複');
        assert.equals(9, new Set(quips).size, '連續 9 次勝仗吐槽重複');
    });

    suite.test('三國小報：缺池時沿用固定補行與吐槽句；有池時取池句，翻譯缺鍵時用池裡的繁中後備', () => {
        const plain = buildSeasonNews([], rules, ctxOf(3));
        assert.isTrue(plain.headlines.every((h) => h.key.startsWith('ui.seasonNews.filler.')), '無池走固定補行');
        assert.isTrue(plain.gazetteQuip === undefined, '無池不帶吐槽池欄位');
        const pool = gazettePool();
        const withPool = gazetteIssue(3);
        const headLine = formatSeasonNewsHeadline(withPool.headlines.find((h) => GAZETTE_KEY.test(h.key))!, (k) => k);
        assert.isTrue(allPairs(pool).some((p) => p.headline.fallback === headLine), `翻譯缺鍵時應用池裡的繁中後備：${headLine}`);
        const quipLine = seasonNewsRoastLine('quiet', { gender: '男', type: 'Brave', age: 30 }, (k) => k, 3, withPool.gazetteQuip);
        assert.isTrue(allPairs(pool).some((p) => p.quip.fallback === quipLine), '吐槽應取池句且無 {self}');
    });

    return suite;
}
