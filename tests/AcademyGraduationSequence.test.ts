/**
 * AcademyGraduationSequence.test.ts — 結業畫面串接器（PROG-2-11605）
 *
 * 涵蓋：典禮 → 成績單 → 因子抽取 → 天賦覺醒 → 傳承入口 依序推進、沒有因子／沒覺醒時略過該段、
 * 按鈕只回呼不改資料、未結業不開場，以及結業畫面（AcademyGraduationController）的串接入口。
 */
import { assert, TestSuite } from './TestRunner';
import {
    GRADUATION_STAGE_SCREEN_IDS,
    createGraduationSequence,
    createGraduationSequenceFromResult,
    type GraduationSequenceHandlers,
} from '../assets/scripts/ui/core/AcademyGraduationSequence';
import { AcademyGraduationController } from '../assets/scripts/ui/core/AcademyGraduationController';
import { settleAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { SHARED_BASE_SAVE_KEYS, type LineageSaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import type { ISaveSlicePort } from '../assets/scripts/core/shared-base/SharedBasePorts';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { AcademyGraduationResult } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import type { AcademyFactorRecord } from '../assets/scripts/core/systems/nurture/AcademyGraduationFactors';

function kid(): GeneralConfig {
    return { id: 'k', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [] } as unknown as GeneralConfig;
}
function snap(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'gw', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 150, lea: 150, int: 150, pol: 150, cha: 150 },
    });
}
function slice(lineage: Partial<LineageSaveSlice> = {}): ISaveSlicePort {
    return {
        read: <T,>(key: string): T | undefined => (key === SHARED_BASE_SAVE_KEYS.lineage ? (lineage as unknown as T) : undefined),
        write: () => ({ ok: true } as never),
    } as unknown as ISaveSlicePort;
}
const FACTORS: AcademyFactorRecord[] = [{ color: 'blue', key: 'str', stars: 4 }, { color: 'red', key: 'life', stars: 2 }];
const EFFECT = { turn: 20, stat: 'int' as const, statDelta: 8, skillPoints: 6, trainGainPct: 120 };

function settledSnapshot(opts: { factors?: AcademyFactorRecord[]; awakened?: boolean; graduated?: boolean } = {}): AcademyStateSnapshot {
    const s = settleAcademyGraduation(kid(), snap(), { year: 1, prayerMentors: [] });
    return {
        ...s.snapshot,
        graduated: opts.graduated ?? true,
        graduatedFactors: opts.factors ?? FACTORS,
        ...(opts.awakened ? { talentAwaken: { awakened: true, awakenings: 1, level: 2 }, talentAwakenEffect: EFFECT } : {}),
    } as AcademyStateSnapshot;
}

function make(opts: Parameters<typeof settledSnapshot>[0] = {}, extra: Partial<GraduationSequenceHandlers> = {}) {
    const calls: string[] = [];
    const handlers: GraduationSequenceHandlers = {
        onKeepReportCard: () => calls.push('keep'),
        onWriteFactors: () => calls.push('factors'),
        onKaimeng: () => calls.push('kaimeng'),
        onActivateFamilyArt: () => calls.push('art'),
        onEnterLineage: () => calls.push('enter'),
        onFinish: () => calls.push('finish'),
        ...extra,
    };
    const seq = createGraduationSequence({
        generalName: '少主',
        snapshot: settledSnapshot(opts),
        settle: settleAcademyGraduation(kid(), snap(), { year: 1, prayerMentors: [] }),
        saveSlice: slice(),
        lookup: (k) => k,
    }, handlers);
    return { seq, calls };
}

export function createAcademyGraduationSequenceSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationSequence (結業畫面串接器)');

    suite.test('順序：典禮、成績單、因子抽取、天賦覺醒、傳承入口，每段對應 ui-spec screen id', () => {
        const { seq } = make({ awakened: true });
        assert.equals('ceremony,reportCard,factorDraw,talentAwaken,lineageEntry', seq.stages.join(','));
        assert.equals('academy-ceremony-screen', GRADUATION_STAGE_SCREEN_IDS.ceremony);
        assert.equals('academy-reportcard-screen', GRADUATION_STAGE_SCREEN_IDS.reportCard);
        assert.equals('academy-factordraw-screen', GRADUATION_STAGE_SCREEN_IDS.factorDraw);
        assert.equals('academy-talentawaken-screen', GRADUATION_STAGE_SCREEN_IDS.talentAwaken);
        assert.equals('academy-lineageentry-screen', GRADUATION_STAGE_SCREEN_IDS.lineageEntry);
        assert.equals('ceremony', seq.stage);
        assert.equals('academy-ceremony-screen', seq.screenId);
        assert.isFalse(seq.finished);
    });

    suite.test('略過：沒有因子略過因子抽取，沒覺醒略過天賦覺醒', () => {
        assert.equals('ceremony,reportCard,factorDraw,lineageEntry', make({ awakened: false }).seq.stages.join(','));
        assert.equals('ceremony,reportCard,talentAwaken,lineageEntry', make({ awakened: true, factors: [] }).seq.stages.join(','));
        assert.equals('ceremony,reportCard,lineageEntry', make({ awakened: false, factors: [] }).seq.stages.join(','));
    });

    suite.test('走完整條：典禮三段 → 收下成績單 → 因子三步 → 天賦覺醒 → 傳承入口 → 關閉', () => {
        const { seq, calls } = make({ awakened: true });
        for (let i = 0; i < 3; i++) assert.isTrue(seq.tap('ceremonyNext'), `典禮第 ${i + 1} 段`);
        assert.equals('reportCard', seq.stage);
        assert.isTrue(seq.tap('reportKeep'));
        assert.isFalse(seq.tap('reportKeep'), '收下後不再回呼');
        assert.isTrue(seq.tap('reportNext'));
        assert.equals('factorDraw', seq.stage);
        for (let i = 0; i < 3; i++) assert.isTrue(seq.tap('factorNext'), `因子第 ${i + 1} 步`);
        assert.equals('talentAwaken', seq.stage);
        assert.isTrue(seq.tap('awakenNext'));
        assert.equals('lineageEntry', seq.stage);
        assert.isFalse(seq.finished);
        assert.isTrue(seq.tap('lineageKaimengBtn'));
        assert.isTrue(seq.tap('lineageFactorBtn'));
        assert.isTrue(seq.tap('lineageEnter'));
        assert.isTrue(seq.tap('lineageClose'));
        assert.isTrue(seq.finished);
        assert.equals(null, seq.stage);
        assert.isFalse(seq.tap('lineageClose'), '結束後不再回應');
        assert.equals('keep,kaimeng,factors,enter,finish', calls.join(','));
    });

    suite.test('view：目前這一段的畫面狀態；結束後為 null；按鈕 id 不屬於目前這一段時不回應', () => {
        const { seq } = make({ awakened: false });
        const v = seq.view();
        assert.isTrue(v !== null && 'ceremonyTitle' in v.texts);
        assert.isFalse(seq.tap('factorNext'), '現在是典禮，不吃因子鈕');
        for (let i = 0; i < 3; i++) seq.tap('ceremonyNext');
        const report = seq.view();
        assert.isTrue(report !== null && 'reportGrade' in report.texts);
    });

    suite.test('典禮在最後一段才進成績單；沒有結算資料時典禮只有總覽，一下就過', () => {
        const calls: string[] = [];
        const seq = createGraduationSequence({
            snapshot: settledSnapshot({ factors: [] }), settle: null, saveSlice: slice(), lookup: (k) => k,
        }, { onFinish: () => calls.push('finish') });
        assert.equals('ceremony', seq.stage);
        assert.isTrue(seq.tap('ceremonyNext'));
        assert.equals('reportCard', seq.stage);
    });

    suite.test('未結業不開場：沒有任何段、直接視為結束', () => {
        const { seq } = make({ graduated: false });
        assert.equals(0, seq.stages.length);
        assert.isTrue(seq.finished);
        assert.equals(null, seq.view());
    });

    suite.test('傳承入口顯示因子能否傳承（3 星以上藍紅才可）並帶出開蒙狀態', () => {
        const { seq } = make({ awakened: false });
        for (let i = 0; i < 3; i++) seq.tap('ceremonyNext');
        seq.tap('reportNext');
        for (let i = 0; i < 3; i++) seq.tap('factorNext');
        assert.equals('lineageEntry', seq.stage);
        const v = seq.view();
        assert.isTrue(v !== null);
        assert.isTrue(v!.enabled.lineageKaimengBtn, '結業後可開蒙');
        assert.isTrue(v!.texts.lineageFactorLine0.length > 0);
    });

    suite.test('createGraduationSequenceFromResult：由結業結果（帶結算快照）組出串接器；舊存檔沒有結算快照仍可走', () => {
        const before = snap();
        const s = settleAcademyGraduation(kid(), before, { year: 1, prayerMentors: [] });
        const result = { general: kid(), grade: s.rating.grade, statTotal: 0, newTactics: [], traits: [], snapshot: s.snapshot, steps: s.steps };
        const env = { saveSlice: slice(), lookup: (k: string) => k, generalName: '少主' };
        const seq = createGraduationSequenceFromResult(result, before, env, {});
        assert.isTrue(seq.stages.indexOf('ceremony') === 0);
        assert.isTrue(seq.stages.length >= 3);
        const old = createGraduationSequenceFromResult(
            { general: kid(), grade: 'B', statTotal: 0, newTactics: [], traits: [] },
            { ...before, graduated: true }, env, {},
        );
        assert.equals('ceremony', old.stage);
    });

    suite.test('結業畫面串接入口：show 成功才呼叫 onSequence，結業失敗不呼叫', async () => {
        const host = { node: { active: true }, binder: { setTexts: () => undefined, setActives: () => undefined } };
        const result: AcademyGraduationResult = { general: kid(), grade: 'A', statTotal: 700, newTactics: [], traits: [] };
        const seen: string[] = [];
        const ok = new AcademyGraduationController({
            mountHost: async () => host,
            graduate: async () => result,
            view: () => ({ lookup: (k: string) => k }),
            toast: () => undefined,
            onSequence: (r, s) => { seen.push(`${r.grade}:${s.childId}`); },
        });
        await ok.mount();
        await ok.show('k', { graduated: true, childId: 'k' } as unknown as AcademyStateSnapshot);
        assert.equals('A:k', seen.join(','));
        const fail = new AcademyGraduationController({
            mountHost: async () => host,
            graduate: async () => null,
            view: () => ({}),
            toast: () => undefined,
            onSequence: () => { seen.push('x'); },
        });
        await fail.mount();
        await fail.show('k', { graduated: true, childId: 'k' } as unknown as AcademyStateSnapshot);
        assert.equals('A:k', seen.join(','), '失敗不呼叫');
    });

    return suite;
}
