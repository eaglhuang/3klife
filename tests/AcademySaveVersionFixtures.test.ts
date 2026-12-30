/**
 * AcademySaveVersionFixtures：學府存檔「格式版本」假檔載入測試（12/01～12/12）。
 *
 * 依 git log 把這段期間學府存檔新增的欄位排成六個版本（每個版本是前一版加上新欄位），
 * 每一版各一份最小假存檔，驗證兩件事：
 * 1. 載入（normalizeAcademyRecord）不拋錯、回有效紀錄，重複載入結果不變。
 * 2. 還沒有的欄位拿到正確的預設值；壞值回預設或被丟掉，不拖垮整份紀錄。
 *
 * 與 AcademyLegacySaveLoad／AcademySaveMigration1211／1212 不重複的部分：
 * 這裡按「版本先後」串成一條鏈，並補上它們沒涵蓋的欄位（seasonEventDoneIds、rivalRecords、
 * academyGuide、facilityLevel／seasonTrainTurns、opportunity 三欄、courseResidentBonds、
 * academyHintCounts／Candidates、rainbow 欄位、lastTrainFx、midtermMissed 字串旗標）。
 */
import { assert, TestSuite } from './TestRunner';
import { normalizeAcademyRecord, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { ACADEMY_SCHEDULE_VERSION } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { normalizeOnboardingDone } from '../assets/scripts/core/systems/nurture/AcademyOnboardingGuide';
import { readAcademyGuideProgress } from '../assets/scripts/core/systems/nurture/AcademyGuideSteps';
import { readOpportunityState } from '../assets/scripts/core/systems/nurture/AcademyOpportunitySkill';
import { createInjury } from '../assets/scripts/core/systems/nurture/AcademyInjury';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';

const TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as unknown as GameTimeState;

type Fields = Record<string, unknown>;

/** 12/01 基底：學制版本已是現行、只有當時就有的核心欄位 */
function baseSnapshot(): Fields {
    return {
        schemaVersion: 1,
        childId: 'child-fx',
        clanUuid: 'clan-fx',
        academyId: 'YINGCHUAN',
        prngSeedHex: '0badf00d',
        currentTurn: 10,
        energy: 80,
        stepIndex: 2,
        stats: { str: 50, lea: 51, int: 52, pol: 53, cha: 54 },
        learnedTactics: [],
        learnedTraits: [],
        chronicles: [],
        interruptOptions: [],
        graduated: false,
        gimmickStatePayload: {},
        academyScheduleVersion: ACADEMY_SCHEDULE_VERSION,
    };
}

interface Stage {
    readonly label: string;
    /** 這一版新增的欄位（與前一版疊加） */
    readonly add: Fields;
}

const STAGES: readonly Stage[] = [
    { label: '12/01 基底', add: {} },
    { label: '12/04 季事件歷史', add: { seasonEventDoneIds: ['SE_FX_A'] } },
    {
        label: '12/08 家學等級、季訓練回合、季初機遇',
        add: { facilityLevel: 2, seasonTrainTurns: 3, opportunitySkill: { grantedSeasons: [1] }, opportunityTriggeredSeason: 1 },
    },
    { label: '12/09 季訓練分科、夏訓', add: { seasonTrainByStat: { str: 2, lea: 1 }, summerCamp: null } },
    {
        label: '12/11 新手引導、阿米導覽進度',
        add: { onboardingDone: ['fx-step-1'], academyGuide: { seenStepIds: ['fx-g1'] } },
    },
    {
        label: '12/12 勁敵、提示計數、旁聽收藏',
        add: {
            rivalRecords: { 'fx-rival-1': { meetCount: 2 } },
            academyHintCounts: { 'fx-hint': 2 },
            academyHintCandidates: ['fx-hint'],
            courseResidentBonds: { 'fx-teacher': 40 },
        },
    },
];

/** 第 i 版假存檔：基底加上 0..i 版的新欄位（深複製，避免測試間互相污染） */
function committedAt(index: number): Fields {
    const snap = baseSnapshot();
    for (let i = 0; i <= index; i++) Object.assign(snap, JSON.parse(JSON.stringify(STAGES[i].add)));
    return snap;
}

/** 新手引導 onboardingDone 放在紀錄層（不在快照裡），其餘欄位都在快照內 */
function recordOf(fields: Fields): Record<string, unknown> {
    const { onboardingDone, ...committed } = fields;
    return { committed, before: null, action: null, acknowledged: true, ...(onboardingDone !== undefined ? { onboardingDone } : {}) };
}

function loadOrFail(committed: Fields): PersistedAcademyRecord {
    const out = normalizeAcademyRecord(recordOf(committed), TIME);
    if (!out) throw new Error('有效的假存檔被判為無效（回 null）');
    return out;
}

function fieldsOf(record: PersistedAcademyRecord): Record<string, unknown> {
    return record.committed as unknown as Record<string, unknown>;
}

export function createAcademySaveVersionFixturesSuite(): TestSuite {
    const suite = new TestSuite('AcademySaveVersionFixtures (學府存檔格式版本假檔)');

    // 每一版：載入不丟錯、原欄位保留、重複載入結果不變
    STAGES.forEach((stage, index) => {
        suite.test(`${stage.label}：載入不丟錯，既有欄位保留`, () => {
            const out = loadOrFail(committedAt(index));
            assert.equals(10, out.committed.currentTurn, '回合數保留');
            assert.equals(50, out.committed.stats.str, '五維保留');
            assert.equals(ACADEMY_SCHEDULE_VERSION, out.committed.academyScheduleVersion, '學制版本維持現行');
        });

        suite.test(`${stage.label}：重複載入結果不變（冪等）`, () => {
            const once = loadOrFail(committedAt(index));
            const twice = normalizeAcademyRecord(JSON.parse(JSON.stringify(once)), TIME);
            assert.isTrue(twice !== null, '第二次載入仍有效');
            assert.equals(JSON.stringify(once), JSON.stringify(twice), '兩次載入結果一致');
        });
    });

    suite.test('12/01 基底：沒有的新欄位維持缺值（不憑空補假值），讀取端自行採預設', () => {
        const c = fieldsOf(loadOrFail(committedAt(0)));
        assert.equals(undefined, c.seasonEventDoneIds, '無季事件歷史時不補陣列');
        assert.equals(undefined, c.rivalRecords, '無勁敵紀錄時不補物件');
        assert.equals(undefined, c.facilityLevel, '無家學等級時不補 0');
        assert.equals(undefined, c.seasonTrainTurns, '無季訓練回合時不補 0');
        assert.equals(undefined, c.opportunitySkill, '無機遇狀態時不補');
        assert.equals(undefined, c.academyGuide, '無導覽進度時不補');
        assert.equals(0, readOpportunityState(c.opportunitySkill).grantedSeasons.length, '機遇讀取端預設為未給予');
    });

    suite.test('12/01 基底：有補值的欄位拿到正確預設（傷勢無傷、學年統計空、五維歷史空、夏訓未開始、新手引導全完成）', () => {
        const c = fieldsOf(loadOrFail(committedAt(0)));
        assert.equals(JSON.stringify(createInjury()), JSON.stringify(c.injury), '傷勢預設為無傷');
        assert.equals(0, Object.keys(c.yearTrainByStat as object).length, '學年訓練統計預設空');
        assert.equals(0, Object.keys(c.yearRingByStat as object).length, '學年彩圈統計預設空');
        assert.equals(0, (c.turnTotalHistory as unknown[]).length, '五維總分歷史預設空');
        assert.equals(null, c.summerCamp, '夏訓預設未開始（null）');
    });

    suite.test('12/09 季訓練分科、無學年統計：學年統計以季訓練紀錄當保守下限', () => {
        const c = fieldsOf(loadOrFail(committedAt(3)));
        const year = c.yearTrainByStat as Record<string, number>;
        assert.equals(2, year.str, '學年力量取本季值');
        assert.equals(1, year.lea, '學年統御取本季值');
        assert.equals(2, Object.keys(year).length, '只帶有訓練過的兩科');
    });

    suite.test('12/04 季事件歷史：原樣保留（連鎖判斷依此陣列，不改寫）', () => {
        const c = fieldsOf(loadOrFail(committedAt(1)));
        assert.equals(JSON.stringify(['SE_FX_A']), JSON.stringify(c.seasonEventDoneIds), '季事件歷史不變');
    });

    suite.test('12/11 新手引導：已完成步驟經白名單過濾，導覽進度讀回一致', () => {
        const c = committedAt(4);
        const loaded = loadOrFail(c);
        assert.equals(JSON.stringify(normalizeOnboardingDone(c.onboardingDone)), JSON.stringify(loaded.onboardingDone), '引導完成步驟與讀取端一致');
        assert.equals(JSON.stringify(readAcademyGuideProgress(c.academyGuide)), JSON.stringify(fieldsOf(loaded).academyGuide), '導覽進度與讀取端一致');
    });

    suite.test('12/12 勁敵與提示：勁敵紀錄原樣保留，提示計數與候選去重後保留', () => {
        const out = fieldsOf(loadOrFail(committedAt(5)));
        assert.equals(JSON.stringify({ 'fx-rival-1': { meetCount: 2 } }), JSON.stringify(out.rivalRecords), '勁敵紀錄不改寫');
        assert.equals(2, (out.academyHintCounts as Record<string, number>)['fx-hint'], '提示計數保留');
        assert.equals(JSON.stringify(['fx-hint']), JSON.stringify(out.academyHintCandidates), '提示候選保留');
        assert.equals(40, (out.courseResidentBonds as Record<string, number>)['fx-teacher'], '旁聽收藏羈絆保留');
    });

    suite.test('壞值（全部欄位型別錯誤）：不拋錯，各欄回預設或被丟掉', () => {
        const bad: Fields = {
            ...committedAt(5),
            facilityLevel: 'x',
            seasonTrainTurns: -1,
            opportunitySkill: 'bad',
            opportunityTriggeredSeason: -2,
            seasonTrainByStat: 'bad',
            academyGuide: 'bad',
            midtermMissed: 'yes',
            courseResidentBonds: { 'a': 150, 'b': -5, 'c': 'x' },
            academyHintCounts: 'bad',
            academyHintCandidates: 'bad',
            rainbowTotalCount: 'x',
            rainbowResonanceDoneIds: 'x',
            lastTrainFx: { mentorIds: 'x', bondChanges: [] },
        };
        let out: PersistedAcademyRecord | null = null;
        assert.doesNotThrow(() => { out = normalizeAcademyRecord(recordOf(bad), TIME); });
        assert.isTrue(out !== null, '壞值不讓整份紀錄失效');
        const c = fieldsOf(out!);
        assert.equals(undefined, c.facilityLevel, '非法家學等級丟掉');
        assert.equals(undefined, c.seasonTrainTurns, '負的季回合丟掉');
        assert.equals(0, readOpportunityState(c.opportunitySkill).grantedSeasons.length, '壞機遇狀態讀成未給予');
        assert.equals(undefined, c.opportunityTriggeredSeason, '負的判定季丟掉');
        assert.equals(0, Object.keys(c.seasonTrainByStat as object).length, '壞的季訓練統計回空');
        assert.equals(JSON.stringify(readAcademyGuideProgress(undefined)), JSON.stringify(c.academyGuide), '壞導覽進度回預設');
        assert.equals(undefined, c.midtermMissed, '期中旗標字串 yes 丟掉（視為達標，不誤扣分）');
        assert.equals(100, (c.courseResidentBonds as Record<string, number>).a, '羈絆超過 100 夾到 100');
        assert.equals(0, (c.courseResidentBonds as Record<string, number>).b, '羈絆負數夾到 0');
        assert.equals(undefined, (c.courseResidentBonds as Record<string, number>).c, '羈絆非數字的項目丟掉');
        assert.equals(undefined, c.academyHintCounts, '壞的提示計數丟掉');
        assert.equals(undefined, c.academyHintCandidates, '壞的提示候選丟掉');
        assert.equals(0, c.rainbowTotalCount, '壞的彩圈總數回 0');
        assert.equals(0, (c.rainbowResonanceDoneIds as unknown[]).length, '壞的彩圈已共鳴清單回空');
        assert.equals(undefined, c.lastTrainFx, '壞的演出資料丟掉，不影響修業進度');
    });

    suite.test('壞值：提示候選去重、丟掉空白與非字串項目', () => {
        const out = fieldsOf(loadOrFail({ ...committedAt(5), academyHintCandidates: ['a', 'a', '', 7, 'b'] }));
        assert.equals(JSON.stringify(['a', 'b']), JSON.stringify(out.academyHintCandidates), '去重後只留合法字串');
    });

    suite.test('壞值：期中旗標字串 false 讀回布林 false，不被丟掉', () => {
        const out = fieldsOf(loadOrFail({ ...committedAt(0), midtermMissed: 'false' }));
        assert.equals(false, out.midtermMissed, '字串 false 視為未未達標');
    });

    return suite;
}
