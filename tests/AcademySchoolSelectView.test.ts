/**
 * AcademySchoolSelectView — 學府選擇畫面（列表、反灰、缺口文字、點選回呼、四語系文案）
 *
 * 涵蓋：五所學府順序與 ACADEMY_SCHOOL_UNLOCK_ORDER 一致、未開放反灰且列出還差條件、
 * 已開放可點、點選只回呼 onSelect(academyId)、未開放不回呼、不改進度、
 * 文案 fallback 與四語系鍵齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SCHOOL_SELECT_FALLBACK_ZH_TW,
    ACADEMY_SCHOOL_SELECT_SLUGS,
    academySchoolSelectRows,
    buildAcademySchoolSelectModel,
    pickAcademySchool,
} from '../assets/scripts/ui/core/AcademySchoolSelectView';
import { ACADEMY_SCHOOL_UNLOCK_ORDER } from '../assets/scripts/core/systems/nurture/AcademySchoolUnlock';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const I18N = path.resolve(__dirname, '../assets/resources/i18n');
const LOCALES = ['zh-TW.json', 'zh-CN.json', 'en.json', 'ja.json'];
const NEW_KEYS = ['status.open', 'status.locked', 'gap.year', 'gap.fame', 'gap.graduated', 'gapSep'].map(
    (k) => `ui.academy.schoolselect.${k}`,
);

/** 查不到鍵時原樣回傳，讓 view 走 fallback 表 */
const identity = (key: string): string => key;

function loadLocale(file: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(I18N, file), 'utf8')) as Record<string, string>;
}

/** 全部學府都還沒達成的進度 */
const ZERO = { year: 0, fame: 0, graduatedCount: 0 };
/** 全部條件都達成的進度 */
const ALL_OK = { year: 99, fame: 99999, graduatedCount: 99 };

export function createAcademySchoolSelectViewSuite(): TestSuite {
    const suite = new TestSuite('AcademySchoolSelectView (學府選擇畫面)');

    suite.test('五所學府依開放判定順序列出，名稱來自 flow 名稱鍵', () => {
        const rows = academySchoolSelectRows(buildAcademySchoolSelectModel(ZERO), identity);
        assert.equals(5, rows.length, '應列五所');
        assert.equals(
            ACADEMY_SCHOOL_UNLOCK_ORDER.join(','),
            rows.map((r) => r.academyId).join(','),
            '順序應與 ACADEMY_SCHOOL_UNLOCK_ORDER 一致',
        );
        assert.equals('潁川書院', rows[0].name, '潁川名稱 fallback');
        assert.equals('隆中草廬', rows[4].name, '隆中名稱 fallback');
    });

    suite.test('未開放的學府反灰、不可點，並列出還差的條件', () => {
        const rows = academySchoolSelectRows(buildAcademySchoolSelectModel(ZERO), identity);
        const yingchuan = rows.find((r) => r.academyId === AcademyId.YINGCHUAN)!;
        assert.isTrue(yingchuan.enabled && !yingchuan.grayed, '潁川第一年即開放');
        assert.equals('', yingchuan.reasonText, '已開放不列缺口');

        const youzhou = rows.find((r) => r.academyId === AcademyId.YOUZHOU)!;
        assert.isTrue(!youzhou.enabled && youzhou.grayed, '幽州未開放應反灰且不可點');
        assert.isTrue(youzhou.reasonText.includes('2'), '缺口應含需要的年份 2');
        assert.isTrue(youzhou.reasonText.includes('100'), '缺口應含名聲 100');
        assert.isTrue(youzhou.reasonText.includes('1'), '缺口應含結業屆數');
    });

    suite.test('缺口數字是實際差距（shortBy），達成後缺口消失', () => {
        const partial = { year: 2, fame: 40, graduatedCount: 1 };
        const rows = academySchoolSelectRows(buildAcademySchoolSelectModel(partial), identity);
        const youzhou = rows.find((r) => r.academyId === AcademyId.YOUZHOU)!;
        assert.isTrue(!youzhou.enabled, '年與屆數達標、名聲 40 < 100 仍未開放時應為未開放');
        assert.isTrue(youzhou.reasonText.includes('60'), '名聲還差 60');
        assert.isTrue(!youzhou.reasonText.includes('還差 0'), '不應出現差 0 的條件');

        const allOpen = academySchoolSelectRows(buildAcademySchoolSelectModel(ALL_OK), identity);
        assert.isTrue(allOpen.every((r) => r.enabled && !r.grayed), '全達成時五所皆可點');
        assert.isTrue(allOpen.every((r) => r.reasonText === ''), '全達成時無缺口文字');
    });

    suite.test('點選已開放學府只回呼一次 onSelect(academyId)', () => {
        const model = buildAcademySchoolSelectModel(ZERO);
        const picked: AcademyId[] = [];
        const ok = pickAcademySchool(model, AcademyId.YINGCHUAN, (id) => picked.push(id));
        assert.isTrue(ok, '已開放應回傳 true');
        assert.equals(1, picked.length, '應只回呼一次');
        assert.equals(AcademyId.YINGCHUAN, picked[0], '回呼帶學府 id');
    });

    suite.test('點選未開放或不存在的學府不回呼', () => {
        const model = buildAcademySchoolSelectModel(ZERO);
        let calls = 0;
        const onSelect = (): void => { calls++; };
        assert.isTrue(!pickAcademySchool(model, AcademyId.LONGZHONG, onSelect), '未開放回傳 false');
        assert.isTrue(!pickAcademySchool([], AcademyId.YINGCHUAN, onSelect), '空清單回傳 false');
        assert.equals(0, calls, '未開放不應回呼');
    });

    suite.test('建立與點選不修改傳入的進度物件', () => {
        const progress = { year: 1, fame: 10, graduatedCount: 0 };
        const snapshot = JSON.stringify(progress);
        const model = buildAcademySchoolSelectModel(progress);
        academySchoolSelectRows(model, identity);
        pickAcademySchool(model, AcademyId.YINGCHUAN, () => undefined);
        assert.equals(snapshot, JSON.stringify(progress), '進度不應被改');
    });

    suite.test('查不到語系鍵時使用繁中 fallback 文字', () => {
        const rows = academySchoolSelectRows(buildAcademySchoolSelectModel(ZERO), identity);
        const longzhong = rows[4];
        assert.isTrue(longzhong.statusText === '未開放', '狀態字走 fallback');
        assert.isTrue(longzhong.reasonText.includes('需已結業 4 屆'), '缺口走 fallback 格式');
    });

    suite.test('每所學府都有 slug 與 flow 名稱鍵，fallback 表涵蓋五所', () => {
        for (const id of ACADEMY_SCHOOL_UNLOCK_ORDER) {
            const slug = ACADEMY_SCHOOL_SELECT_SLUGS[id];
            assert.isTrue(!!slug, `${id} 缺 slug`);
            assert.isTrue(
                `ui.academy.flow.name.${slug}` in ACADEMY_SCHOOL_SELECT_FALLBACK_ZH_TW,
                `${id} fallback 缺名稱`,
            );
        }
    });

    suite.test('邊界：條件剛好達標即開放；差一點仍反灰並顯示差額 1', () => {
        const exact = academySchoolSelectRows(
            buildAcademySchoolSelectModel({ year: 2, fame: 100, graduatedCount: 1 }),
            identity,
        ).find((r) => r.academyId === AcademyId.YOUZHOU)!;
        assert.isTrue(exact.enabled && !exact.grayed, '剛好達標可點');
        assert.equals('', exact.reasonText, '無缺口');

        const oneShort = academySchoolSelectRows(
            buildAcademySchoolSelectModel({ year: 2, fame: 99, graduatedCount: 1 }),
            identity,
        ).find((r) => r.academyId === AcademyId.YOUZHOU)!;
        assert.isTrue(!oneShort.enabled && oneShort.grayed, '差 1 點名聲仍反灰');
        assert.isTrue(oneShort.reasonText.includes('還差 1'), '差額顯示 1');
    });

    suite.test('邊界：全部未開放（只有第一所開放）時，點未開放的學府一律不回呼', () => {
        const model = buildAcademySchoolSelectModel(ZERO);
        const rows = academySchoolSelectRows(model, identity);
        assert.equals(1, rows.filter((r) => r.enabled).length, '只有潁川可點');
        let calls = 0;
        for (const id of ACADEMY_SCHOOL_UNLOCK_ORDER.slice(1)) {
            assert.isTrue(!pickAcademySchool(model, id, () => { calls++; }), `${id} 未開放不可選`);
        }
        assert.equals(0, calls, '未開放學府無回呼');
    });

    suite.test('邊界：空的學府模型不產生列，點選也無效', () => {
        assert.equals(0, academySchoolSelectRows([], identity).length, '沒有列');
        let calls = 0;
        assert.isTrue(!pickAcademySchool([], AcademyId.YINGCHUAN, () => { calls++; }), '空模型點選無效');
        assert.equals(0, calls, '無回呼');
    });

    suite.test('邊界：文字超長時原樣帶入列資料，不丟錯', () => {
        const long = 'L'.repeat(400);
        const rows = academySchoolSelectRows(buildAcademySchoolSelectModel(ZERO), () => long);
        assert.equals(long, rows[0].name, '超長學府名稱完整');
        assert.equals(long, rows[1].statusText, '超長狀態字完整');
        assert.isTrue(rows[1].reasonText.length >= 400, '超長缺口文字完整');
    });

    suite.test('連點兩次：每次點選都是同一份模型的獨立判定（無狀態，防重入由呼叫端負責）', () => {
        const model = buildAcademySchoolSelectModel(ZERO);
        const picked: AcademyId[] = [];
        const onSelect = (id: AcademyId): void => { picked.push(id); };
        assert.isTrue(pickAcademySchool(model, AcademyId.YINGCHUAN, onSelect), '第一次成立');
        assert.isTrue(pickAcademySchool(model, AcademyId.YINGCHUAN, onSelect), '同一模型再點仍回呼（由呼叫端換新模型或加鎖）');
        assert.equals(2, picked.length, '兩次皆回呼');
        assert.equals(AcademyId.YINGCHUAN, picked[1], '第二次回呼同一學府');
    });

    suite.test('四語系都有學府選擇畫面的新文案鍵，且與 zh-TW 鍵集合一致', () => {
        const base = loadLocale('zh-TW.json');
        for (const file of LOCALES) {
            const locale = loadLocale(file);
            for (const key of NEW_KEYS) {
                assert.isTrue(typeof locale[key] === 'string' && locale[key].length > 0, `${file} 缺 ${key}`);
            }
            const baseKeys = Object.keys(base).filter((k) => k.startsWith('ui.academy.schoolselect.')).sort();
            const keys = Object.keys(locale).filter((k) => k.startsWith('ui.academy.schoolselect.')).sort();
            assert.equals(baseKeys.join(','), keys.join(','), `${file} schoolselect 鍵集合與 zh-TW 不一致`);
        }
    });

    suite.test('四語系的 flow 學府名稱鍵都存在', () => {
        for (const file of LOCALES) {
            const locale = loadLocale(file);
            for (const slug of Object.values(ACADEMY_SCHOOL_SELECT_SLUGS)) {
                assert.isTrue(`ui.academy.flow.name.${slug}` in locale, `${file} 缺 flow 名稱 ${slug}`);
            }
        }
    });

    return suite;
}
