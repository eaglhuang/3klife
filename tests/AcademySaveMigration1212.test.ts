/**
 * AcademySaveMigration1212 — 學府存檔遷移與往返測試（12/12）。
 *
 * 涵蓋近期改動對存檔的影響：
 * - #3951 風雲榜學府名存 i18n 鍵（存鍵不存地化字串），讀檔後鍵不變、顯示端再翻譯。
 * - #3957／PROG-2-11716 外出庭園：外出去處紀錄（outingUsedSeasons、lastOutingEvent）往返不變。
 * - #3956 道場傳承：父母的結業因子進傳承池，經存檔往返後池內容不變。
 * - #3945 季初機遇換法：待決替換（opportunityPending）與機遇判定季（opportunityTriggeredSeason）往返不變。
 *
 * 舊存檔（缺新欄位）讀進來要得到安全預設；存了再讀回一致（write → read、JSON 往返）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    GameAcademySaveStore,
    normalizeAcademyRecord,
    normalizeAcademySnapshotP2,
    type AcademyRecordPort,
    type PersistedAcademyRecord,
} from '../assets/scripts/core/services/GameAcademySaveStore';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { buildAcademyRankingRecord, rankingAcademyLabel } from '../assets/scripts/core/systems/nurture/AcademyRankingRecord';
import { buildLineageAcademyPoolInput, LINEAGE_ACADEMY_BRIDGE_CONFIG } from '../assets/scripts/core/systems/LineageAcademyBridge';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';

/** 測試用時鐘：只填 normalize 需要的四個欄位 */
const TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as unknown as GameTimeState;

/** 記憶體內的存檔埠，模擬 GameSession 的 academyRecord 欄位 */
function makePort(): AcademyRecordPort & { record: PersistedAcademyRecord | null } {
    const port = {
        record: null as PersistedAcademyRecord | null,
        getAcademyRecord(): PersistedAcademyRecord | null { return port.record; },
        setAcademyRecord(record: PersistedAcademyRecord | null): void { port.record = record; },
        gameTime: TIME,
    };
    return port as AcademyRecordPort & { record: PersistedAcademyRecord | null };
}

function freshSnapshot(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'w-save-1212', clanUuid: 'clan-local', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
}

/** 以 JSON 往返比較兩個物件是否內容相同（存檔落盤即是 JSON） */
function sameJson(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

/** 模擬「舊版存檔」：只有新欄位出現前的欄位，缺 injury／summerCamp／yearTrainByStat 等 */
function legacyCommitted(): Record<string, unknown> {
    const base = freshSnapshot() as unknown as Record<string, unknown>;
    delete base.injury;
    delete base.summerCamp;
    delete base.yearTrainByStat;
    delete base.yearRingByStat;
    delete base.turnTotalHistory;
    delete base.academyScheduleVersion;
    base.seasonTrainByStat = { str: 2, lea: 0, int: 1, pol: 0, cha: 0 };
    return base;
}

export function createAcademySaveMigration1212Suite(): TestSuite {
    const suite = new TestSuite('AcademySaveMigration1212 (學府存檔遷移與往返 12/12)');

    suite.test('舊存檔缺新欄位：讀進來補安全預設，不拋錯（injury 無傷、summerCamp 未開始、歷史空）', () => {
        const raw = { committed: legacyCommitted(), before: null, action: null, acknowledged: true, frozenGameTime: TIME };
        const record = normalizeAcademyRecord(raw, TIME);
        assert.isTrue(record !== null, '舊紀錄應可讀');
        const committed = record!.committed as unknown as Record<string, unknown>;
        assert.isTrue(committed.injury !== undefined, '缺 injury 補預設');
        assert.equals(null, committed.summerCamp, '缺 summerCamp 視為未開始');
        assert.isTrue(Array.isArray(committed.turnTotalHistory) && (committed.turnTotalHistory as unknown[]).length === 0, '歷史補空陣列');
    });

    suite.test('舊存檔缺 yearTrainByStat：以本季訓練紀錄 seasonTrainByStat 當保守下限', () => {
        const normalized = normalizeAcademySnapshotP2(legacyCommitted() as unknown as AcademyStateSnapshot) as unknown as Record<string, unknown>;
        const year = normalized.yearTrainByStat as Record<string, number>;
        assert.equals(2, year.str, 'str 承接本季 2');
        assert.equals(1, year.int, 'int 承接本季 1');
        assert.equals(0, year.lea, 'lea 為 0 仍保留');
    });

    suite.test('存了再讀回一致：write → read 的 committed 與寫入前正規化結果 JSON 相同', () => {
        const port = makePort();
        const store = new GameAcademySaveStore(port);
        const snap = freshSnapshot();
        store.write({ committed: snap, before: null, action: null, acknowledged: true });
        const readBack = store.read();
        assert.isTrue(readBack !== null, '讀得回紀錄');
        assert.isTrue(sameJson(snap, readBack!.committed), '快照往返一致');
        assert.isTrue(sameJson(port.record, readBack), '埠內紀錄與讀回一致');
    });

    suite.test('#3951 風雲榜：學府名以 i18n 鍵存檔，讀回仍是鍵，顯示端翻譯後才是文字', () => {
        const key = 'ui.academy.flow.name.yingchuan';
        const ranking = buildAcademyRankingRecord({
            generalId: 'gen_001', year: 1, academyId: AcademyId.YINGCHUAN, academyName: key, grade: 'A', factors: [],
        });
        const snap = { ...freshSnapshot(), academyRankingRecord: ranking } as AcademyStateSnapshot;
        const port = makePort();
        const store = new GameAcademySaveStore(port);
        store.write({ committed: snap, before: null, action: null, acknowledged: true });
        const back = store.read()!.committed as unknown as { academyRankingRecord?: { academyName: string } };
        assert.equals(key, back.academyRankingRecord?.academyName, '存檔內是 i18n 鍵');
        const label = rankingAcademyLabel({ academyName: back.academyRankingRecord!.academyName }, (k) => `[${k}]`);
        assert.equals(`[${key}]`, label, '顯示端才翻譯');
    });

    suite.test('#3951 風雲榜壞紀錄（非鍵格式的 schema）讀檔時丟掉，不拖垮修業進度', () => {
        const snap = { ...freshSnapshot(), academyRankingRecord: { schema: 'wrong', generalId: 'x' } } as unknown as AcademyStateSnapshot;
        const normalized = normalizeAcademySnapshotP2(snap) as unknown as Record<string, unknown>;
        assert.equals(undefined, normalized.academyRankingRecord, '壞風雲榜紀錄丟掉');
        assert.equals(AcademyId.YINGCHUAN, normalized.academyId, '學府 id 保留');
    });

    suite.test('#3957 外出庭園：外出去處與已用季往返不變', () => {
        const snap = {
            ...freshSnapshot(),
            outingUsedSeasons: [1, 3],
            lastOutingEvent: { turn: 13, titleKey: 'ui.academy.outing.garden.title', lineKey: 'ui.academy.outing.garden.line', placeKey: 'garden' },
        } as AcademyStateSnapshot;
        const port = makePort();
        const store = new GameAcademySaveStore(port);
        store.write({ committed: snap, before: null, action: null, acknowledged: true });
        const back = store.read()!.committed as unknown as Record<string, unknown>;
        assert.isTrue(sameJson(back.outingUsedSeasons, [1, 3]), '已用季不變');
        assert.isTrue(sameJson(back.lastOutingEvent, (snap as unknown as Record<string, unknown>).lastOutingEvent), '最近外出事件不變（含庭園 placeKey）');
    });

    suite.test('#3956 道場傳承：父母的結業因子池經存檔往返後，傳承輸入不變', () => {
        const cfg = LINEAGE_ACADEMY_BRIDGE_CONFIG;
        const color = cfg.poolColors[0];
        const stars = Math.max(cfg.poolMinStars, 3);
        const parent = { id: 'gen_parent', academyGraduationFactors: [{ color, key: 'str', stars }] };
        const before = buildLineageAcademyPoolInput([parent]);
        const snap = { ...freshSnapshot(), academyGraduationFactorsSnapshot: parent.academyGraduationFactors } as unknown as AcademyStateSnapshot;
        const port = makePort();
        new GameAcademySaveStore(port).write({ committed: snap, before: null, action: null, acknowledged: true });
        const back = new GameAcademySaveStore(port).read()!.committed as unknown as { academyGraduationFactorsSnapshot: unknown };
        const after = buildLineageAcademyPoolInput([{ id: parent.id, academyGraduationFactors: back.academyGraduationFactorsSnapshot as unknown[] }]);
        assert.isTrue(sameJson(before, after), '傳承池輸入往返不變');
    });

    suite.test('#3945 季初機遇換法：待決替換與判定季往返不變', () => {
        const snap = {
            ...freshSnapshot(),
            opportunityTriggeredSeason: 4,
            opportunityPending: { candidateId: 'tactic_new_1', currentTactics: ['tac_a', 'tac_b'] },
        } as AcademyStateSnapshot;
        const port = makePort();
        const store = new GameAcademySaveStore(port);
        store.write({ committed: snap, before: null, action: null, acknowledged: true });
        const back = store.read()!.committed as unknown as Record<string, unknown>;
        assert.equals(4, back.opportunityTriggeredSeason, '判定季 4');
        assert.isTrue(sameJson(back.opportunityPending, { candidateId: 'tactic_new_1', currentTactics: ['tac_a', 'tac_b'] }), '待決替換不變');
    });

    suite.test('#3945 壞的判定季與待決替換丟掉，缺值保持缺（不補假值）', () => {
        const snap = {
            ...freshSnapshot(),
            opportunityTriggeredSeason: -2,
            opportunityPending: { candidateId: 42, currentTactics: 'bad' },
        } as unknown as AcademyStateSnapshot;
        const normalized = normalizeAcademySnapshotP2(snap) as unknown as Record<string, unknown>;
        assert.equals(undefined, normalized.opportunityTriggeredSeason, '負季丟掉');
        assert.equals(undefined, normalized.opportunityPending, '壞待決丟掉');
    });

    return suite;
}
