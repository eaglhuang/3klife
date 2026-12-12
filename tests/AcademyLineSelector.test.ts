/**
 * AcademyLineSelector.test.ts — 學府事件 → 台詞情境 → 取句（lineselect）：
 * 每類事件都對得到情境、缺句會退回同情境他性格、全部缺句回空字串、
 * 連續取句不重複、對照表涵蓋 65 個情境（含外出相遇 8、學府節點 9）、真實台詞庫每組「情境 × 性格」都取得到句。
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyLineBank, type AcademyLinePick, type AcademyLineLoader, type DialogueLibraryPayload,
} from '../assets/scripts/core/dialogue/AcademyLineBank';
import {
    ACADEMY_LINE_EVENT_MAP, academyEventContextKey, selectAcademyLine,
    type AcademyEncounterPlace, type AcademyLineEvent, type AcademyLineEventMap,
} from '../assets/scripts/core/dialogue/AcademyLineSelector';
import contextCatalog from '../assets/resources/data/academy-lines/academy-line-contexts.json';
import libraryJson from '../assets/resources/data/academy-lines/academy-lines.library.json';
import encounterRules from '../assets/resources/data/academy-outing-encounter.json';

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

/** 每類事件各一個代表值（覆蓋 13 種 kind） */
const SAMPLE_EVENTS: AcademyLineEvent[] = [
    { kind: 'outing', season: 'spring' },
    { kind: 'outing', season: 'summer', place: 'river' },
    { kind: 'encounter', place: 'market', bond: true },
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

    suite.test('每類事件都對得到情境鍵，且情境在目錄內', () => {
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

    suite.test('對照表涵蓋全部 73 個情境，且每個值都在情境目錄內', () => {
        const map: AcademyLineEventMap = ACADEMY_LINE_EVENT_MAP;
        assert.equals(PERSONALITIES.join(','), map.personalities.join(','), '性格順序與目錄一致');
        const mapped = new Set<string>(Object.values(map.entries));
        for (const value of mapped) assert.isTrue(CATALOG_KEYS.has(value), `${value} 在情境目錄內`);
        assert.equals(73, mapped.size, '對照表對應 73 個不同情境');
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

    // ── 外出相遇（encline2）：四個地點 × 兩種結果（相遇／結緣候選）共 8 個專屬情境 ──
    const ENCOUNTER_PLACE_RULES = encounterRules.places as Record<string, { placeKey: string; favorGain: { min: number; max: number }; lineKeys: string[] }>;
    const ENCOUNTER_PLACES = Object.keys(ENCOUNTER_PLACE_RULES);

    suite.test('相遇地點為 market／teahouse／hill／garden 四處，與 academy-outing-encounter.json 一致', () => {
        assert.equals('garden,hill,market,teahouse', [...ENCOUNTER_PLACES].sort().join(','), '相遇地點清單');
        for (const place of ENCOUNTER_PLACES) {
            assert.equals(`ui.academy.outing.place.${place}`, ENCOUNTER_PLACE_RULES[place].placeKey, `${place} placeKey`);
        }
    });

    suite.test('相遇：對照表有 8 個 encounter.<地點>.<結果> 鍵，各對應專屬情境', () => {
        const encounterKeys = Object.keys(ACADEMY_LINE_EVENT_MAP.entries).filter((k) => k.startsWith('encounter.'));
        assert.equals(8, encounterKeys.length, '4 地點 × 2 結果');
        for (const place of ENCOUNTER_PLACES) {
            for (const result of ['met', 'bond']) {
                const key = academyEventContextKey({ kind: 'encounter', place: place as AcademyEncounterPlace, bond: result === 'bond' });
                assert.equals(`academy-encounter-${place}-${result}`, key, `${place}/${result} 情境鍵`);
                const row = contextCatalog.contexts.find((c) => c.contextKey === key);
                assert.isTrue(!!row, `${key} 在情境目錄內`);
                assert.equals('encounter', row!.group, `${key} 群組`);
                assert.isTrue(/武將/.test(row!.situation), `${key} 情境描述含遇到武將`);
            }
        }
    });

    suite.test('相遇結緣候選：情境態度比單純相遇更親近（relationBucket 較高）', () => {
        for (const place of ENCOUNTER_PLACES) {
            const met = contextCatalog.contexts.find((c) => c.contextKey === `academy-encounter-${place}-met`)!;
            const bond = contextCatalog.contexts.find((c) => c.contextKey === `academy-encounter-${place}-bond`)!;
            assert.isTrue(bond.relationBucket > met.relationBucket, `${place} 結緣情境態度較親近`);
        }
    });

    suite.test('相遇：真實台詞庫每個相遇情境 × 四種性格都取得到句，且不含「AI」「系統」', () => {
        const bank = realBank();
        for (const place of ENCOUNTER_PLACES) {
            for (const bond of [false, true]) {
                for (const personality of PERSONALITIES) {
                    const sel = selectAcademyLine(bank, { kind: 'encounter', place: place as AcademyEncounterPlace, bond }, personality);
                    assert.equals('same', sel.source, `${place}/${bond}/${personality} 不走退回`);
                    assert.isTrue(sel.text.length > 0 && !/AI|系統/.test(sel.text), `${place}/${bond}/${personality} 句子可用`);
                }
            }
        }
    });

    suite.test('相遇台詞庫：每個相遇鍵3～5 句', () => {
        const perKey = new Map<string, number>();
        for (const line of LIBRARY.lines) {
            if (String(line.extra?.contextKey ?? '').startsWith('academy-encounter-')) perKey.set(line.key, (perKey.get(line.key) ?? 0) + 1);
        }
        assert.equals(32, perKey.size, '8 情境 × 4 性格');
        for (const [key, n] of perKey) assert.isTrue(n >= 3 && n <= 5, `${key} 句數 ${n}`);
    });

    suite.test('相遇台詞鍵（ui.academy.encounter.*）與情境目錄鍵分開，不會誤被當成情境', () => {
        for (const rule of Object.values(ENCOUNTER_PLACE_RULES)) {
            for (const lineKey of rule.lineKeys) {
                assert.isTrue(lineKey.startsWith('ui.academy.encounter.'), `${lineKey} 是 i18n 鍵`);
                assert.isTrue(!CATALOG_KEYS.has(lineKey), `${lineKey} 不是情境鍵`);
            }
        }
    });

    suite.test('相遇情境鍵若未登錄：selectAcademyLine 回空字串、不丟錯（source=none）', () => {
        const map: AcademyLineEventMap = {
            ...ACADEMY_LINE_EVENT_MAP,
            entries: { ...ACADEMY_LINE_EVENT_MAP.entries, 'encounter.market.met': 'academy-encounter-market-met' },
        };
        const sel = selectAcademyLine(fakeBank({}), { kind: 'outing', season: 'spring', place: 'market' }, 'Loyal', { map });
        assert.equals('academy-outing-market', sel.contextKey, '出遊事件仍走地點情境');
        assert.equals('', selectAcademyLine(fakeBank({}), { kind: 'injured' }, 'Loyal', { map: { ...map, entries: {} } }).text, '對照表缺鍵回空');
        assert.equals('none', selectAcademyLine(fakeBank({}), { kind: 'injured' }, 'Loyal', { map: { ...map, entries: {} } }).source, 'source=none');
    });

    suite.test('相遇地點各自有好感範圍與結緣門檻，供日後建立相遇情境鍵時對應', () => {
        assert.isTrue(encounterRules.favor.bondCandidateAt > encounterRules.favor.min, '結緣門檻高於好感下限');
        for (const place of ENCOUNTER_PLACES) {
            const gain = ENCOUNTER_PLACE_RULES[place].favorGain;
            assert.isTrue(gain.min <= gain.max, `${place} 好感增量範圍合法`);
        }
    });

    // ── 學府節點 9 情境（linefill）：入學、訓練成功／失敗、休息、夏訓、弱冠、買戰法、升學堂、師恩 ──
    const NODE_MAP: Record<string, string> = {
        'enroll': 'academy-enroll-greet',
        'training.success': 'academy-train-success',
        'training.fail': 'academy-train-fail',
        'rest': 'academy-rest',
        'summer_camp': 'academy-summer-camp',
        'coming_of_age': 'academy-coming-of-age',
        'buy_skill': 'academy-buy-skill',
        'hall_upgrade': 'academy-hall-upgrade',
        'mentor_thanks': 'academy-mentor-thanks',
    };

    suite.test('學府節點：對照表有 9 個節點鍵，各對應目錄內的專屬情境', () => {
        for (const [eventKey, contextKey] of Object.entries(NODE_MAP)) {
            assert.equals(contextKey, ACADEMY_LINE_EVENT_MAP.entries[eventKey], `${eventKey} 對應情境`);
            assert.isTrue(CATALOG_KEYS.has(contextKey), `${contextKey} 在情境目錄內`);
        }
    });

    suite.test('學府節點台詞庫：9 情境 × 4 性格，每鍵 3～5 句，四語都有、不含年份與禁詞', () => {
        const nodeKeys = new Set(Object.values(NODE_MAP));
        const perKey = new Map<string, number>();
        for (const line of LIBRARY.lines) {
            const ctx = String(line.extra?.contextKey ?? '');
            if (!nodeKeys.has(ctx)) continue;
            perKey.set(line.key, (perKey.get(line.key) ?? 0) + 1);
            assert.isTrue(!!line.textEn && !!line.textJa && !!line.textZhCn, `${line.textZhTw} 四語齊全`);
            assert.isFalse(/AI|系統|第[一二三四五六七八九十\d]+(學)?年|三年|二年|學年/.test(line.textZhTw), `${line.textZhTw} 不含禁詞或年份`);
        }
        assert.equals(36, perKey.size, '9 情境 × 4 性格');
        for (const [key, n] of perKey) assert.isTrue(n >= 3 && n <= 5, `${key} 句數 ${n}`);
        const bank = realBank();
        for (const contextKey of nodeKeys) {
            for (const personality of PERSONALITIES) {
                const pick = bank.pickByContext(contextKey, personality, 'zh-TW', null);
                assert.isTrue(!!pick && pick.text.length > 0, `${contextKey}/${personality} 取得到句`);
            }
        }
    });

    // ── 學府節點事件類別（lineevt）：9 類事件 → 對照表節點鍵 → 情境鍵 → 選句 ──
    const NODE_EVENTS: { event: AcademyLineEvent; contextKey: string }[] = [
        { event: { kind: 'enroll' }, contextKey: 'academy-enroll-greet' },
        { event: { kind: 'training_success' }, contextKey: 'academy-train-success' },
        { event: { kind: 'training_fail' }, contextKey: 'academy-train-fail' },
        { event: { kind: 'rest' }, contextKey: 'academy-rest' },
        { event: { kind: 'summer_camp' }, contextKey: 'academy-summer-camp' },
        { event: { kind: 'coming_of_age' }, contextKey: 'academy-coming-of-age' },
        { event: { kind: 'buy_skill' }, contextKey: 'academy-buy-skill' },
        { event: { kind: 'hall_upgrade' }, contextKey: 'academy-hall-upgrade' },
        { event: { kind: 'mentor_thanks' }, contextKey: 'academy-mentor-thanks' },
    ];

    suite.test('學府節點事件：9 類事件都對得到專屬情境鍵', () => {
        for (const { event, contextKey } of NODE_EVENTS) {
            assert.equals(contextKey, academyEventContextKey(event), `${event.kind} 情境鍵`);
        }
    });

    suite.test('學府節點事件：selectAcademyLine 依事件類別取句，原性格有句時 source=same', () => {
        for (const { event, contextKey } of NODE_EVENTS) {
            const bank = fakeBank({ [`${contextKey}|Wise`]: `${event.kind} 句` });
            const sel = selectAcademyLine(bank, event, 'Wise');
            assert.equals(`${event.kind} 句`, sel.text, `${event.kind} 取到句子`);
            assert.equals(contextKey, sel.contextKey, `${event.kind} 情境鍵回報`);
            assert.equals('same', sel.source, `${event.kind} 原性格`);
        }
    });

    suite.test('學府節點事件：性格篩選——同情境只取該性格的句子', () => {
        for (const { event, contextKey } of NODE_EVENTS) {
            const bank = fakeBank({ [`${contextKey}|Brave`]: '勇句', [`${contextKey}|Wise`]: '智句' });
            assert.equals('智句', selectAcademyLine(bank, event, 'Wise').text, `${event.kind} Wise 取智句`);
            assert.equals('勇句', selectAcademyLine(bank, event, 'Brave').text, `${event.kind} Brave 取勇句`);
        }
    });

    suite.test('學府節點事件：原性格缺句時退回同情境他性格（source=other），全缺回空字串', () => {
        for (const { event, contextKey } of NODE_EVENTS) {
            const sel = selectAcademyLine(fakeBank({ [`${contextKey}|Playful`]: '退回句' }), event, 'Brave');
            assert.equals('退回句', sel.text, `${event.kind} 退回取句`);
            assert.equals('other', sel.source, `${event.kind} 來源為他性格`);
            const none = selectAcademyLine(fakeBank({}), event, 'Brave');
            assert.equals('', none.text, `${event.kind} 全缺回空字串`);
            assert.equals('none', none.source, `${event.kind} 全缺 source=none`);
        }
    });

    suite.test('學府節點事件：真實台詞庫，每類事件 × 四種性格都取得到句（不走退回），連續兩次不重複', () => {
        const bank = realBank();
        for (const { event } of NODE_EVENTS) {
            for (const personality of PERSONALITIES) {
                const sel = selectAcademyLine(bank, event, personality);
                assert.equals('same', sel.source, `${event.kind}/${personality} 不走退回`);
                assert.isTrue(sel.text.length > 0 && !/AI|系統/.test(sel.text), `${event.kind}/${personality} 句子可用`);
            }
            const first = selectAcademyLine(bank, event, 'Loyal');
            const second = selectAcademyLine(bank, event, 'Loyal', { lastLineId: first.lineId });
            assert.isTrue(second.text.length > 0 && second.text !== first.text, `${event.kind} 第二次避開上一句`);
        }
    });

    return suite;
}
