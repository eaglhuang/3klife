/**
 * AcademyScheduleMigration 單元測試（PROG-2-11568，savemigrate）
 * 12/10 前的存檔是舊三學年制（期中第 12、弱冠第 24、祈禱第 12／24 回合）。
 * 升版兩學年後（期中 18、弱冠 27、祈禱 18／36），舊檔讀入時要：
 * 1. 依舊回合推算已發生的期中、弱冠，標成已完成，不重發、不重領。
 * 2. 舊祈禱紀錄換算成新祈禱回合（18、36）；已領過的不再領，沒領過的照新制。
 * 3. 遷移冪等；新制存檔（版本 2）不受影響。
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyId,
    ACADEMY_COMING_OF_AGE_TURN,
    ACADEMY_MIDTERM_TURN,
    ACADEMY_TOTAL_TURNS,
    ACADEMY_YEAR_TURNS,
    type AcademyActionPayload,
    type AcademyChronicle,
    type AcademyInterruptKind,
    type AcademyStateSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { normalizeAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { ACADEMY_CHRONICLE_LEGACY_TITLE_KIND, chronicleKindOf } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { AcademyGoddessPrayerResult } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';

const ADMISSION = {
    worldSeed: 'world-savemigrate',
    clanUuid: 'clan-savemigrate',
    childId: 'child-savemigrate',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 60, lea: 60, int: 60, pol: 60, cha: 60 },
};

const FALLBACK_TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as unknown as GameTimeState;

/** 舊版（12/10 前）存檔留下的祈禱紀錄：只有 year，沒有 turn */
function legacyPrayer(year: number, snap: AcademyStateSnapshot): AcademyGoddessPrayerResult {
    return {
        year,
        mainStat: 'int',
        overrideUsed: false,
        perStat: {} as AcademyGoddessPrayerResult['perStat'],
        statsAfter: { ...snap.stats },
        totalBurst: 10,
        totalApplied: 10,
        overflowTotal: 0,
        overflowPoints: 0,
        achievements: [],
        moodTierId: 'NORMAL',
    };
}

/** 造一份舊三學年制的存檔：停在 turn 回合、沒有學制版本，已領過的祈禱年份寫進紀錄 */
function legacySave(turn: number, prayerYears: number[]): Record<string, unknown> {
    const base = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown> & AcademyStateSnapshot;
    delete (base as Record<string, unknown>).academyScheduleVersion;
    base.currentTurn = turn;
    base.pendingInterrupt = null;
    base.interruptOptions = [];
    base.yearTrainByStat = { int: 6 };
    // 舊制特徵：舊期中（第 12 回合）、舊弱冠（第 24 回合）已發生時留下的紀事（回合早於新制 18／27）
    const chron = (t: number, kind: AcademyChronicle['kind'], title: string): AcademyChronicle => ({ turn: t, kind, title, description: '', highlightScore: 1 });
    if (turn >= 13) base.chronicles = [...base.chronicles, chron(12, 'MIDTERM_CHOICE', '期中考評')];
    if (turn >= 25) base.chronicles = [...base.chronicles, chron(24, 'COMING_OF_AGE', '弱冠加冠禮')];
    if (prayerYears.length > 0) {
        base.goddessPrayer = { results: prayerYears.map((y) => legacyPrayer(y, base)) };
    }
    return base as unknown as Record<string, unknown>;
}

function load(raw: Record<string, unknown>): AcademyStateSnapshot {
    const record = normalizeAcademyRecord({ committed: raw, before: null, action: null, acknowledged: true }, FALLBACK_TIME);
    assert.isTrue(record !== null, '存檔可讀回');
    return record!.committed;
}

interface PlayLog {
    kinds: AcademyInterruptKind[];
    final: AcademyStateSnapshot;
}

/** 一路玩到 untilTurn（含該回合已開始）：打斷點一律選第一個選項，其餘回合練 int；記錄見過的打斷點 */
function playUntil(start: AcademyStateSnapshot, untilTurn: number): PlayLog {
    let state = start;
    const kinds: AcademyInterruptKind[] = [];
    for (let guard = 0; guard < 120 && state.currentTurn < untilTurn && !state.graduated; guard++) {
        let action: AcademyActionPayload = { actionType: 'TRAIN', targetStat: 'int' };
        if (state.pendingInterrupt) {
            kinds.push(state.pendingInterrupt);
            action = { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] };
        }
        state = resolveAcademyAction(state, action);
    }
    if (state.pendingInterrupt) kinds.push(state.pendingInterrupt);
    return { kinds, final: state };
}

/** 以繁中標題指定類別（PROG-2-11572：比對 kind，舊紀錄以對照表推回） */
function chronicleCount(state: AcademyStateSnapshot, zhTitle: string): number {
    const kind = ACADEMY_CHRONICLE_LEGACY_TITLE_KIND[zhTitle];
    return state.chronicles.filter((c) => chronicleKindOf(c) === kind).length;
}

export function createAcademyScheduleMigrationSuite(): TestSuite {
    const suite = new TestSuite('AcademyScheduleMigration');

    suite.test('新開的學府快照帶學制版本 2', () => {
        assert.equals(2, createAcademySnapshot(ADMISSION).academyScheduleVersion, '新制寫 2');
    });

    suite.test('舊制第 13 回合（已過舊期中、領過祈禱）：到第 18 回合不再掛期中，祈禱紀錄換成第 18 回合', () => {
        const loaded = load(legacySave(13, [1]));
        assert.equals(2, loaded.academyScheduleVersion, '遷移後版本 2');
        assert.equals(true, loaded.midtermDone, '期中標成已完成');
        assert.equals(ACADEMY_MIDTERM_TURN, loaded.goddessPrayer!.results[0].turn, '舊年 1 祈禱換算成第 18 回合');
        const play = playUntil(loaded, ACADEMY_MIDTERM_TURN + 2);
        assert.equals(0, play.kinds.filter((k) => k === 'MIDTERM').length, '不再掛期中打斷點');
        assert.equals(chronicleCount(loaded, '期中考評'), chronicleCount(play.final, '期中考評'), '不重領期中獎懲');
        assert.equals(0, chronicleCount(play.final, '女神祈禱'), '舊檔領過的祈禱不重演');
        assert.equals(1, play.final.goddessPrayer!.results.length, '祈禱紀錄維持一筆');
    });

    suite.test('舊制第 17 回合、沒有祈禱紀錄：期中已發生不重發，第 18 回合祈禱照新制演一次', () => {
        const loaded = load(legacySave(17, []));
        assert.equals(true, loaded.midtermDone, '期中標成已完成');
        const play = playUntil(loaded, ACADEMY_MIDTERM_TURN + 2);
        assert.equals(0, play.kinds.filter((k) => k === 'MIDTERM').length, '不再掛期中打斷點');
        assert.equals(1, chronicleCount(play.final, '女神祈禱'), '沒領過的祈禱照新制在第 18 回合演');
        assert.equals(ACADEMY_MIDTERM_TURN, play.final.goddessPrayer!.results[0].turn ?? ACADEMY_MIDTERM_TURN, '紀錄屬於第 18 回合');
    });

    suite.test('舊制第 25 回合（已過舊弱冠、領過兩次祈禱）：到第 27 回合不再掛弱冠，祈禱換成第 18、36 回合', () => {
        const loaded = load(legacySave(25, [1, 2]));
        assert.equals(true, loaded.midtermDone, '期中已完成');
        assert.equals(true, loaded.comingOfAgeDone, '弱冠標成已完成');
        const turns = loaded.goddessPrayer!.results.map((r) => r.turn);
        assert.equals([ACADEMY_YEAR_TURNS, ACADEMY_TOTAL_TURNS].join('|'), turns.join('|'), '換算成第 18、36 回合');
        const play = playUntil(loaded, ACADEMY_COMING_OF_AGE_TURN + 2);
        assert.equals(0, play.kinds.filter((k) => k === 'COMING_OF_AGE').length, '不再掛弱冠打斷點');
        assert.equals(chronicleCount(loaded, '弱冠加冠禮'), chronicleCount(play.final, '弱冠加冠禮'), '不重做弱冠禮');
    });

    suite.test('舊制第 26 回合：同第 25 回合，弱冠不重領', () => {
        const loaded = load(legacySave(26, [1, 2]));
        const play = playUntil(loaded, ACADEMY_COMING_OF_AGE_TURN + 2);
        assert.equals(0, play.kinds.filter((k) => k === 'COMING_OF_AGE').length, '不再掛弱冠打斷點');
        assert.equals(chronicleCount(loaded, '弱冠先祖遺風覺醒'), chronicleCount(play.final, '弱冠先祖遺風覺醒'), '不再擲先祖開獎');
    });

    suite.test('舊制第 13 回合只領過年 1 祈禱：年 2 祈禱仍照新制在第 36 回合演', () => {
        const loaded = load(legacySave(13, [1]));
        assert.equals(false, loaded.comingOfAgeDone === true, '舊第 13 回合還沒過舊弱冠（第 24 回合）');
        const atLast = playUntil(loaded, ACADEMY_TOTAL_TURNS).final;
        assert.equals(ACADEMY_TOTAL_TURNS, atLast.currentTurn, '走到第 36 回合');
        const done = atLast.pendingInterrupt
            ? resolveAcademyAction(atLast, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: atLast.interruptOptions[0] })
            : atLast;
        const end = resolveAcademyAction(done, { actionType: 'TRAIN', targetStat: 'int' });
        assert.isTrue(end.goddessPrayer!.results.some((r) => r.year === 2), '年 2 祈禱照新制在第 36 回合結束演過');
        assert.equals(1, end.goddessPrayer!.results.filter((r) => r.year === 1).length, '年 1 祈禱沒有重演');
    });

    suite.test('遷移冪等：再讀一次、存檔來回後內容不變，不重複換算', () => {
        const once = load(legacySave(25, [1, 2]));
        const twice = load(JSON.parse(JSON.stringify(once)) as Record<string, unknown>);
        assert.equals(JSON.stringify(once), JSON.stringify(twice), '第二次讀入與第一次相同');
        assert.equals(2, twice.goddessPrayer!.results.length, '祈禱紀錄不增不減');
    });

    suite.test('新制存檔（版本 2）停在第 13 回合：期中未發生，不被誤標成已完成', () => {
        const fresh = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        fresh.currentTurn = 13;
        const loaded = load(fresh);
        assert.equals(undefined, loaded.midtermDone, '新制不標期中已完成');
        const play = playUntil(loaded, ACADEMY_MIDTERM_TURN + 1);
        assert.isTrue(play.kinds.indexOf('MIDTERM') >= 0, '新制照常在第 18 回合掛期中');
    });

    suite.test('新制無版本欄位（#3840 前存檔）第 15 回合：不標期中已完成，仍掛第 18 回合期中', () => {
        const raw = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        delete raw.academyScheduleVersion;
        raw.currentTurn = 15;
        const loaded = load(raw);
        assert.equals(undefined, loaded.midtermDone, '不誤標期中');
        assert.equals(2, loaded.academyScheduleVersion, '補上版本');
        const play = playUntil(loaded, ACADEMY_MIDTERM_TURN + 1);
        assert.isTrue(play.kinds.indexOf('MIDTERM') >= 0, '第 18 回合照掛期中');
    });

    suite.test('新制無版本欄位第 25 回合（已有第 18 回合期中紀事）：不標弱冠已完成，仍掛第 27 回合弱冠', () => {
        const raw = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        delete raw.academyScheduleVersion;
        raw.currentTurn = 25;
        raw.midtermDone = true;
        raw.chronicles = [{ turn: 18, kind: 'MIDTERM_CHOICE', title: '期中考評', description: '', highlightScore: 1 }, { turn: 18, kind: 'GODDESS_PRAYER', title: '女神祈禱', description: '', highlightScore: 2 }];
        const loaded = load(raw);
        assert.equals(undefined, loaded.comingOfAgeDone, '不誤標弱冠');
        assert.equals(2, loaded.academyScheduleVersion, '補上版本');
        const play = playUntil(loaded, ACADEMY_COMING_OF_AGE_TURN);
        assert.isTrue(play.kinds.indexOf('COMING_OF_AGE') >= 0, '第 27 回合照掛弱冠');
    });

    suite.test('已有版本欄位的存檔：遷移不動里程碑', () => {
        const raw = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        raw.currentTurn = 25;
        raw.chronicles = [{ turn: 12, kind: 'MIDTERM_CHOICE', title: '期中考評', description: '', highlightScore: 1 }];
        const loaded = load(raw);
        assert.equals(undefined, loaded.midtermDone, '有版本就不依舊紀事推算');
        assert.equals(undefined, loaded.comingOfAgeDone, '有版本就不標弱冠');
    });

    suite.test('舊制特徵：年 3 祈禱紀錄也能判為舊制，且重複遷移結果不變', () => {
        const once = load(legacySave(25, [1, 2, 3]));
        assert.equals(true, once.comingOfAgeDone, '舊制標弱冠');
        const twice = load(JSON.parse(JSON.stringify(once)) as Record<string, unknown>);
        assert.equals(JSON.stringify(once), JSON.stringify(twice), '冪等');
    });

    return suite;
}
