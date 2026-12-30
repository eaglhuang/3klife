/**
 * AcademyCohortCarryover.test.ts — 學府屆次傳承（ngplus 方案一）純邏輯單元測試（flag 預設關、未接線）
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_COHORT_CARRYOVER_CONFIG,
    applyCarryoverAtEnroll,
    computeCohortCarryover,
    isCohortCarryoverEnabled,
    readLastGraduate,
    type AcademyCohortCarryoverConfig,
    type AcademyLastGraduate,
} from '../assets/scripts/core/systems/nurture/AcademyCohortCarryover';
import * as fs from 'fs';
import * as path from 'path';

const ON: AcademyCohortCarryoverConfig = { ...ACADEMY_COHORT_CARRYOVER_CONFIG, enabled: true };
const prevS: AcademyLastGraduate = { titleId: 'gtitle.yingchuan.S', grade: 'S', mentorGratitudeLevel: 3, topMentorId: 'm1' };

export function createAcademyCohortCarryoverSuite(): TestSuite {
    const suite = new TestSuite('AcademyCohortCarryover (屆次傳承)');

    suite.test('feature flag 預設關閉，關閉時一律空加成', () => {
        assert.isFalse(isCohortCarryoverEnabled());
        const c = computeCohortCarryover(prevS);
        assert.equals(0, c.freeBuyTickets);
        assert.equals(0, c.startMood);
        assert.isTrue(c.mentorBond === null);
        assert.isTrue(c.sourceTitleId === null);
    });

    suite.test('開啟後 S 評級＋3 級師恩：羈絆加成優先，購買券次之（兩格上限）', () => {
        const c = computeCohortCarryover(prevS, ON);
        assert.equals(15, c.mentorBond!.bond);
        assert.equals('m1', c.mentorBond!.mentorId);
        assert.equals(1, c.freeBuyTickets);
        assert.equals(0, c.startMood);
        assert.equals('gtitle.yingchuan.S', c.sourceTitleId);
    });

    suite.test('格數上限 1：只留優先序最高的羈絆加成', () => {
        const c = computeCohortCarryover(prevS, { ...ON, maxCarryoverSlots: 1 });
        assert.isTrue(c.mentorBond !== null);
        assert.equals(0, c.freeBuyTickets);
    });

    suite.test('A 評級給初始心情；無師恩無加成羈絆', () => {
        const c = computeCohortCarryover({ titleId: 'gtitle.youzhou.A', grade: 'A', mentorGratitudeLevel: 0, topMentorId: null }, ON);
        assert.equals(1, c.startMood);
        assert.isTrue(c.mentorBond === null);
    });

    suite.test('沒有前一屆、評級不認得：空加成', () => {
        assert.isTrue(computeCohortCarryover(null, ON).sourceTitleId === null);
        const c = computeCohortCarryover({ titleId: 'x', grade: 'Z', mentorGratitudeLevel: 0, topMentorId: null }, ON);
        assert.isTrue(c.sourceTitleId === null);
    });

    suite.test('只看上一屆：同輸入同輸出，不改輸入', () => {
        const frozen = Object.freeze({ ...prevS });
        assert.equals(JSON.stringify(computeCohortCarryover(frozen, ON)), JSON.stringify(computeCohortCarryover(frozen, ON)));
    });

    suite.test('applyCarryoverAtEnroll：疊加並封頂，不改輸入', () => {
        const state = { mood: 3, freeBuyTickets: 0, mentorBonds: { m1: 95 } };
        const next = applyCarryoverAtEnroll(state, computeCohortCarryover(prevS, ON), ON);
        assert.equals(100, next.mentorBonds.m1);
        assert.equals(1, next.freeBuyTickets);
        assert.equals(3, next.mood);
        assert.equals(95, state.mentorBonds.m1);
    });

    suite.test('applyCarryoverAtEnroll：空加成不變動', () => {
        const state = { mood: 3, freeBuyTickets: 2, mentorBonds: { a: 10 } };
        const next = applyCarryoverAtEnroll(state, computeCohortCarryover(null, ON), ON);
        assert.equals(JSON.stringify(state), JSON.stringify(next));
    });

    suite.test('readLastGraduate：舊檔缺欄位與髒資料回 null 或夾回範圍', () => {
        assert.isTrue(readLastGraduate(undefined) === null);
        assert.isTrue(readLastGraduate({ titleId: 'a' }) === null);
        const r = readLastGraduate({ titleId: 'a', grade: 'S', mentorGratitudeLevel: -9, topMentorId: 5 });
        assert.equals(0, r!.mentorGratitudeLevel);
        assert.isTrue(r!.topMentorId === null);
    });

    suite.test('academy-cohort-carryover.json 可讀、與程式一致、預設關', () => {
        const filePath = path.resolve(__dirname, '../assets/resources/data/academy-cohort-carryover.json');
        const loaded = JSON.parse(fs.readFileSync(filePath, 'utf8')) as AcademyCohortCarryoverConfig;
        assert.equals(JSON.stringify(loaded), JSON.stringify(ACADEMY_COHORT_CARRYOVER_CONFIG));
        assert.isFalse(loaded.enabled);
        assert.isTrue(loaded.maxCarryoverSlots >= 0);
    });

    return suite;
}
