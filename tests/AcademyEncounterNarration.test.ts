/**
 * AcademyEncounterNarration.test.ts — 外出相遇紀錄 → 相遇情境台詞（encwire）：
 * 有相遇才出句、met／bond 走對應情境、四地點都能解析、沒相遇／地點不明／缺句回 null、
 * 性格缺句退回他性格、lastLineId 避重複、真實台詞庫四地點皆取得到句。
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyLineBank, type AcademyLinePick, type AcademyLineLoader, type DialogueLibraryPayload,
} from '../assets/scripts/core/dialogue/AcademyLineBank';
import {
    buildAcademyEncounterNarration, academyEncounterPlaceOf, type AcademyEncounterNarrationInput,
} from '../assets/scripts/core/dialogue/AcademyEncounterNarration';
import type { AcademyOutingEncounterRecord } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import libraryJson from '../assets/resources/data/academy-lines/academy-lines.library.json';
import encounterRules from '../assets/resources/data/academy-outing-encounter.json';

const LIBRARY = libraryJson as unknown as DialogueLibraryPayload;
const PLACE_RULES = encounterRules.places as Record<string, { placeKey: string }>;

function record(place: string, bond: boolean, overrides: Partial<AcademyOutingEncounterRecord> = {}): AcademyOutingEncounterRecord {
    return {
        turn: 3,
        generalId: 'mentor-a',
        titleKey: `ui.academy.encounter.${place}.title`,
        lineKey: `ui.academy.encounter.${place}.line_01`,
        favorDelta: 4,
        newFavor: bond ? 64 : 20,
        bondCandidate: bond,
        ...overrides,
    };
}

/** 假台詞庫：pickByContext 只回傳指定「情境|性格」的句子；lastLineId 命中時改回第二句 */
function fakeBank(lines: Record<string, string[]>): Pick<AcademyLineBank, 'pickByContext'> {
    return {
        pickByContext(contextKey: string, personality: string, _locale?: string, lastLineId?: string | null): AcademyLinePick | null {
            const key = `${contextKey}|${personality}`;
            const list = lines[key];
            if (!list || list.length === 0) return null;
            const idx = list.length > 1 && lastLineId === `${key}:0` ? 1 : 0;
            return { text: list[idx], key, lineId: `${key}:${idx}` };
        },
    } as unknown as Pick<AcademyLineBank, 'pickByContext'>;
}

function realBank(): AcademyLineBank {
    const loader: AcademyLineLoader = { load: () => Promise.resolve(LIBRARY), release: () => undefined };
    const bank = new AcademyLineBank(loader, () => 0);
    assert.isTrue(bank.load(LIBRARY), '真實台詞庫載入成功');
    return bank;
}

export function createAcademyEncounterNarrationSuite(): TestSuite {
    const suite = new TestSuite('AcademyEncounterNarration');

    suite.test('有相遇：集市未結緣取 met 情境，回傳台詞、武將、地點鍵、好感增量與結緣旗標', () => {
        const bank = fakeBank({ 'academy-encounter-market-met|Loyal': ['你好啊。'] });
        const out = buildAcademyEncounterNarration(bank, { lastOutingEncounter: record('market', false), personality: 'Loyal' });
        assert.isTrue(out !== null, '有相遇應回傳結果');
        assert.equals('你好啊。', out!.text, '台詞取自 met 情境');
        assert.equals('mentor-a', out!.speakerId, 'speakerId 為相遇武將');
        assert.equals(PLACE_RULES.market.placeKey, out!.placeKey, 'placeKey 來自相遇規則表');
        assert.equals(4, out!.favorDelta, 'favorDelta 取自紀錄');
        assert.isFalse(out!.bondCandidate, '未達結緣門檻');
        assert.equals('academy-encounter-market-met|Loyal:0', out!.lineId, 'lineId 為情境鍵加句序');
    });

    suite.test('結緣候選：茶館 bond 結果走 bond 情境，bondCandidate 為真', () => {
        const bank = fakeBank({ 'academy-encounter-teahouse-bond|Brave': ['下次再來喝茶。'], 'academy-encounter-teahouse-met|Brave': ['偶然遇見。'] });
        const out = buildAcademyEncounterNarration(bank, { lastOutingEncounter: record('teahouse', true), personality: 'Brave' });
        assert.equals('下次再來喝茶。', out!.text, '結緣候選取 bond 情境');
        assert.isTrue(out!.bondCandidate, 'bondCandidate 為真');
        assert.equals(PLACE_RULES.teahouse.placeKey, out!.placeKey, '茶館 placeKey');
    });

    suite.test('沒有相遇：紀錄為 null 或 undefined 都回 null', () => {
        const bank = fakeBank({ 'academy-encounter-hill-met|Wise': ['x'] });
        assert.equals(null, buildAcademyEncounterNarration(bank, { lastOutingEncounter: null, personality: 'Wise' }), 'null 紀錄回 null');
        assert.equals(null, buildAcademyEncounterNarration(bank, { personality: 'Wise' }), 'undefined 紀錄回 null');
    });

    suite.test('紀錄缺 generalId 視為沒有相遇，回 null', () => {
        const bank = fakeBank({ 'academy-encounter-hill-met|Wise': ['x'] });
        const out = buildAcademyEncounterNarration(bank, { lastOutingEncounter: record('hill', false, { generalId: '' }), personality: 'Wise' });
        assert.equals(null, out, 'generalId 為空回 null');
    });

    suite.test('地點無法解析（未知地點或 key 格式不符）回 null，不丟錯', () => {
        const bank = fakeBank({ 'academy-encounter-market-met|Loyal': ['x'] });
        const beach = buildAcademyEncounterNarration(bank, { lastOutingEncounter: record('beach', false), personality: 'Loyal' });
        assert.equals(null, beach, '未知地點回 null');
        const badKey = buildAcademyEncounterNarration(bank, {
            lastOutingEncounter: record('market', false, { titleKey: 'x', lineKey: 'y' }), personality: 'Loyal',
        });
        assert.equals(null, badKey, 'key 格式不符回 null');
    });

    suite.test('地點可由 lineKey 補判：titleKey 缺時仍能解析四地點', () => {
        assert.equals('garden', academyEncounterPlaceOf({ titleKey: '', lineKey: 'ui.academy.encounter.garden.line_02' }), 'lineKey 判出後園');
        for (const place of ['market', 'teahouse', 'hill', 'garden']) {
            assert.equals(place, academyEncounterPlaceOf(record(place, false)), `${place} 由 titleKey 解析`);
        }
    });

    suite.test('舊存檔相遇紀錄的舊地點 id 經別名轉成新去處：river→山丘、temple→庭園，回傳四去處的地點鍵與台詞', () => {
        const bank = fakeBank({
            'academy-encounter-hill-met|Loyal': ['山丘的句子。'],
            'academy-encounter-garden-met|Loyal': ['庭園的句子。'],
        });
        assert.equals('hill', academyEncounterPlaceOf(record('river', false)) ?? '', 'river 解析為山丘');
        assert.equals('garden', academyEncounterPlaceOf(record('temple', false)) ?? '', 'temple 解析為庭園');
        const fromRiver = buildAcademyEncounterNarration(bank, { lastOutingEncounter: record('river', false), personality: 'Loyal' });
        assert.isTrue(fromRiver !== null, '舊河畔紀錄仍應顯示相遇台詞');
        assert.equals(PLACE_RULES.hill.placeKey, fromRiver!.placeKey, '舊河畔的地點鍵為山丘');
        assert.equals('山丘的句子。', fromRiver!.text, '台詞取山丘情境');
        const fromTemple = buildAcademyEncounterNarration(bank, { lastOutingEncounter: record('temple', false), personality: 'Loyal' });
        assert.isTrue(fromTemple !== null, '舊寺廟紀錄仍應顯示相遇台詞');
        assert.equals(PLACE_RULES.garden.placeKey, fromTemple!.placeKey, '舊寺廟的地點鍵為庭園');
        assert.equals('庭園的句子。', fromTemple!.text, '台詞取庭園情境');
    });

    suite.test('台詞庫缺句（該情境四性格都沒有）回 null，不丟錯', () => {
        const out = buildAcademyEncounterNarration(fakeBank({}), { lastOutingEncounter: record('hill', true), personality: 'Playful' });
        assert.equals(null, out, '缺句回 null');
    });

    suite.test('學員性格缺句時退回同情境他性格取句', () => {
        const bank = fakeBank({ 'academy-encounter-garden-met|Wise': ['後園風很涼。'] });
        const out = buildAcademyEncounterNarration(bank, { lastOutingEncounter: record('garden', false), personality: 'Playful' });
        assert.equals('後園風很涼。', out!.text, '退回他性格仍有句');
        assert.equals('academy-encounter-garden-met|Wise:0', out!.lineId, 'lineId 指向實際取句的性格');
    });

    suite.test('連續呼叫：帶上一次 lineId 會避開同句（同鍵多句時）', () => {
        const bank = fakeBank({ 'academy-encounter-market-met|Loyal': ['第一句', '第二句'] });
        const input: AcademyEncounterNarrationInput = { lastOutingEncounter: record('market', false), personality: 'Loyal' };
        const first = buildAcademyEncounterNarration(bank, input);
        const second = buildAcademyEncounterNarration(bank, { ...input, lastLineId: first!.lineId });
        assert.equals('第一句', first!.text, '首次取第一句');
        assert.equals('第二句', second!.text, '帶 lastLineId 時避開第一句');
    });

    suite.test('四地點 placeKey 與規則表一致，且真實台詞庫每地點 met／bond 都取得到句', () => {
        const bank = realBank();
        for (const place of ['market', 'teahouse', 'hill', 'garden']) {
            for (const bond of [false, true]) {
                const out = buildAcademyEncounterNarration(bank, {
                    lastOutingEncounter: record(place, bond), personality: 'Loyal',
                });
                assert.isTrue(out !== null && out.text.length > 0, `${place}/${bond ? 'bond' : 'met'} 取得到句`);
                assert.equals(PLACE_RULES[place].placeKey, out!.placeKey, `${place} placeKey 一致`);
            }
        }
    });

    return suite;
}
