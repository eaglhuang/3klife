/**
 * AcademySchoolSelectView — 學府選擇畫面（列表、反灰、缺口文字、點選回呼、四語系文案）
 *
 * 涵蓋：全新玩家只有第一所開放、各級門檻前一點與當點、降級時保住已開放、
 * previous 缺口、非法輸入不丟錯、點選只回呼一次、不修改傳入進度、
 * 文案 fallback 與申請檔四語鍵齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SCHOOL_ORDER,
    ACADEMY_SCHOOL_SELECT_FALLBACK_ZH_TW,
    ACADEMY_SCHOOL_SELECT_SLUGS,
    academySchoolSelectRows,
    buildAcademySchoolSelectModel,
    pickAcademySchool,
    type AcademySchoolSelectProgress,
} from '../assets/scripts/ui/core/AcademySchoolSelectView';
import { ACADEMY_OPEN_GATE_CONFIG, type AcademyOpenGateConfig } from '../assets/scripts/core/systems/AcademyOpenGate';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const I18N = path.resolve(__dirname, '../assets/resources/i18n');
const REQUEST = path.resolve(__dirname, '../i18n-requests/PROG-academy-open-gate.json');
const LOCALES = ['zh-TW.json', 'zh-CN.json', 'en.json', 'ja.json'];
const NEW_KEYS = ['gap.reputation', 'gap.cities', 'gap.previous'].map((k) => `ui.academy.schoolselect.${k}`);

/** 查不到鍵時原樣回傳，讓 view 走 fallback 表 */
const identity = (key: string): string => key;

function loadLocale(file: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(I18N, file), 'utf8')) as Record<string, string>;
}

/** 全新玩家：只有第一所可開放 */
const ZERO: AcademySchoolSelectProgress = { reputation: 0, ownedCities: 0, currentLevel: 0 };

/** 在某進度下取出指定學府的畫面列 */
function rowOf(progress: AcademySchoolSelectProgress, id: AcademyId) {
    const rows = academySchoolSelectRows(buildAcademySchoolSelectModel(progress), identity);
    return rows.find((r) => r.academyId === id)!;
}

/** 第 k 級（1 起算）對應的學府 */
const schoolAt = (level: number): AcademyId => ACADEMY_SCHOOL_ORDER[level - 1];

export function createAcademySchoolSelectViewSuite(): TestSuite {
    const suite = new TestSuite('AcademySchoolSelectView (學府選擇畫面)');

    suite.test('五所學府依順序列出，順序與名稱 fallback 正確', () => {
        const rows = academySchoolSelectRows(buildAcademySchoolSelectModel(ZERO), identity);
        assert.equals(5, rows.length, '應列五所');
        assert.equals(ACADEMY_SCHOOL_ORDER.join(','), rows.map((r) => r.academyId).join(','), '順序一致');
        assert.equals(
            [AcademyId.YINGCHUAN, AcademyId.YOUZHOU, AcademyId.JIANGDONG, AcademyId.LUOYANG, AcademyId.LONGZHONG].join(','),
            ACADEMY_SCHOOL_ORDER.join(','),
            'ACADEMY_SCHOOL_ORDER 應為潁川、幽州、江東、洛陽、隆中',
        );
        assert.equals('潁川書院', rows[0].name, '潁川名稱 fallback');
        assert.equals('隆中草廬', rows[4].name, '隆中名稱 fallback');
    });

    suite.test('全新玩家（0 級、聲望 0、0 城）：只有第一所開放', () => {
        const rows = academySchoolSelectRows(buildAcademySchoolSelectModel(ZERO), identity);
        assert.equals(1, rows.filter((r) => r.enabled).length, '只有一所可點');
        assert.isTrue(rows[0].enabled && !rows[0].grayed, '潁川開放');
        assert.equals('', rows[0].reasonText, '已開放不列缺口');
        for (const r of rows.slice(1)) {
            assert.isTrue(!r.enabled && r.grayed, `${r.academyId} 應反灰不可點`);
        }
        assert.equals('學府聲望需達 40（還差 40）', rowOf(ZERO, AcademyId.YOUZHOU).reasonText, '幽州只差聲望');
    });

    suite.test('各級門檻：前一點未開、當點開放（逐級）', () => {
        // 第 2 級：聲望 40、城 0
        assert.isFalse(rowOf({ reputation: 39, ownedCities: 0, currentLevel: 1 }, AcademyId.YOUZHOU).enabled, '第 2 級差 1 點');
        assert.isTrue(rowOf({ reputation: 40, ownedCities: 0, currentLevel: 1 }, AcademyId.YOUZHOU).enabled, '第 2 級當點');
        // 第 3 級：聲望 100、城 2
        assert.isFalse(rowOf({ reputation: 100, ownedCities: 1, currentLevel: 2 }, AcademyId.JIANGDONG).enabled, '第 3 級缺 1 城');
        assert.isFalse(rowOf({ reputation: 99, ownedCities: 2, currentLevel: 2 }, AcademyId.JIANGDONG).enabled, '第 3 級差 1 點');
        assert.isTrue(rowOf({ reputation: 100, ownedCities: 2, currentLevel: 2 }, AcademyId.JIANGDONG).enabled, '第 3 級當點');
        // 第 4 級：聲望 150、城 4
        assert.isFalse(rowOf({ reputation: 150, ownedCities: 3, currentLevel: 3 }, AcademyId.LUOYANG).enabled, '第 4 級缺 1 城');
        assert.isFalse(rowOf({ reputation: 149, ownedCities: 4, currentLevel: 3 }, AcademyId.LUOYANG).enabled, '第 4 級差 1 點');
        assert.isTrue(rowOf({ reputation: 150, ownedCities: 4, currentLevel: 3 }, AcademyId.LUOYANG).enabled, '第 4 級當點');
        // 第 5 級：聲望 200、城 7
        assert.isFalse(rowOf({ reputation: 199, ownedCities: 7, currentLevel: 4 }, AcademyId.LONGZHONG).enabled, '第 5 級差 1 點');
        assert.isFalse(rowOf({ reputation: 200, ownedCities: 6, currentLevel: 4 }, AcademyId.LONGZHONG).enabled, '第 5 級缺 1 城');
        assert.isTrue(rowOf({ reputation: 200, ownedCities: 7, currentLevel: 4 }, AcademyId.LONGZHONG).enabled, '第 5 級當點');
    });

    suite.test('缺口數字為正數差額，只列不足的項目', () => {
        const onlyCities = rowOf({ reputation: 150, ownedCities: 3, currentLevel: 3 }, AcademyId.LUOYANG);
        assert.equals('需擁有 4 座城（還差 1 座）', onlyCities.reasonText, '只缺城時只列城');
        const both = rowOf({ reputation: 0, ownedCities: 0, currentLevel: 4 }, AcademyId.LONGZHONG);
        assert.equals(
            '學府聲望需達 200（還差 200）、需擁有 7 座城（還差 7 座）',
            both.reasonText,
            '兩項都缺時依聲望、城數列出並以頓號分隔',
        );
        assert.isTrue(!both.reasonText.includes('還差 0'), '不應出現差 0 的條件');
    });

    suite.test('聲望與城數下降時，已開放的學府保住（不降級）', () => {
        const dropped = { reputation: 0, ownedCities: 0, currentLevel: 3 };
        assert.isTrue(rowOf(dropped, AcademyId.YINGCHUAN).enabled, '第 1 級保住');
        assert.isTrue(rowOf(dropped, AcademyId.YOUZHOU).enabled, '第 2 級保住');
        assert.isTrue(rowOf(dropped, AcademyId.JIANGDONG).enabled, '第 3 級保住');
        assert.isFalse(rowOf(dropped, AcademyId.LUOYANG).enabled, '第 4 級未達，反灰');
        assert.isFalse(rowOf(dropped, AcademyId.LONGZHONG).enabled, '第 5 級未達，反灰');
    });

    suite.test('previous：兩項門檻都夠、只因前一所未開而鎖住時列 previous', () => {
        // 自訂非單調門檻：第 2 級要聲望 100、第 3 級只要聲望 40。
        // 進度聲望 40、currentLevel 1：第 2 級缺聲望 60；第 3 級門檻已達但前一級未開。
        const config: AcademyOpenGateConfig = {
            maxLevel: 5,
            reputation: [0, 100, 40, 150, 200],
            cities: [0, 0, 0, 0, 0],
        };
        const model = buildAcademySchoolSelectModel({ reputation: 40, ownedCities: 0, currentLevel: 1 }, config);
        const jiangdong = model.find((m) => m.academyId === AcademyId.JIANGDONG)!;
        assert.isFalse(jiangdong.open, '第 3 級應未開放');
        assert.equals(1, jiangdong.gaps.length, '只應列一筆');
        assert.equals('previous', jiangdong.gaps[0].kind, '缺口種類為 previous');
        const youzhou = model.find((m) => m.academyId === AcademyId.YOUZHOU)!;
        assert.equals('reputation', youzhou.gaps[0].kind, '第 2 級仍列聲望缺口');
        assert.equals(60, youzhou.gaps[0].shortBy, '第 2 級差 60');

        const rows = academySchoolSelectRows(model, identity);
        const row = rows.find((r) => r.academyId === AcademyId.JIANGDONG)!;
        assert.equals('需先開放前一所學府', row.reasonText, 'previous 文案');
    });

    suite.test('非法輸入：ok:false 時五所皆未開放、gaps 為空，不丟例外', () => {
        const bad: AcademySchoolSelectProgress[] = [
            { reputation: Number.NaN, ownedCities: 0, currentLevel: 0 },
            { reputation: -1, ownedCities: 0, currentLevel: 0 },
            { reputation: 0, ownedCities: 1.5, currentLevel: 0 },
            { reputation: 0, ownedCities: -2, currentLevel: 0 },
            { reputation: 0, ownedCities: 0, currentLevel: 6 },
            { reputation: 0, ownedCities: 0, currentLevel: -1 },
            { reputation: Number.POSITIVE_INFINITY, ownedCities: 0, currentLevel: 0 },
        ];
        for (const input of bad) {
            let model: ReturnType<typeof buildAcademySchoolSelectModel> = [];
            try {
                model = buildAcademySchoolSelectModel(input);
            } catch (e) {
                assert.isTrue(false, `非法輸入不應丟例外：${JSON.stringify(input)}`);
            }
            assert.equals(5, model.length, '仍列五所');
            assert.isTrue(model.every((m) => !m.open && m.gaps.length === 0), '非法輸入五所皆未開放且無缺口');
            const rows = academySchoolSelectRows(model, identity);
            assert.isTrue(rows.every((r) => !r.enabled && r.reasonText === ''), '畫面列不可點、無缺口文字');
        }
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
        const progress = { reputation: 40, ownedCities: 2, currentLevel: 1 };
        const snapshot = JSON.stringify(progress);
        const model = buildAcademySchoolSelectModel(progress);
        academySchoolSelectRows(model, identity);
        pickAcademySchool(model, AcademyId.YINGCHUAN, () => undefined);
        assert.equals(snapshot, JSON.stringify(progress), '進度不應被改');
    });

    suite.test('查不到語系鍵時使用繁中 fallback 文字', () => {
        const rows = academySchoolSelectRows(buildAcademySchoolSelectModel(ZERO), identity);
        const longzhong = rows[4];
        assert.equals('未開放', longzhong.statusText, '狀態字走 fallback');
        assert.equals(
            '學府聲望需達 200（還差 200）、需擁有 7 座城（還差 7 座）',
            longzhong.reasonText,
            '缺口走 fallback 格式',
        );
    });

    suite.test('fallback 表：新缺口鍵存在，舊的 year／fame／graduated 鍵已移除', () => {
        const fb = ACADEMY_SCHOOL_SELECT_FALLBACK_ZH_TW;
        for (const key of NEW_KEYS) {
            assert.isTrue(typeof fb[key] === 'string' && fb[key].length > 0, `fallback 缺 ${key}`);
        }
        for (const old of ['gap.year', 'gap.fame', 'gap.graduated']) {
            assert.isTrue(!(`ui.academy.schoolselect.${old}` in fb), `fallback 不應保留 ${old}`);
        }
    });

    suite.test('每所學府都有 slug 與 flow 名稱鍵，fallback 表涵蓋五所', () => {
        for (const id of ACADEMY_SCHOOL_ORDER) {
            const slug = ACADEMY_SCHOOL_SELECT_SLUGS[id];
            assert.isTrue(!!slug, `${id} 缺 slug`);
            assert.isTrue(
                `ui.academy.flow.name.${slug}` in ACADEMY_SCHOOL_SELECT_FALLBACK_ZH_TW,
                `${id} fallback 缺名稱`,
            );
        }
    });

    suite.test('申請檔與 fallback 同值：三個新鍵都有（主翻譯檔不改，故對照申請檔）', () => {
        const req = JSON.parse(fs.readFileSync(REQUEST, 'utf8')) as {
            requests: { key: string; zhTW: string }[];
        };
        const byKey = new Map(req.requests.map((r) => [r.key, r]));
        assert.equals(NEW_KEYS.slice().sort().join(','), Array.from(byKey.keys()).sort().join(','), '申請檔鍵集合');
        for (const key of NEW_KEYS) {
            const r = byKey.get(key)!;
            assert.equals(ACADEMY_SCHOOL_SELECT_FALLBACK_ZH_TW[key], r.zhTW, `${key} zhTW 應與 fallback 同值`);
        }
    });

    suite.test('四語系的 flow 學府名稱鍵都存在；既有狀態鍵齊全', () => {
        for (const file of LOCALES) {
            const locale = loadLocale(file);
            for (const slug of Object.values(ACADEMY_SCHOOL_SELECT_SLUGS)) {
                assert.isTrue(`ui.academy.flow.name.${slug}` in locale, `${file} 缺 flow 名稱 ${slug}`);
            }
            for (const key of ['ui.academy.schoolselect.status.open', 'ui.academy.schoolselect.status.locked', 'ui.academy.schoolselect.gapSep']) {
                assert.isTrue(typeof locale[key] === 'string' && locale[key].length > 0, `${file} 缺 ${key}`);
            }
        }
    });

    suite.test('預設門檻表與學府順序長度一致（五級）', () => {
        assert.equals(ACADEMY_SCHOOL_ORDER.length, ACADEMY_OPEN_GATE_CONFIG.maxLevel, '五所對應五級');
    });

    return suite;
}
