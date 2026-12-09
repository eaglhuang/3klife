/**
 * AcademyLineSelector.test.ts — 學府事件 → 台詞情境 → 取句（lineselect）：
 * 每類事件都對得到情境、缺句會退回同情境他性格、全部缺句回空字串、
 * 連續取句不重複、對照表涵蓋 48 個情境、真實台詞庫每組「情境 × 性格」都取得到句。
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyLineBank, type AcademyLinePick, type AcademyLineLoader, type DialogueLibraryPayload,
} from '../assets/scripts/core/dialogue/AcademyLineBank';
import {
    ACADEMY_LINE_EVENT_MAP, academyEventContextKey, selectAcademyLine,
    type AcademyLineEvent, type AcademyLineEventMap,
} from '../assets/scripts/core/dialogue/AcademyLineSelector';
import contextCatalog from '../assets/resources/data/academy-lines/academy-line-contexts.json';
import libraryJson from '../assets/resources/data/academy-lines/academy-lines.library.json';

const LIBRARY = libraryJson as unknown as DialogueLibraryPayload;
const CATALOG_KEYS = new Set<string>(contextCatalog.contexts.map((c) => c.contextKey));
const PERSONALITIES = contextCatalog.personalities;

function realBank(): AcademyLineBank {
    const loader: AcademyLineLoader = {
        load: () => Promise.resolve(LIBRARY),
        release: () => undefined,
    };
    const bank = new AcademyLineBank(loader, () => 0);
    assert.isTrue(bank.load(LIBRARY), '真實台詞庫載入成功');
    return bank;
}

/** 假台詞庫：只有指定的「情境|性格」有句，pickByContext 行為同真實 adapter（回 null 表示沒有） */
function fakeBank(lines: Record<string, string>): Pick<AcademyLineBank, 'pickByContext'> {
    return {
        pickByContext(contextKey: string, personality: string): AcademyLinePick | null {
            const text = lines[`${contextKey}|${personality}`];
            return text ? { text, key: `${contextKey}|${personality}`, lineId: `${contextKey}|${personality}:0` } : null;
        },
    } as unknown as Pick<AcademyLineBank, 'pickByContext'>;
}

/** 每類事件各一個代表值（覆蓋 11 種 kind） */
const SAMPLE_EVENTS: AcademyLineEvent[] = [
    { kind: 'outing', season: 'spring' },
    { kind: 'outing', season: 'summer', place: 'river' },
    { kind: 'recuperate_done' },
    { kind: 'injured' },
    { kind: 'mood', state: 'low' },
    { kind: 'fatigue', level: 'exhausted' },
    { kind: 'season_event', name: 'lantern-festival' },
    { kind: 'mentor_bond', stage: 'resonance' },
    { kind: 'ring', ring: 'rainbow' },
    { kind: 'prayer', tier: 'worst' },
    { kind: 'midterm', met: false },
    { kind: 'graduation', grade: 'S' },
];

export function createAcademyLineSelectorSuite(): TestSuite {
    const suite = new TestSuite('AcademyLineSelector (學府事件對照與選句)');

    suite.test('每類事件都對得到情境鍵，且情境在 48 個目錄內', () => {
        for (const event of SAMPLE_EVENTS) {
            const key = academyEventContextKey(event);
            assert.isTrue(!!key, `${JSON.stringify(event)} 有對應情境`);
            assert.isTrue(CATALOG_KEYS.has(key!), `${key} 在情境目錄內`);
        }
    });

    suite.test('出遊：有地點用地點情境，沒地點用季節情境，四季各自正確', () => {
        const seasons = ['spring', 'summer', 'autumn', 'winter'] as const;
        for (const season of seasons) {
            assert.equals(`academy-outing-${season}`, academyEventContextKey({ kind: 'outing', season }), `${season} 季節情境`);
        }
        assert.equals('academy-outing-river', academyEventContextKey({ kind: 'outing', season: 'autumn', place: 'river' }), '有地點用地點');
        assert.equals('academy-outing-garden', academyEventContextKey({ kind: 'outing', season: 'winter', place: 'garden' }), '後園');
        const places = ['river', 'market', 'temple', 'hill', 'teahouse', 'garden'] as const;
        for (const place of places) {
            assert.equals(`academy-outing-${place}`, academyEventContextKey({ kind: 'outing', season: 'spring', place }), `${place} 地點情境`);
        }
    });

    suite.test('季事件：十二種季事件都映射到 academy-season-*', () => {
        const names = [
            'study-circle', 'chess-match', 'drill-field', 'lamp-night', 'market-trip', 'elder-talk',
            'rainy-bookhouse', 'horse-trial', 'lost-purse', 'debate-hall', 'lantern-festival', 'herb-shop',
        ];
        for (const name of names) {
            assert.equals(`academy-season-${name}`, academyEventContextKey({ kind: 'season_event', name }), name);
        }
        assert.equals(null, academyEventContextKey({ kind: 'season_event', name: 'no-such-event' }), '未登錄的季事件回 null');
    });

    suite.test('教官羈絆、彩圈、女神祈禱：每一格都對到正確情境', () => {
        assert.equals('academy-mentor-bond-low', academyEventContextKey({ kind: 'mentor_bond', stage: 'low' }), '初識');
        assert.equals('academy-mentor-bond-high', academyEventContextKey({ kind: 'mentor_bond', stage: 'high' }), '深厚');
        assert.equals('academy-mentor-resonance', academyEventContextKey({ kind: 'mentor_bond', stage: 'resonance' }), '共鳴');
        for (const ring of ['white', 'cyan', 'purple', 'gold', 'rainbow'] as const) {
            assert.equals(`academy-ring-${ring}`, academyEventContextKey({ kind: 'ring', ring }), `${ring} 圈`);
        }
        for (const tier of ['best', 'good', 'normal', 'bad', 'worst'] as const) {
            assert.equals(`academy-prayer-${tier}`, academyEventContextKey({ kind: 'prayer', tier }), `祈禱 ${tier}`);
        }
    });

    suite.test('期中、結業、療養、受傷、心情、疲勞：對到正確情境（期中不補考，結果只分達標與未達標）', () => {
        assert.equals('academy-midterm-met', academyEventContextKey({ kind: 'midterm', met: true }), '達標');
        assert.equals('academy-midterm-miss', academyEventContextKey({ kind: 'midterm', met: false }), '未達標');
        assert.equals('academy-graduation-s', academyEventContextKey({ kind: 'graduation', grade: 'S' }), 'S 評級');
        assert.equals('academy-graduation-c', academyEventContextKey({ kind: 'graduation', grade: 'C' }), 'C 評級');
        assert.equals('academy-recuperate-done', academyEventContextKey({ kind: 'recuperate_done' }), '療養完成');
        assert.equals('academy-injured', academyEventContextKey({ kind: 'injured' }), '受傷');
        assert.equals('academy-mood-excellent', academyEventContextKey({ kind: 'mood', state: 'excellent' }), '心情絕佳');
        assert.equals('academy-fatigue-warn', academyEventContextKey({ kind: 'fatigue', level: 'warn' }), '開始疲累');
    });

    suite.test('缺句退回：原性格沒句時退回同情境他性格（source=other）', () => {
        const bank = fakeBank({ 'academy-injured|Brave': '這點小傷不礙事，我還能練。' });
        const sel = selectAcademyLine(bank, { kind: 'injured' }, 'Loyal');
        assert.equals('這點小傷不礙事，我還能練。', sel.text, '退回到 Brave 的句子');
        assert.equals('Brave', sel.personality, '實際性格為 Brave');
        assert.equals('other', sel.source, '來源為他性格');
        assert.equals('academy-injured', sel.contextKey, '情境仍是受傷');
    });

    suite.test('全部缺句：回空字串、不丟錯（source=none）', () => {
        const sel = selectAcademyLine(fakeBank({}), { kind: 'prayer', tier: 'best' }, 'Wise');
        assert.equals('', sel.text, '空字串');
        assert.equals('none', sel.source, '來源為 none');
        assert.equals(null, sel.lineId, '沒有句編號');
        assert.equals('academy-prayer-best', sel.contextKey, '情境鍵仍回報');
    });

    suite.test('事件不在對照表內：回空字串且 contextKey 為 null', () => {
        const bank = fakeBank({ 'academy-injured|Loyal': '不會被取到' });
        const unknown = { kind: 'outing', season: 'spring', place: 'moon' } as unknown as AcademyLineEvent;
        const sel = selectAcademyLine(bank, unknown, 'Loyal');
        assert.equals('academy-outing-spring', sel.contextKey, '地點不認得時退回季節情境');
        const bogus = { kind: 'no-such-kind' } as unknown as AcademyLineEvent;
        const none = selectAcademyLine(bank, bogus, 'Loyal');
        assert.equals(null, none.contextKey, '未知事件 contextKey 為 null');
        assert.equals('', none.text, '未知事件回空字串');
        assert.equals('none', none.source, '來源 none');
    });

    suite.test('性格不在封閉集合內時退回預設性格（Loyal）', () => {
        const bank = fakeBank({ 'academy-mood-low|Loyal': '心裡悶悶的，說不上來。' });
        const sel = selectAcademyLine(bank, { kind: 'mood', state: 'low' }, 'Mystery');
        assert.equals('Loyal', sel.personality, '退回 Loyal');
        assert.equals('same', sel.source, '算原性格（退回後的預設）');
        assert.equals('心裡悶悶的，說不上來。', sel.text, '取到 Loyal 的句子');
    });

    suite.test('不重複：同一情境連續取句，每次都避開上一句（真實台詞庫、固定亂數）', () => {
        const bank = realBank();
        const event: AcademyLineEvent = { kind: 'outing', season: 'spring' };
        let last: string | null = null;
        let previous = '';
        for (let i = 0; i < 12; i++) {
            const sel = selectAcademyLine(bank, event, 'Loyal', { lastLineId: last });
            assert.isTrue(sel.text.length > 0, `第 ${i + 1} 次有句`);
            assert.isTrue(sel.text !== previous, `第 ${i + 1} 次與上一句不同`);
            previous = sel.text;
            last = sel.lineId;
        }
    });

    suite.test('對照表涵蓋全部 48 個情境，且每個值都在情境目錄內', () => {
        const map: AcademyLineEventMap = ACADEMY_LINE_EVENT_MAP;
        assert.equals(PERSONALITIES.join(','), map.personalities.join(','), '性格順序與目錄一致');
        const mapped = new Set<string>(Object.values(map.entries));
        for (const value of mapped) assert.isTrue(CATALOG_KEYS.has(value), `${value} 在情境目錄內`);
        assert.equals(48, mapped.size, '對照表對應 48 個不同情境');
        for (const key of CATALOG_KEYS) assert.isTrue(mapped.has(key), `${key} 有事件對應`);
    });

    suite.test('真實台詞庫：每個對照情境 × 四種性格都取得到句（不走退回）', () => {
        const bank = realBank();
        for (const contextKey of new Set(Object.values(ACADEMY_LINE_EVENT_MAP.entries))) {
            for (const personality of PERSONALITIES) {
                const pick = bank.pickByContext(contextKey, personality, 'zh-TW', null);
                assert.isTrue(!!pick && pick.text.length > 0, `${contextKey}/${personality} 有句`);
            }
        }
    });

    return suite;
}
