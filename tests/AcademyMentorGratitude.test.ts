/**
 * AcademyMentorGratitude.test.ts — 學府教官結業師恩純邏輯單元測試（尚未接線）
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_MENTOR_GRATITUDE_CONFIG,
    computeMentorGratitude,
    readMentorGratitude,
    type AcademyMentorGratitudeConfig,
} from '../assets/scripts/core/systems/nurture/AcademyMentorGratitude';
import * as fs from 'fs';
import * as path from 'path';

/** 測試用設定：門檻與上限刻意設小，方便驗邊界 */
const TEST_CONFIG: AcademyMentorGratitudeConfig = {
    schemaVersion: 1,
    eligibleBondMin: 30,
    perMentorBondCap: 100,
    levels: [
        { level: 1, minPoints: 100, bonusPct: 2 },
        { level: 2, minPoints: 200, bonusPct: 4 },
        { level: 3, minPoints: 300, bonusPct: 8 },
    ],
    bonusCapPct: 6,
};

export function createAcademyMentorGratitudeSuite(): TestSuite {
    const suite = new TestSuite('AcademyMentorGratitude (師恩)');

    suite.test('沒有教官時為 0 級、0 加成、無紀錄', () => {
        const r = computeMentorGratitude({}, TEST_CONFIG);
        assert.equals(0, r.level);
        assert.equals(0, r.totalPoints);
        assert.equals(0, r.bonusPct);
        assert.equals(0, r.entries.length);
    });

    suite.test('羈絆低於 eligibleBondMin 不計點數，但仍保留一筆紀錄', () => {
        const r = computeMentorGratitude({ a: 29 }, TEST_CONFIG);
        assert.equals(1, r.entries.length);
        assert.equals(29, r.entries[0].bond);
        assert.equals(0, r.entries[0].counted);
        assert.equals(0, r.totalPoints);
    });

    suite.test('羈絆正好等於 eligibleBondMin 即計入（邊界）', () => {
        const r = computeMentorGratitude({ a: 30 }, TEST_CONFIG);
        assert.equals(30, r.entries[0].counted);
        assert.equals(30, r.totalPoints);
    });

    suite.test('每位教官計入點數以 perMentorBondCap 截斷', () => {
        const r = computeMentorGratitude({ a: 100, b: 100, c: 100 }, TEST_CONFIG);
        assert.equals(100, r.entries[0].counted);
        assert.equals(300, r.totalPoints);
    });

    suite.test('總點數達 minPoints 即升級，未達維持前一級', () => {
        const lv1 = computeMentorGratitude({ a: 60, b: 40 }, TEST_CONFIG);
        assert.equals(100, lv1.totalPoints);
        assert.equals(1, lv1.level);
        assert.equals(2, lv1.bonusPct);

        const lv0 = computeMentorGratitude({ a: 60, b: 39 }, TEST_CONFIG);
        assert.equals(0, lv0.level);
        assert.equals(0, lv0.bonusPct);
    });

    suite.test('點數取達標的最高一級，並依該級加成', () => {
        const lv2 = computeMentorGratitude({ a: 100, b: 100 }, TEST_CONFIG);
        assert.equals(2, lv2.level);
        assert.equals(4, lv2.bonusPct);
    });

    suite.test('傳承加成以 bonusCapPct 封頂', () => {
        const r = computeMentorGratitude({ a: 100, b: 100, c: 100 }, TEST_CONFIG);
        assert.equals(3, r.level);
        assert.equals(6, r.bonusPct);
    });

    suite.test('每位教官一筆，依 mentorId 排序（結果穩定）', () => {
        const r = computeMentorGratitude({ zeta: 50, alpha: 70, mid: 10 }, TEST_CONFIG);
        assert.equals('alpha,mid,zeta', r.entries.map((e) => e.mentorId).join(','));
        assert.equals(3, r.entries.length);
    });

    suite.test('非法羈絆值清理：NaN／無限／負數／字串視為 0，小數無條件捨去，超過 100 夾到 100', () => {
        const dirty = { a: NaN, b: Infinity, c: -50, d: '80' as unknown as number, e: 45.9, f: 500 };
        const r = computeMentorGratitude(dirty, TEST_CONFIG);
        const byId = Object.fromEntries(r.entries.map((e) => [e.mentorId, e.bond]));
        assert.equals(0, byId.a);
        assert.equals(0, byId.b);
        assert.equals(0, byId.c);
        assert.equals(0, byId.d);
        assert.equals(45, byId.e);
        assert.equals(100, byId.f);
    });

    suite.test('純函式：不改動輸入物件，同輸入同輸出', () => {
        const input = { a: 80, b: 35 };
        const snapshot = JSON.stringify(input);
        const first = computeMentorGratitude(input, TEST_CONFIG);
        const second = computeMentorGratitude(input, TEST_CONFIG);
        assert.equals(snapshot, JSON.stringify(input));
        assert.equals(JSON.stringify(first), JSON.stringify(second));
    });

    suite.test('結果可 JSON 序列化並還原（存檔往返）', () => {
        const r = computeMentorGratitude({ a: 100, b: 60, c: 10 }, TEST_CONFIG);
        const restored = readMentorGratitude(JSON.parse(JSON.stringify(r)));
        assert.equals(JSON.stringify(r), JSON.stringify(restored));
    });

    suite.test('readMentorGratitude：舊存檔缺欄位或格式壞掉回傳 null 而不拋錯', () => {
        assert.isTrue(readMentorGratitude(undefined) === null);
        assert.isTrue(readMentorGratitude(null) === null);
        assert.isTrue(readMentorGratitude('bad') === null);
        assert.isTrue(readMentorGratitude({ level: 1 }) === null);
        assert.isTrue(readMentorGratitude({ entries: [{ bond: 50 }] }) === null);
    });

    suite.test('readMentorGratitude：髒資料夾回設定範圍內的等級與加成', () => {
        const restored = readMentorGratitude({
            level: 99,
            totalPoints: -5,
            bonusPct: 500,
            entries: [{ mentorId: 'a', bond: 999, counted: 999 }],
        });
        assert.isTrue(restored !== null);
        assert.equals(0, restored!.totalPoints);
        assert.equals(ACADEMY_MENTOR_GRATITUDE_CONFIG.bonusCapPct, restored!.bonusPct);
        assert.equals(100, restored!.entries[0].bond);
        assert.equals(100, restored!.entries[0].counted);
        assert.isTrue(restored!.level <= 3);
    });

    suite.test('academy-mentor-gratitude.json 設定可讀且與程式載入一致', () => {
        const filePath = path.resolve(__dirname, '../assets/resources/data/academy-mentor-gratitude.json');
        const loaded = JSON.parse(fs.readFileSync(filePath, 'utf8')) as AcademyMentorGratitudeConfig;
        assert.equals(JSON.stringify(loaded), JSON.stringify(ACADEMY_MENTOR_GRATITUDE_CONFIG));
        assert.isTrue(loaded.bonusCapPct >= 0);
        assert.isTrue(loaded.levels.length > 0);
    });

    return suite;
}
