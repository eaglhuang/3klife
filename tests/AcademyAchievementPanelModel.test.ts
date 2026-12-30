/**
 * AcademyAchievementPanelModel.test.ts — 學府成就圖鑑資料模型（列轉換、分組、進度、四語系鍵）測試。
 */
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_ACHIEVEMENT_CONFIG,
    type AcademyAchievementConfig,
    type AcademyAchievementRecord,
} from '../assets/scripts/core/systems/nurture/AcademyAchievements';
import {
    academyAchievementProgressOf,
    buildAcademyAchievementPanelModel,
    type AcademyAchievementPanelInput,
} from '../assets/scripts/core/systems/nurture/AcademyAchievementPanelModel';
import partZhTW from '../assets/resources/i18n/parts/ACADACHVPANEL.zh-TW.json';
import partZhCN from '../assets/resources/i18n/parts/ACADACHVPANEL.zh-CN.json';
import partJa from '../assets/resources/i18n/parts/ACADACHVPANEL.ja.json';
import partEn from '../assets/resources/i18n/parts/ACADACHVPANEL.en.json';

const PANEL_LANGS = ['zh-TW', 'zh-CN', 'ja', 'en'] as const;
const PANEL_STRINGS: Record<string, Record<string, string>> = {
    'zh-TW': partZhTW,
    'zh-CN': partZhCN,
    ja: partJa,
    en: partEn,
};
const PANEL_KEYS = [
    'ui.academy.achv.panel.title',
    'ui.academy.achv.panel.unlocked',
    'ui.academy.achv.panel.locked',
    'ui.academy.achv.panel.progress',
    'ui.academy.achv.panel.empty',
];

/** 測試用的 t()：只回傳 zh-TW 的圖鑑文字，確保斷言的字串固定 */
function tZhTW(key: string): string {
    return (partZhTW as Record<string, string>)[key] ?? key;
}

function record(over: Partial<AcademyAchievementRecord> = {}): AcademyAchievementRecord {
    return {
        academyId: 'ACAD_YINGCHUAN',
        grade: 'C',
        midtermPerfect: false,
        flawlessYear: false,
        colorCircleLinks: 0,
        mentorBondMax: 0,
        graduatedSchoolIds: [],
        sGradeSchoolIds: [],
        totalGraduations: 0,
        ...over,
    };
}

function input(over: Partial<AcademyAchievementPanelInput> = {}): AcademyAchievementPanelInput {
    return { unlockedIds: [], locale: 'zh-TW', t: tZhTW, ...over };
}

const TINY_CONFIG: AcademyAchievementConfig = {
    schemaVersion: 1,
    achievements: [
        {
            id: 'ach.test.counter',
            condition: { type: 'runCounter', counter: 'breakthroughCount', min: 4 },
            name: { 'zh-TW': '甲', 'zh-CN': '甲', ja: '甲', en: 'A' },
            desc: { 'zh-TW': '甲說明', 'zh-CN': '甲说明', ja: '甲の説明', en: 'A desc' },
        },
        {
            id: 'ach.test.grade',
            condition: { type: 'gradeAtLeast', grade: 'B' },
            name: { 'zh-TW': '乙', 'zh-CN': '乙', ja: '乙', en: 'B' },
            desc: { 'zh-TW': '乙說明', 'zh-CN': '乙说明', ja: '乙の説明', en: 'B desc' },
        },
    ],
};

export function createAcademyAchievementPanelModelSuite(): TestSuite {
    const suite = new TestSuite('AcademyAchievementPanelModel (學府成就圖鑑資料模型)');
    const list = ACADEMY_ACHIEVEMENT_CONFIG.achievements;

    suite.test('沒有存檔、沒有紀錄時全部列在未解鎖，順序與設定檔一致', () => {
        const model = buildAcademyAchievementPanelModel(input());
        assert.equals(0, model.unlocked.length);
        assert.equals(list.length, model.locked.length);
        assert.equals(list[0].id, model.locked[0].id);
        assert.equals(list[list.length - 1].id, model.locked[model.locked.length - 1].id);
        for (const row of model.locked) assert.equals(0, row.progressRatio, row.id);
    });

    suite.test('存檔中的 id 進入已解鎖組，且進度滿格', () => {
        const model = buildAcademyAchievementPanelModel(input({ unlockedIds: ['ach.academy.first_graduation'] }));
        assert.equals(1, model.unlocked.length);
        const row = model.unlocked[0];
        assert.equals('ach.academy.first_graduation', row.id);
        assert.isTrue(row.unlocked);
        assert.equals(1, row.progressRatio);
        assert.equals(row.progressTarget, row.progressCurrent);
        assert.equals(list.length - 1, model.locked.length);
    });

    suite.test('兩組合起來涵蓋設定檔每一筆，且不重複', () => {
        const model = buildAcademyAchievementPanelModel(input({ unlockedIds: ['ach.academy.first_graduation', 'ach.academy.ten_graduations'] }));
        const ids = [...model.unlocked, ...model.locked].map((r) => r.id);
        assert.equals(list.length, ids.length);
        assert.equals(list.length, new Set(ids).size);
    });

    suite.test('累計型進度：目前值與目標值照實，比例夾在 0～1', () => {
        const model = buildAcademyAchievementPanelModel(input({ record: record({ totalGraduations: 3 }) }));
        const row = model.locked.find((r) => r.id === 'ach.academy.ten_graduations');
        assert.isTrue(row !== undefined);
        assert.equals(3, row!.progressCurrent);
        assert.equals(10, row!.progressTarget);
        assert.equals('進度 3 / 10', row!.progressLabel);
        assert.isTrue(Math.abs(row!.progressRatio - 0.3) < 1e-9);
    });

    suite.test('超過目標的未解鎖列，目前值顯示為目標值，比例為 1', () => {
        const model = buildAcademyAchievementPanelModel(input({
            record: record({ graduatedSchoolIds: ['a', 'b', 'c', 'd', 'e', 'f'] }),
        }));
        const row = model.locked.find((r) => r.id === 'ach.academy.all_five_schools');
        assert.isTrue(row !== undefined);
        assert.equals(5, row!.progressCurrent);
        assert.equals(5, row!.progressTarget);
        assert.equals(1, row!.progressRatio);
    });

    suite.test('學府數以不重複的 id 計算，重複的學府不加倍', () => {
        const p = academyAchievementProgressOf(
            { type: 'sGradeSchools', min: 3 },
            record({ sGradeSchoolIds: ['ACAD_YINGCHUAN', 'ACAD_YINGCHUAN', 'ACAD_YOUZHOU'] }),
        );
        assert.equals(2, p.current);
        assert.equals(3, p.target);
    });

    suite.test('評級型條件：達成時目前值為 1，未達成為 0，目標固定為 1', () => {
        const hit = academyAchievementProgressOf({ type: 'gradeAtLeast', grade: 'A' }, record({ grade: 'S' }));
        const miss = academyAchievementProgressOf({ type: 'gradeAtLeast', grade: 'A' }, record({ grade: 'C' }));
        assert.equals(1, hit.current);
        assert.equals(0, miss.current);
        assert.equals(1, hit.target);
        assert.equals(1, miss.target);
    });

    suite.test('沒有紀錄時所有進度為 0', () => {
        for (const entry of list) {
            const p = academyAchievementProgressOf(entry.condition, undefined);
            assert.equals(0, p.current, entry.id);
        }
    });

    suite.test('執行期計數（runCounter）缺值視為 0，有值時照讀', () => {
        const none = academyAchievementProgressOf({ type: 'runCounter', counter: 'breakthroughCount', min: 4 }, record());
        const some = academyAchievementProgressOf(
            { type: 'runCounter', counter: 'breakthroughCount', min: 4 },
            record({ runCounters: { breakthroughCount: 2 } }),
        );
        assert.equals(0, none.current);
        assert.equals(2, some.current);
        assert.equals(4, some.target);
    });

    suite.test('可傳入自訂設定檔，列與組標題依該設定計算', () => {
        const model = buildAcademyAchievementPanelModel(input({
            config: TINY_CONFIG,
            unlockedIds: ['ach.test.grade'],
            record: record({ grade: 'A', runCounters: { breakthroughCount: 1 } }),
        }));
        assert.equals(1, model.unlocked.length);
        assert.equals('ach.test.grade', model.unlocked[0].id);
        assert.equals(1, model.locked.length);
        assert.equals('ach.test.counter', model.locked[0].id);
        assert.equals(1, model.locked[0].progressCurrent);
        assert.equals(4, model.locked[0].progressTarget);
        assert.equals('已解鎖（1）', model.unlockedHeader);
        assert.equals('還沒到手（1）', model.lockedHeader);
    });

    suite.test('名稱與說明依語系取值，四語系都能拿到對應文字', () => {
        for (const locale of PANEL_LANGS) {
            const model = buildAcademyAchievementPanelModel(input({ locale }));
            const first = list[0];
            assert.equals(first.name[locale], model.locked[0].name, `${first.id} name ${locale}`);
            assert.equals(first.desc[locale], model.locked[0].desc, `${first.id} desc ${locale}`);
        }
    });

    suite.test('語系鍵四語齊備、非空，且 en／ja 不是照抄 zh-TW', () => {
        for (const key of PANEL_KEYS) {
            for (const locale of PANEL_LANGS) {
                const value = PANEL_STRINGS[locale][key];
                assert.isTrue(typeof value === 'string' && value.trim().length > 0, `${locale} ${key}`);
            }
            assert.isTrue(PANEL_STRINGS.en[key] !== PANEL_STRINGS['zh-TW'][key], `en ${key} should be translated`);
            assert.isTrue(PANEL_STRINGS.ja[key] !== PANEL_STRINGS['zh-TW'][key], `ja ${key} should be translated`);
        }
    });

    suite.test('進度格式的佔位符四語保持 {0} 與 {1}', () => {
        for (const locale of PANEL_LANGS) {
            const text = PANEL_STRINGS[locale]['ui.academy.achv.panel.progress'];
            assert.isTrue(text.includes('{0}') && text.includes('{1}'), locale);
        }
    });

    return suite;
}
