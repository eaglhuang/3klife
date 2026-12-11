/**
 * AcademyLineageEntryView.test.ts — 結業後傳承入口純模型：開蒙狀態、因子寫回狀態、家學奧義啟用、入口可否、文案 key 四語系齊全。
 */
import { assert, TestSuite } from './TestRunner';
import { buildAcademyLineageEntryViewModel } from '../assets/scripts/core/systems/nurture/AcademyLineageEntryView';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { SHARED_BASE_SAVE_KEYS, type LineageSaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import type { ISaveSlicePort } from '../assets/scripts/core/shared-base/SharedBasePorts';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';

function graduatedSnap(graduated: boolean): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 300, lea: 260, int: 420, pol: 180, cha: 90 },
    });
    s.graduated = graduated;
    s.currentTurn = graduated ? 36 : 20;
    return s;
}

function sliceOf(lineage: Partial<LineageSaveSlice>): ISaveSlicePort {
    return {
        read: <T,>(key: string): T | undefined => (key === SHARED_BASE_SAVE_KEYS.lineage ? (lineage as unknown as T) : undefined),
        write: () => ({ ok: true } as never),
    } as unknown as ISaveSlicePort;
}

const LANGS: Array<[string, Record<string, unknown>]> = [
    ['zh-TW', zhTW as Record<string, unknown>],
    ['zh-CN', zhCN as Record<string, unknown>],
    ['en', en as Record<string, unknown>],
    ['ja', ja as Record<string, unknown>],
];

export function createAcademyLineageEntryViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyLineageEntryView (結業後傳承入口純模型)');

    suite.test('入口：未結業時整個入口不可點，開蒙與奧義按鈕也都鎖住', () => {
        const view = buildAcademyLineageEntryViewModel(graduatedSnap(false), sliceOf({}));
        assert.isFalse(view.graduated);
        assert.isFalse(view.enterEnabled);
        assert.equals('locked', view.kaimeng.state);
        assert.isFalse(view.kaimeng.enabled);
        assert.isFalse(view.factors.enabled);
        assert.isFalse(view.familyArt.enabled);
    });

    suite.test('開蒙：結業後尚未開蒙為 ready 可點；已有開蒙紀錄為 done 不可點並帶學年', () => {
        const snap = graduatedSnap(true);
        const ready = buildAcademyLineageEntryViewModel(snap, sliceOf({}));
        assert.isTrue(ready.enterEnabled);
        assert.equals('ready', ready.kaimeng.state);
        assert.isTrue(ready.kaimeng.enabled);

        const done = buildAcademyLineageEntryViewModel(snap, sliceOf({
            kaimeng: { k: { childId: 'k', year: 2, mentorAId: 'a', mentorBId: 'b', chosenMentorId: 'a', chosenSide: 'A', policy: 'steady', chosenShimenId: null } },
        } as Partial<LineageSaveSlice>));
        assert.equals('done', done.kaimeng.state);
        assert.equals(2, done.kaimeng.year as number);
        assert.isFalse(done.kaimeng.enabled);
    });

    suite.test('因子：沒有因子為 none 不可寫回；結業抽出未寫回為 rolled 可寫回；寫回後為 written 不可點', () => {
        const snap = graduatedSnap(true);
        snap.graduatedFactors = [{ color: 'blue', key: 'int', stars: 3 }, { color: 'green', key: 'tactic-x', stars: 1 }];
        const rolled = buildAcademyLineageEntryViewModel(snap, sliceOf({}));
        assert.equals('rolled', rolled.factors.state);
        assert.equals(2, rolled.factors.count);
        assert.isTrue(rolled.factors.enabled);
        const written = buildAcademyLineageEntryViewModel(snap, sliceOf({}), { factorsWritten: true });
        assert.equals('written', written.factors.state);
        assert.isFalse(written.factors.enabled);

        const none = buildAcademyLineageEntryViewModel(graduatedSnap(true), sliceOf({}));
        assert.equals('none', none.factors.state);
        assert.isFalse(none.factors.enabled);
    });

    suite.test('家學奧義：沒有紀錄為 none；已繼承未啟用為 inherited 可點；已啟用為 active 不可點', () => {
        const snap = graduatedSnap(true);
        const none = buildAcademyLineageEntryViewModel(snap, sliceOf({}));
        assert.equals('none', none.familyArt.state);
        assert.isTrue(none.familyArt.artId === null);

        const inherited = buildAcademyLineageEntryViewModel(snap, sliceOf({
            familyArt: { k: { childId: 'k', artId: 'art-1', tier: 1, fromParentIds: ['p'], grantedYear: 1, activated: false } },
        } as unknown as Partial<LineageSaveSlice>));
        assert.equals('inherited', inherited.familyArt.state);
        assert.equals('art-1', inherited.familyArt.artId as string);
        assert.isTrue(inherited.familyArt.enabled);

        const active = buildAcademyLineageEntryViewModel(snap, sliceOf({
            familyArt: { k: { childId: 'k', artId: 'art-1', tier: 1, fromParentIds: ['p'], grantedYear: 1, activated: true } },
        } as unknown as Partial<LineageSaveSlice>));
        assert.equals('active', active.familyArt.state);
        assert.isFalse(active.familyArt.enabled);
    });

    suite.test('文案 key 在 zh-TW、zh-CN、en、ja 四語系都有值', () => {
        const keys = [
            'ui.academy.lineageentry.title',
            'ui.academy.lineageentry.btn.enter',
            'ui.academy.lineageentry.kaimeng.locked',
            'ui.academy.lineageentry.kaimeng.ready',
            'ui.academy.lineageentry.kaimeng.done',
            'ui.academy.lineageentry.factor.none',
            'ui.academy.lineageentry.factor.rolled',
            'ui.academy.lineageentry.factor.written',
            'ui.academy.lineageentry.familyArt.none',
            'ui.academy.lineageentry.familyArt.inherited',
            'ui.academy.lineageentry.familyArt.active',
        ];
        for (const [lang, table] of LANGS) {
            for (const k of keys) {
                assert.isTrue(typeof table[k] === 'string' && (table[k] as string).length > 0, `${lang} 缺 ${k}`);
            }
        }
    });

    return suite;
}
