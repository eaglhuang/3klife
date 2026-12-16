/**
 * AcademyRankingRecord.test.ts — 學府結業送進風雲榜的紀錄建構純邏輯單元測試（A11，尚未接線）
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_RANKING_RECORD_SCHEMA,
    AcademyRankingRecordError,
    buildAcademyRankingRecord,
    rankingAcademyLabel,
    type AcademyRankingRecordInput,
} from '../assets/scripts/core/systems/nurture/AcademyRankingRecord';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function baseInput(overrides: Partial<AcademyRankingRecordInput> = {}): AcademyRankingRecordInput {
    return {
        generalId: 'GEN_SUN_SHANG_XIANG',
        year: 2,
        academyId: AcademyId.YINGCHUAN,
        academyName: '潁川學府',
        grade: 'A',
        factors: [
            { color: 'blue', key: 'int', stars: 3 },
            { color: 'red', key: 'LIFESPAN', stars: 4 },
            { color: 'green', key: 'TAC_FIRE_ARROW', stars: 5 },
        ],
        ...overrides,
    };
}

export function createAcademyRankingRecordSuite(): TestSuite {
    const suite = new TestSuite('AcademyRankingRecord (A11)');

    suite.test('應建出帶 schema 版本的紀錄，欄位原樣帶入', () => {
        const record = buildAcademyRankingRecord(baseInput());
        assert.equals(ACADEMY_RANKING_RECORD_SCHEMA, record.schema, 'schema 應為 academyRankingRecord.v1');
        assert.equals('GEN_SUN_SHANG_XIANG', record.generalId, 'generalId 應原樣帶入');
        assert.equals(2, record.year, 'year 應原樣帶入');
        assert.equals(AcademyId.YINGCHUAN, record.academyId, 'academyId 應原樣帶入');
        assert.equals('潁川學府', record.academyName, 'academyName 應原樣帶入');
        assert.equals('A', record.grade, 'grade 應原樣帶入');
        assert.equals(3, record.factors.length, '三顆因子都應保留');
        assert.equals('blue', record.factors[0].color, '因子色應保留');
        assert.equals(5, record.factors[2].stars, '因子星數應保留');
    });

    suite.test('沒有因子時 factors 應為空陣列', () => {
        const record = buildAcademyRankingRecord(baseInput({ factors: undefined }));
        assert.equals(0, record.factors.length, '未提供因子應得空陣列');
    });

    suite.test('因子應複製一份，不與呼叫端共用參照', () => {
        const input = baseInput();
        const record = buildAcademyRankingRecord(input);
        input.factors![0].stars = 1;
        assert.equals(3, record.factors[0].stars, '改呼叫端陣列不應影響已建出的紀錄');
        assert.isTrue(record.factors[0] !== input.factors![0], '因子物件應為新物件');
    });

    suite.test('全部評級（S／A／B／C）都應可建立', () => {
        for (const grade of ['S', 'A', 'B', 'C'] as const) {
            const record = buildAcademyRankingRecord(baseInput({ grade }));
            assert.equals(grade, record.grade, `評級 ${grade} 應可建立`);
        }
    });

    suite.test('非法評級應拋 AcademyRankingRecordError', () => {
        let threw = false;
        try {
            buildAcademyRankingRecord(baseInput({ grade: 'D' as unknown as 'S' }));
        } catch (e) {
            threw = e instanceof AcademyRankingRecordError;
        }
        assert.isTrue(threw, '評級 D 不在規格內，應拋錯');
    });

    suite.test('非法學府 id 與空武將 id 應拋錯', () => {
        let badAcademy = false;
        try {
            buildAcademyRankingRecord(baseInput({ academyId: 'ACAD_NOPE' as unknown as AcademyId }));
        } catch (e) {
            badAcademy = e instanceof AcademyRankingRecordError;
        }
        assert.isTrue(badAcademy, '未知學府 id 應拋錯');

        let emptyGeneral = false;
        try {
            buildAcademyRankingRecord(baseInput({ generalId: '   ' }));
        } catch (e) {
            emptyGeneral = e instanceof AcademyRankingRecordError;
        }
        assert.isTrue(emptyGeneral, '空白 generalId 應拋錯');
    });

    suite.test('年份必須是 1 以上的整數', () => {
        for (const year of [0, -1, 1.5]) {
            let threw = false;
            try {
                buildAcademyRankingRecord(baseInput({ year }));
            } catch (e) {
                threw = e instanceof AcademyRankingRecordError;
            }
            assert.isTrue(threw, `year=${year} 應拋錯`);
        }
    });

    suite.test('因子星數超出 1～5 或色不合法應拋錯', () => {
        let badStars = false;
        try {
            buildAcademyRankingRecord(baseInput({
                factors: [{ color: 'blue', key: 'int', stars: 6 as unknown as 1 }],
            }));
        } catch (e) {
            badStars = e instanceof AcademyRankingRecordError;
        }
        assert.isTrue(badStars, '6 星應拋錯');

        let badColor = false;
        try {
            buildAcademyRankingRecord(baseInput({
                factors: [{ color: 'gold' as unknown as 'blue', key: 'int', stars: 1 }],
            }));
        } catch (e) {
            badColor = e instanceof AcademyRankingRecordError;
        }
        assert.isTrue(badColor, '未知因子色應拋錯');
    });

    suite.test('學府名稱為空應拋錯（風雲榜要顯示學府名）', () => {
        let threw = false;
        try {
            buildAcademyRankingRecord(baseInput({ academyName: '' }));
        } catch (e) {
            threw = e instanceof AcademyRankingRecordError;
        }
        assert.isTrue(threw, '空學府名應拋錯');
    });

    suite.test('紀錄存學府 i18n 鍵，顯示時由 rankingAcademyLabel 依語系翻譯', () => {
        const record = buildAcademyRankingRecord(baseInput({ academyName: 'ui.academy.flow.name.yingchuan' }));
        assert.equals('ui.academy.flow.name.yingchuan', record.academyName, '紀錄應保留鍵');
        const zh = (key: string) => (key === 'ui.academy.flow.name.yingchuan' ? '潁川學府' : key);
        const en = (key: string) => (key === 'ui.academy.flow.name.yingchuan' ? 'Yingchuan Academy' : key);
        assert.equals('潁川學府', rankingAcademyLabel(record, zh));
        assert.equals('Yingchuan Academy', rankingAcademyLabel(record, en));
    });

    return suite;
}
