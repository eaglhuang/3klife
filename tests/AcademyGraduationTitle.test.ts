/**
 * AcademyGraduationTitle.test.ts — 學府結業稱號（學府×評級查表、四語系、結算寫入、道場轉接）測試。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    ACADEMY_GRADUATION_TITLE_CONFIG,
    graduationTitleIdOf,
    graduationTitleNameKeyOf,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationTitle';
import { settleAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { tallyYearRing, tallyYearTrain } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
import { ACADEMY_YEARS, AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { buildLineageAcademyInput, buildLineageAcademyPoolInput, EMPTY_LINEAGE_ACADEMY_INPUT } from '../assets/scripts/core/systems/LineageAcademyBridge';

const ACADEMIES = Object.values(AcademyId) as string[];
const GRADES = ['S', 'A', 'B', 'C'] as const;
const CHILD = { id: 'k', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [] } as unknown as GeneralConfig;
const MENTORS = [{ id: 'm1', bond: 60, specialty: 'str' as const }];

function snap(stats: number, academyId: AcademyId): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'title-test', clanUuid: 'c', childId: 'k', academyId,
        admissionTurn: 1, initialStats: { str: stats, lea: stats, int: stats, pol: stats, cha: stats }, controlMode: AcademyControlMode.MANUAL,
    });
    let t = s;
    for (let i = 0; i < 6; i++) t = tallyYearTrain(t, 'str');
    t = tallyYearRing(t, 'str');
    return { ...t, learnedTactics: ['TAC_A'], learnedTraits: ['TRT_A'] };
}

function readLocale(locale: string): Record<string, string> {
    const file = path.join(__dirname, '..', 'assets', 'resources', 'i18n', `${locale}.json`);
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, string>;
}

export function createAcademyGraduationTitleSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationTitle (學府結業稱號)');

    suite.test('每個學府每個評級各有一個稱號，共 20 筆且 id 不重複', () => {
        const titles = ACADEMY_GRADUATION_TITLE_CONFIG.titles;
        assert.equals(ACADEMIES.length * GRADES.length, titles.length);
        const ids = new Set(titles.map((t) => t.id));
        assert.equals(titles.length, ids.size);
        for (const academy of ACADEMIES) {
            for (const grade of GRADES) {
                assert.isTrue(graduationTitleIdOf(grade, academy) !== null, `${academy}-${grade} 缺稱號`);
            }
        }
    });

    suite.test('潁川書院 S 回傳潁水清談魁首的稱號 id，查無學府或評級回傳 null', () => {
        assert.equals('gtitle.yingchuan.S', graduationTitleIdOf('S', AcademyId.YINGCHUAN) as string);
        assert.equals(null, graduationTitleIdOf('S', 'ACAD_NOPE'));
        assert.equals(null, graduationTitleIdOf('D' as never, AcademyId.YINGCHUAN));
    });

    suite.test('稱號 i18n 鍵在 zh-TW／zh-CN／en／ja 四語系都有非空字串，潁川 S 為潁水清談魁首', () => {
        const locales = ['zh-TW', 'zh-CN', 'en', 'ja'];
        const tables = locales.map((l) => readLocale(l));
        for (const t of ACADEMY_GRADUATION_TITLE_CONFIG.titles) {
            const key = graduationTitleNameKeyOf(t.id);
            assert.isTrue(key !== null, `${t.id} 無鍵`);
            locales.forEach((_, i) => {
                const text = tables[i][key as string];
                assert.isTrue(typeof text === 'string' && text.trim() !== '', `${locales[i]} 缺 ${key}`);
            });
        }
        assert.equals('潁水清談魁首', tables[0]['ui.academy.gradTitle.yingchuan.S']);
    });

    suite.test('結算會把稱號寫進結果武將與 graduationTitleId', () => {
        for (const academy of ACADEMIES) {
            const r = settleAcademyGraduation(CHILD, snap(150, academy as AcademyId), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
            const expected = graduationTitleIdOf(r.rating.grade, academy);
            assert.equals(expected, r.graduationTitleId);
            assert.equals(expected as string, r.general.academyGraduationTitleId as string);
        }
    });

    suite.test('結算不改傳入的武將物件', () => {
        const before = JSON.stringify(CHILD);
        settleAcademyGraduation(CHILD, snap(150, AcademyId.LUOYANG), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        assert.equals(before, JSON.stringify(CHILD));
    });

    suite.test('道場轉接：有稱號的結業武將轉出 graduationTitleId 並視為啟動', () => {
        const r = buildLineageAcademyInput({
            general: { id: 'g1', academyGraduationTitleId: 'gtitle.luoyang.A' },
        });
        assert.isTrue(r.active);
        assert.equals('gtitle.luoyang.A', r.graduationTitleId as string);
    });

    suite.test('道場轉接：沒有稱號也沒有其他資料時仍是空輸入', () => {
        const r = buildLineageAcademyInput({ general: { id: 'g1' } });
        assert.isFalse(r.active);
        assert.equals(null, r.graduationTitleId);
        assert.equals(null, EMPTY_LINEAGE_ACADEMY_INPUT.graduationTitleId);
    });

    suite.test('父母池轉接：第一位有稱號的父母提供稱號，無稱號仍為空', () => {
        const withTitle = buildLineageAcademyPoolInput([{ id: 'f', academyGraduationTitleId: 'gtitle.youzhou.B' }, { id: 'm' }]);
        assert.equals('gtitle.youzhou.B', withTitle.graduationTitleId as string);
        assert.isTrue(withTitle.active);
        const none = buildLineageAcademyPoolInput([{ id: 'f' }, null]);
        assert.isFalse(none.active);
        assert.equals(null, none.graduationTitleId);
    });

    return suite;
}
