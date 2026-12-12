/**
 * AcademySaveMigration1211 單元測試：學府存檔新欄位的遷移與往返（savemig）。
 *
 * - 舊存檔（沒有風雲榜紀錄、花用帳本、學年統計等欄位）讀進來不壞，缺的欄位補上預設值。
 * - 新存檔寫入後經 JSON 存取再讀回，內容一致（風雲榜紀錄、學識點帳本與花用明細）。
 * - 風雲榜紀錄壞值（非法結構）不得原樣留在快照裡，應丟掉（缺值＝尚未寫入）。
 *
 * 註：期中達標門檻 615 是規則資料（academy-growth-rules.json），不是存檔欄位，這裡不測。
 * 童言收錄與花用明細目前是純邏輯、不寫入快照；花用明細以學識帳本的花費紀錄驗證往返。
 */
import { assert, TestSuite } from './TestRunner';
import { GameAcademySaveStore, normalizeAcademyRecord, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { buildAcademyRankingRecord } from '../assets/scripts/core/systems/nurture/AcademyRankingRecord';
import { earnKnowledge, readSnapshotKnowledgeLedger, spendKnowledge } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { spendingDetails } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeShop';
import { ACADEMY_ONBOARDING_CONFIG, normalizeOnboardingDone } from '../assets/scripts/core/systems/nurture/AcademyOnboardingGuide';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';

/** 存檔當下的外界時鐘（測試用固定值） */
const CLOCK = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as unknown as GameTimeState;

/** 新版快照：引擎產生的全新修業快照（含學府預設欄位） */
function freshSnapshot(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'clan-local', childId: 'child-mig', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
}

/** 舊存檔快照：把 1211 前沒有的欄位全部拿掉（風雲榜、花用帳本、學年統計、傷勢、夏訓、歷史等） */
function legacySnapshot(): Record<string, unknown> {
    const snap = JSON.parse(JSON.stringify(freshSnapshot())) as Record<string, unknown>;
    for (const key of [
        'academyRankingRecord', 'knowledgeLedger', 'academyPointsMigrated', 'academyPoints',
        'yearTrainByStat', 'yearRingByStat', 'turnTotalHistory', 'injury', 'summerCamp',
        'seasonTrainByStat', 'academyScheduleVersion',
    ]) delete snap[key];
    return snap;
}

/** 記憶體中的假存檔埠：模擬 GameSession 的學府紀錄欄位 */
function memoryPort(): AcademyRecordPort & { value: PersistedAcademyRecord | null } {
    const port = {
        value: null as PersistedAcademyRecord | null,
        getAcademyRecord() { return port.value; },
        setAcademyRecord(record: PersistedAcademyRecord | null) { port.value = record; },
        gameTime: CLOCK,
    };
    return port;
}

/** 依鍵排序後序列化，讓深比較不受屬性順序影響 */
function canon(value: unknown): string {
    const sortKeys = (v: unknown): unknown => {
        if (Array.isArray(v)) return v.map(sortKeys);
        if (v && typeof v === 'object') {
            const out: Record<string, unknown> = {};
            for (const k of Object.keys(v as object).sort()) out[k] = sortKeys((v as Record<string, unknown>)[k]);
            return out;
        }
        return v;
    };
    return JSON.stringify(sortKeys(value));
}

function assertSame(expected: unknown, actual: unknown, msg: string): void {
    assert.equals(canon(expected), canon(actual), msg);
}

/** 新版存檔：帶風雲榜紀錄、學識點花用（課程入帳、戰法與設施花費） */
function newSnapshotWithNewFields(): AcademyStateSnapshot {
    const base = freshSnapshot();
    const earned = earnKnowledge({ balance: 0, earned: 0, spent: 0, entries: [] }, 'course', 20, { turn: 3 });
    const spent = spendKnowledge(earned.ledger, 'tactic', 6, { refId: 'tactic-x', turn: 4 });
    const ledger = spent.ok ? spent.ledger : earned.ledger;
    const ranking = buildAcademyRankingRecord({
        generalId: 'child-mig', year: 1, academyId: AcademyId.YINGCHUAN, academyName: '潁川學府', grade: 'A',
        factors: [],
    });
    return {
        ...base,
        knowledgeLedger: ledger,
        academyRankingRecord: ranking,
        yearTrainByStat: { str: 4, lea: 2 },
        yearRingByStat: { str: 1 },
        turnTotalHistory: [120, 150],
    } as AcademyStateSnapshot;
}

export function createAcademySaveMigration1211Suite(): TestSuite {
    const suite = new TestSuite('AcademySaveMigration1211 (學府存檔新欄位遷移與往返 savemig)');

    suite.test('舊存檔讀進來不壞：缺的新欄位補上預設值，原有進度保留', () => {
        const raw = { committed: legacySnapshot(), before: null, action: null, acknowledged: true };
        const rec = normalizeAcademyRecord(raw, CLOCK);
        assert.isTrue(rec !== null, '舊存檔不可被整份丟掉');
        const c = rec!.committed as AcademyStateSnapshot & Record<string, unknown>;
        assert.equals('child-mig', c.childId, '進度（武將 id）保留');
        assert.equals(freshSnapshot().currentTurn, c.currentTurn, '回合保留');
        assertSame({}, c.yearTrainByStat, '學年訓練統計缺值補空');
        assertSame({}, c.yearRingByStat, '學年光環統計缺值補空');
        assertSame([], c.turnTotalHistory, '五維歷史缺值補空陣列');
        assert.isTrue(c.injury !== undefined && c.injury !== null, '傷勢缺值補預設（無傷）');
        assert.isTrue(c.summerCamp === null || c.summerCamp === undefined || typeof c.summerCamp === 'object', '夏訓狀態不壞');
        assert.equals(undefined, c.academyRankingRecord, '風雲榜缺值＝尚未寫入，不補假紀錄');
        assert.equals(0, readSnapshotKnowledgeLedger(c).balance, '學識帳本缺值讀為 0，不補發點數');
    });

    suite.test('舊存檔缺紀錄層欄位：frozenGameTime 以存檔當下時鐘補上，onboardingDone 視為全部完成', () => {
        const raw = { committed: legacySnapshot(), before: null, action: null, acknowledged: true };
        const rec = normalizeAcademyRecord(raw, CLOCK);
        assertSame(CLOCK, rec!.frozenGameTime, '入學時鐘以存檔當下補上');
        assertSame(normalizeOnboardingDone(undefined), rec!.onboardingDone, '舊檔引導視為全部已完成');
        assert.isTrue(rec!.onboardingDone.length > 0, '引導步驟全數完成（非空）');
    });

    suite.test('新存檔寫入後經 JSON 存取再讀回：風雲榜、學識帳本、花用明細與學年統計內容一致', () => {
        const port = memoryPort();
        const store = new GameAcademySaveStore(port);
        const committed = newSnapshotWithNewFields();
        const firstStep = ACADEMY_ONBOARDING_CONFIG.steps[0].id;
        store.write({ committed, before: null, action: null, acknowledged: true, onboardingDone: [firstStep] });

        const onDisk = JSON.parse(JSON.stringify(port.value)) as PersistedAcademyRecord;
        const rec = normalizeAcademyRecord(onDisk, CLOCK);
        assert.isTrue(rec !== null, '新存檔讀回不可為 null');
        const c = rec!.committed as AcademyStateSnapshot;

        assertSame(committed.academyRankingRecord, c.academyRankingRecord, '風雲榜紀錄往返一致');
        assertSame(committed.knowledgeLedger, c.knowledgeLedger, '學識帳本往返一致');
        assertSame(spendingDetails(committed.knowledgeLedger!), spendingDetails(c.knowledgeLedger!), '花用明細往返一致');
        assertSame(committed.yearTrainByStat, c.yearTrainByStat, '學年訓練統計往返一致');
        assertSame(committed.yearRingByStat, c.yearRingByStat, '學年光環統計往返一致');
        assertSame(committed.turnTotalHistory, c.turnTotalHistory, '五維歷史往返一致');
        assertSame([firstStep], rec!.onboardingDone, '引導進度往返一致');
        assertSame(CLOCK, rec!.frozenGameTime, '入學時鐘往返一致');
    });

    suite.test('風雲榜壞值（非法結構）不得原樣留在快照：丟掉，其他欄位不受影響', () => {
        const raw = {
            committed: { ...legacySnapshot(), academyRankingRecord: 'not-a-record' },
            before: null, action: null, acknowledged: true, frozenGameTime: CLOCK, onboardingDone: [],
        };
        const rec = normalizeAcademyRecord(raw, CLOCK);
        const c = rec!.committed as AcademyStateSnapshot & Record<string, unknown>;
        assert.equals(undefined, c.academyRankingRecord, '非法風雲榜紀錄視為尚未寫入');
        assert.equals('child-mig', c.childId, '其他欄位保留');
    });

    suite.test('借用帳本（PROG-2-11766）：舊存檔缺欄位補空帳本；寫入後往返一致；引擎寫入不帶帳本時沿用；壞紀錄逐筆丟掉', () => {
        const legacy = normalizeAcademyRecord({ committed: legacySnapshot(), before: null, action: null, acknowledged: true }, CLOCK);
        assertSame([], legacy!.borrowLedger.records, '舊檔缺帳本 → 空帳本');

        const port = memoryPort();
        const store = new GameAcademySaveStore(port);
        const committed = newSnapshotWithNewFields();
        const ledger = { schema: legacy!.borrowLedger.schema, records: [{ borrowerId: 'player', ownerId: 'F1', generalId: 'G_A', turn: 3 }] };
        store.write({ committed, before: null, action: null, acknowledged: true, borrowLedger: ledger });
        const rec = normalizeAcademyRecord(JSON.parse(JSON.stringify(port.value)), CLOCK);
        assertSame(ledger.records, rec!.borrowLedger.records, '帳本經 JSON 存取往返一致');

        // 引擎後續寫入不帶帳本：沿用既有帳本，不被洗掉
        store.write({ committed, before: committed, action: null, acknowledged: true });
        assertSame(ledger.records, store.read()!.borrowLedger.records, '未帶入帳本時沿用既有');

        const dirty = normalizeAcademyRecord({
            committed: legacySnapshot(), before: null, action: null, acknowledged: true,
            borrowLedger: { records: [{ borrowerId: 'p', ownerId: 'F1', generalId: 'G', turn: 2 }, { borrowerId: 7 }, 'x', { borrowerId: 'p', ownerId: 'F', generalId: 'G', turn: 'a' }] },
        }, CLOCK);
        assert.equals(1, dirty!.borrowLedger.records.length, '壞紀錄丟掉、好紀錄保留');
    });

    return suite;
}
