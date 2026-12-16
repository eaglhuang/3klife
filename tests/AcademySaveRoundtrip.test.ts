/**
 * AcademySaveRoundtrip — 學府存檔往返測試（PROG-2-12104）
 * 存檔後讀回，資料要和原本完全一樣：出身天賦、五維適性、挑戰詞綴、chronicles 上限、
 * outingBondWriteKeys 上限、onboardingDone。另測兩種舊存檔：缺所有新欄位、超過上限。
 * 只測既有行為；不修產品程式。
 */
import { assert, TestSuite } from './TestRunner';
import {
    GameAcademySaveStore,
    normalizeAcademyRecord,
    type AcademyRecordPort,
    type PersistedAcademyRecord,
} from '../assets/scripts/core/services/GameAcademySaveStore';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_ORIGIN_TALENT_CONFIG, applyOriginTalent } from '../assets/scripts/core/systems/nurture/AcademyOriginTalent';
import { normalizeOnboardingDone } from '../assets/scripts/core/systems/nurture/AcademyOnboardingGuide';
import { createEmptyAcademyBorrowLedger } from '../assets/scripts/core/systems/nurture/AcademyBorrowedSupport';
import { AcademyId, type AcademyChronicle, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';
import caps from '../assets/resources/data/academy-save-caps.json';

const TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as unknown as GameTimeState;

function makePort(): AcademyRecordPort & { record: PersistedAcademyRecord | null } {
    const port = {
        record: null as PersistedAcademyRecord | null,
        getAcademyRecord(): PersistedAcademyRecord | null { return port.record; },
        setAcademyRecord(record: PersistedAcademyRecord | null): void { port.record = record; },
        gameTime: TIME,
    };
    return port as AcademyRecordPort & { record: PersistedAcademyRecord | null };
}

function chron(turn: number, kind: string): AcademyChronicle {
    return { turn, kind, title: `t${turn}`, description: `d${turn}`, highlightScore: 1 } as unknown as AcademyChronicle;
}

/** 帶出身天賦、五維適性、挑戰詞綴的新局快照（出身天賦走真正的 applyOriginTalent 套用） */
function freshWithNewFields(): AcademyStateSnapshot {
    const originId = Object.keys(ACADEMY_ORIGIN_TALENT_CONFIG.origins)[0];
    const base = { str: 30, lea: 30, int: 30, pol: 30, cha: 30 };
    const applied = applyOriginTalent(base, originId);
    const snap = createAcademySnapshot({
        worldSeed: 'w-roundtrip', clanUuid: 'clan-rt', childId: 'child-rt', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: applied.stats,
        childOrigin: originId,
        aptitude: { str: 'S', lea: 'A', int: 'B', pol: 'C', cha: 'D' },
    }, YINGCHUAN_GIMMICK);
    (snap as unknown as Record<string, unknown>).affixIdsSeen = ['affix-a', 'affix-b'];
    return snap;
}

/** 缺所有新欄位的舊版快照：只有很早期的欄位 */
function legacySnapshotNoNewFields(): AcademyStateSnapshot {
    return {
        schemaVersion: 1,
        childId: 'child-old',
        clanUuid: 'clan-old',
        academyId: 'YINGCHUAN',
        prngSeedHex: 'abcdef12',
        currentTurn: 30,
        energy: 70,
        stepIndex: 3,
        stats: { str: 60, lea: 61, int: 62, pol: 63, cha: 64 },
        learnedTactics: [],
        learnedTraits: [],
        chronicles: [chron(1, 'SCHOOL_EVENT')],
        interruptOptions: [],
        graduated: false,
        gimmickStatePayload: {},
    } as unknown as AcademyStateSnapshot;
}

function recordOf(committed: AcademyStateSnapshot, extra: Record<string, unknown> = {}): Record<string, unknown> {
    return { committed, before: null, action: null, acknowledged: true, frozenGameTime: TIME, ...extra };
}

export function createAcademySaveRoundtripSuite(): TestSuite {
    const suite = new TestSuite('AcademySaveRoundtrip (學府存檔往返)');

    suite.test('往返：出身天賦、五維適性、挑戰詞綴寫入後讀回與原本完全一致', () => {
        const original = freshWithNewFields();
        const port = makePort();
        new GameAcademySaveStore(port).write({ committed: original, before: null, action: null, acknowledged: true });
        const back = new GameAcademySaveStore(port).read()!;
        assert.equals(JSON.stringify(original), JSON.stringify(back.committed), '整份快照讀回不變');
        assert.equals(JSON.stringify(original.aptitude), JSON.stringify(back.committed.aptitude), '五維適性不變');
        assert.equals(JSON.stringify(original.affixIdsSeen), JSON.stringify(back.committed.affixIdsSeen), '挑戰詞綴不變');
        assert.equals(original.childOrigin ?? null, back.committed.childOrigin ?? null, '出身血統不變');
        assert.equals(JSON.stringify(original.stats), JSON.stringify(back.committed.stats), '套用出身天賦後的開局五維不變');
    });

    suite.test('往返：chronicles 剛好到上限時不裁切，讀回完全一致', () => {
        const original = freshWithNewFields();
        original.chronicles = Array.from({ length: caps.chroniclesMax }, (_, i) => chron(i, 'SCHOOL_EVENT'));
        const port = makePort();
        new GameAcademySaveStore(port).write({ committed: original, before: null, action: null, acknowledged: true });
        const back = new GameAcademySaveStore(port).read()!;
        assert.equals(caps.chroniclesMax, back.committed.chronicles.length, '上限筆數原樣保留');
        assert.equals(JSON.stringify(original.chronicles), JSON.stringify(back.committed.chronicles), '紀事逐筆相同');
    });

    suite.test('往返：outingBondWriteKeys 剛好到上限時不剪，讀回完全一致', () => {
        const original = freshWithNewFields() as unknown as Record<string, unknown>;
        original.outingBondWriteKeys = Array.from({ length: caps.outingBondWriteKeysMax }, (_, i) => `k${i}`);
        const port = makePort();
        new GameAcademySaveStore(port).write({ committed: original as unknown as AcademyStateSnapshot, before: null, action: null, acknowledged: true });
        const back = new GameAcademySaveStore(port).read()!.committed as unknown as Record<string, unknown>;
        assert.equals(JSON.stringify(original.outingBondWriteKeys), JSON.stringify(back.outingBondWriteKeys), '冪等鍵逐一相同');
    });

    suite.test('往返：onboardingDone 寫入後讀回與原本一致（部分完成）', () => {
        const all = normalizeOnboardingDone(undefined);
        const partial = all.slice(0, 2);
        const port = makePort();
        new GameAcademySaveStore(port).write({ committed: freshWithNewFields(), before: null, action: null, acknowledged: true, onboardingDone: partial });
        const back = new GameAcademySaveStore(port).read()!;
        assert.equals(JSON.stringify(partial), JSON.stringify(back.onboardingDone), '已完成步驟讀回相同');
    });

    suite.test('舊存檔缺所有新欄位：讀入補預設、不丟進度，且讀入兩次結果相同', () => {
        const raw = recordOf(legacySnapshotNoNewFields());
        const once = normalizeAcademyRecord(raw, TIME)!;
        assert.isTrue(once !== null, '舊紀錄不被丟掉');
        assert.equals(undefined, once.committed.aptitude, '五維適性不補假值（讀取端採預設）');
        assert.equals(undefined, once.committed.affixIdsSeen, '挑戰詞綴不補假值');
        assert.equals(undefined, once.committed.outingBondWriteKeys, '冪等鍵不補假值');
        assert.equals(JSON.stringify(normalizeOnboardingDone(undefined)), JSON.stringify(once.onboardingDone), '舊檔缺引導進度 → 全部完成');
        assert.equals(JSON.stringify(createEmptyAcademyBorrowLedger()), JSON.stringify(once.borrowLedger), '舊檔缺借將帳 → 空帳本');
        const twice = normalizeAcademyRecord(JSON.parse(JSON.stringify(once)), TIME)!;
        assert.equals(JSON.stringify(once), JSON.stringify(twice), '第二次讀入結果不變');
    });

    suite.test('舊存檔缺新欄位：正規化後寫入再讀回，與正規化結果完全一致', () => {
        const normalized = normalizeAcademyRecord(recordOf(legacySnapshotNoNewFields()), TIME)!;
        const port = makePort();
        new GameAcademySaveStore(port).write({
            committed: normalized.committed, before: null, action: null, acknowledged: true,
            onboardingDone: normalized.onboardingDone, borrowLedger: normalized.borrowLedger,
        });
        const back = new GameAcademySaveStore(port).read()!;
        assert.equals(JSON.stringify(normalized.committed), JSON.stringify(back.committed), '快照往返相同');
        assert.equals(JSON.stringify(normalized.onboardingDone), JSON.stringify(back.onboardingDone), '引導進度往返相同');
    });

    suite.test('舊存檔超過上限：讀入裁到上限，重要紀事保留，再讀一次不再變動', () => {
        const snap = legacySnapshotNoNewFields() as unknown as Record<string, unknown>;
        const list: unknown[] = [chron(0, 'LINEAGE_BURST'), chron(1, 'GRADUATION')];
        for (let i = 0; i < caps.chroniclesMax + 30; i++) list.push(chron(i + 2, 'SCHOOL_EVENT'));
        snap.chronicles = list;
        snap.outingBondWriteKeys = Array.from({ length: caps.outingBondWriteKeysMax + 40 }, (_, i) => `k${i}`);
        const once = normalizeAcademyRecord(recordOf(snap as unknown as AcademyStateSnapshot), TIME)!;
        assert.equals(caps.chroniclesMax, once.committed.chronicles.length, '紀事裁到上限');
        assert.equals(caps.outingBondWriteKeysMax, once.committed.outingBondWriteKeys!.length, '冪等鍵裁到上限');
        assert.isTrue(once.committed.chronicles.some(c => c.kind === 'GRADUATION'), '重要紀事（結業）保留');
        const twice = normalizeAcademyRecord(JSON.parse(JSON.stringify(once)), TIME)!;
        assert.equals(JSON.stringify(once), JSON.stringify(twice), '再讀一次結果不變');
    });

    return suite;
}
