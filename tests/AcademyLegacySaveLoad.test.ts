/**
 * AcademyLegacySaveLoad 單元測試（savemig）
 * 舊版學府存檔（缺少後來新增的欄位）讀進新版後：
 * 1. 讀檔不壞：normalizeAcademyRecord 回傳有效紀錄、不丟例外、重跑結果不變（冪等）。
 * 2. 缺少的欄位補上預設值（或維持「缺值＝未發生」的語意）。
 * 只測既有行為；不修產品程式。
 */
import { assert, TestSuite } from './TestRunner';
import { normalizeAcademyRecord, normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import { readMentorGratitude } from '../assets/scripts/core/systems/nurture/AcademyMentorGratitude';
import { normalizeBorrowLedger } from '../assets/scripts/core/systems/FriendBorrow';
import { ACADEMY_BORROW_LEDGER_SCHEMA, createEmptyAcademyBorrowLedger } from '../assets/scripts/core/systems/nurture/AcademyBorrowedSupport';
import { normalizeOnboardingDone } from '../assets/scripts/core/systems/nurture/AcademyOnboardingGuide';
import { createInjury } from '../assets/scripts/core/systems/nurture/AcademyInjury';
import { ACADEMY_SCHEDULE_VERSION, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';

const FALLBACK_TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as unknown as GameTimeState;

/**
 * 舊版存檔快照：只有很早期的欄位，沒有 injury、yearTrainByStat、yearRingByStat、turnTotalHistory、
 * knowledgeLedger、mentorGratitude、summerCamp、academyGuide、goddessPrayer、academyScheduleVersion、
 * outingEncounterCandidates、outingBondCandidates 等後來才加入的欄位。
 * 回合設在 30（非舊制里程碑），沒有祈禱紀錄與舊制紀事，所以判定為新制、只補版本號。
 */
function legacySnapshot(): AcademyStateSnapshot {
    return {
        schemaVersion: 1,
        childId: 'child-legacy',
        clanUuid: 'clan-legacy',
        academyId: 'YINGCHUAN',
        prngSeedHex: 'abcdef12',
        currentTurn: 30,
        energy: 70,
        stepIndex: 3,
        stats: { str: 60, lea: 61, int: 62, pol: 63, cha: 64 },
        learnedTactics: [],
        learnedTraits: [],
        chronicles: [],
        interruptOptions: [],
        graduated: false,
        gimmickStatePayload: {},
    } as unknown as AcademyStateSnapshot;
}

function legacyRecord(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return { committed: legacySnapshot(), before: null, action: null, acknowledged: true, ...extra };
}

export function createAcademyLegacySaveLoadSuite(): TestSuite {
    const suite = new TestSuite('AcademyLegacySaveLoad (舊版學府存檔讀入)');

    suite.test('讀檔不壞：舊版紀錄能正規化成有效紀錄，不丟例外', () => {
        let result: ReturnType<typeof normalizeAcademyRecord> = null;
        assert.doesNotThrow(() => { result = normalizeAcademyRecord(legacyRecord(), FALLBACK_TIME); });
        assert.isTrue(result !== null, '舊版紀錄不應被視為壞檔而丟掉');
        assert.equals(30, result!.committed.currentTurn, '回合數原樣保留');
        assert.equals(false, result!.committed.graduated, '未結業');
        assert.equals(true, result!.acknowledged, '缺 acknowledged 視為已確認');
    });

    suite.test('讀檔不壞：有 before 快照的舊版紀錄也能正規化', () => {
        const record = legacyRecord({ before: legacySnapshot(), action: { actionType: 'TRAIN' } });
        const result = normalizeAcademyRecord(record, FALLBACK_TIME);
        assert.isTrue(result !== null, 'before 快照合格時應保留');
        assert.isTrue(result!.before !== null, 'before 不應被丟掉');
        assert.equals('TRAIN', (result!.action as { actionType: string }).actionType, 'action 保留');
    });

    suite.test('讀檔冪等：同一份舊存檔連讀兩次，結果完全相同', () => {
        const once = normalizeAcademyRecord(legacyRecord(), FALLBACK_TIME);
        const twice = normalizeAcademyRecord(JSON.parse(JSON.stringify(once)), FALLBACK_TIME);
        assert.equals(JSON.stringify(once), JSON.stringify(twice), '第二次讀入不改變內容');
    });

    suite.test('缺 frozenGameTime 的舊紀錄：以存檔當下時鐘補上，不丟修業進度', () => {
        const result = normalizeAcademyRecord(legacyRecord(), FALLBACK_TIME);
        assert.equals(FALLBACK_TIME.currentYear, result!.frozenGameTime.currentYear, '補上當下年');
        assert.equals(FALLBACK_TIME.currentMode, result!.frozenGameTime.currentMode, '補上當下模式');
    });

    suite.test('缺 frozenGameTime 且無備用時鐘：紀錄判為無效（回 null），不補假時間', () => {
        const result = normalizeAcademyRecord(legacyRecord(), undefined);
        assert.equals(null, result, '沒有任何時鐘可用時不應憑空產生');
    });

    suite.test('缺 onboardingDone 的舊紀錄：補成全部已完成（不打擾舊玩家）', () => {
        const result = normalizeAcademyRecord(legacyRecord(), FALLBACK_TIME);
        assert.equals(JSON.stringify(normalizeOnboardingDone(undefined)), JSON.stringify(result!.onboardingDone), '舊檔缺引導進度 → 全部完成');
    });

    suite.test('缺學制版本：判為新制，補上現行 academyScheduleVersion', () => {
        const committed = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacySnapshot())));
        assert.equals(ACADEMY_SCHEDULE_VERSION, committed.academyScheduleVersion, '補上現行學制版本');
        assert.equals(undefined, committed.midtermDone, '新制不補期中完成旗標');
    });

    suite.test('缺新欄位：injury 補成無傷、yearTrainByStat／yearRingByStat 補成空統計', () => {
        const committed = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacySnapshot())));
        assert.equals(JSON.stringify(createInjury()), JSON.stringify(committed.injury), '無傷');
        assert.equals(0, Object.keys(committed.yearTrainByStat ?? {}).length, '學年訓練累計為空');
        assert.equals(0, Object.keys(committed.yearRingByStat ?? {}).length, '學年彩圈累計為空');
    });

    suite.test('缺 turnTotalHistory：補成空陣列', () => {
        const committed = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacySnapshot())));
        assert.equals(0, committed.turnTotalHistory!.length, '五維總分歷史為空');
    });

    suite.test('缺師恩（mentorGratitude）：維持未結下師恩（讀為 null），不補假數值', () => {
        const committed = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacySnapshot())));
        assert.equals(undefined, committed.mentorGratitude, '欄位不寫回');
        assert.equals(null, readMentorGratitude(committed.mentorGratitude), '讀取端視為尚未結下師恩');
    });

    suite.test('缺借將帳（friendBorrowLedger）：預設為空帳本', () => {
        const ledger = normalizeBorrowLedger(undefined);
        assert.equals(0, ledger.records.length, '借將紀錄為空');
    });

    suite.test('缺成就（goddessPrayer 小成就）：沒有祈禱紀錄時欄位維持缺值，不補假成就', () => {
        const committed = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacySnapshot())));
        assert.equals(undefined, committed.goddessPrayer, '未祈禱過，不補紀錄');
    });

    suite.test('缺夏訓狀態（summerCamp）：補成 null（未開始）', () => {
        const committed = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacySnapshot())));
        assert.equals(null, committed.summerCamp ?? null, '未開始夏訓');
    });

    suite.test('舊版學識點 academyPoints：一次性轉入 knowledgeLedger 並打遷移旗標', () => {
        const snap = { ...legacySnapshot(), academyPoints: { balance: 20, earned: 20, spent: 0 } } as unknown as AcademyStateSnapshot;
        const committed = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(snap)));
        assert.equals(true, committed.academyPointsMigrated, '打上已遷移旗標');
        assert.isTrue(committed.knowledgeLedger !== undefined, '帳本已建立');
    });

    suite.test('壞值：師恩型別錯誤時丟掉該欄，不拖垮整份紀錄', () => {
        const snap = { ...legacySnapshot(), mentorGratitude: 'broken' } as unknown as AcademyStateSnapshot;
        let result: ReturnType<typeof normalizeAcademyRecord> = null;
        assert.doesNotThrow(() => { result = normalizeAcademyRecord(legacyRecord({ committed: snap }), FALLBACK_TIME); });
        assert.isTrue(result !== null, '整份紀錄仍有效');
        assert.equals(undefined, result!.committed.mentorGratitude, '壞師恩欄位被丟掉');
        assert.equals(30, result!.committed.currentTurn, '其他欄位不受影響');
    });

    suite.test('缺學院借將帳（borrowLedger）：補成空帳本（現行 schema）', () => {
        const result = normalizeAcademyRecord(legacyRecord(), FALLBACK_TIME);
        assert.equals(JSON.stringify(createEmptyAcademyBorrowLedger()), JSON.stringify(result!.borrowLedger), '舊檔無借將紀錄');
    });

    suite.test('借將帳壞紀錄逐筆丟掉，有效紀錄保留', () => {
        const ledger = {
            schema: ACADEMY_BORROW_LEDGER_SCHEMA,
            records: [
                { borrowerId: 'b1', ownerId: 'o1', generalId: 'g1', turn: 12.7 },
                { borrowerId: 'b2', ownerId: 'o2', generalId: 'g2' },
                null,
            ],
        };
        const result = normalizeAcademyRecord(legacyRecord({ borrowLedger: ledger }), FALLBACK_TIME);
        assert.equals(1, result!.borrowLedger.records.length, '缺 turn 與 null 的紀錄丟掉');
        assert.equals(12, result!.borrowLedger.records[0].turn, 'turn 取整數');
    });

    suite.test('缺連鎖進度（eventChainTriggered）：維持缺值，讀取端視為沒有已觸發的連鎖', () => {
        const committed = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacySnapshot())));
        assert.equals(undefined, committed.eventChainTriggered, '舊檔不補假連鎖紀錄');
    });

    suite.test('壞值：帳本結構不合格時丟掉，不用空帳本蓋掉有效點數', () => {
        const snap = { ...legacySnapshot(), knowledgeLedger: 'garbage' } as unknown as AcademyStateSnapshot;
        const committed = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(snap)));
        assert.equals(undefined, (committed as { knowledgeLedger?: unknown }).knowledgeLedger, '壞帳本被丟掉');
    });

    return suite;
}
