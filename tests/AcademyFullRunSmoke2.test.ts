/**
 * AcademyFullRunSmoke2 — 學府整局純邏輯冒煙第二版（smoke2，12/10b 兩學年制）
 *
 * 與 AcademyFullRunSmoke（舊版，不動）分開：這一版專門釘住幾項玩家會直接感受到的規則：
 * 1. 期中目標總和 600（期中回合只判一次）
 * 2. 傳承爆發只在第 10、28 回合各一次
 * 3. 彩圈整局 6～10 次，且第 6 回合前至少 1 次
 * 4. 外出：每季最多一次、四去處輪用，並寫進外出紀錄
 * 5. 學識點買戰法可行；奧義會被擋、餘額不動
 * 6. 童言觸發：同一人同一條目不重複寫入圖鑑
 * 7. 結業結算：祈禱→評級→師恩→因子，評級落在 S／A／B／C
 *
 * 固定種子；整局跑兩次，結果必須相同。純邏輯，不依賴 cc。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    ACADEMY_GROWTH_RULES, midtermGoalMet, seasonIndexOf,
} from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    ACADEMY_SETTLE_ORDER, settleAcademyGraduation, type AcademyGraduationSettleResult,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import {
    ACADEMY_TUNING, academyNegativeStatuses, createAcademySnapshot, resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { rainbowTotalOf, stationAcademyCourses } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import {
    normalizeOutingUsedSeasons, outingBlockReason, recuperateBlockReason,
} from '../assets/scripts/core/systems/nurture/AcademyOutingRecuperate';
import { ACADEMY_OUTING_PLACE_IDS, outingPlaceKeyOf } from '../assets/scripts/core/systems/nurture/AcademyOutingPlaces';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { buyTactic, createKnowledgeShopState } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeShop';
import { quoteTacticPrice } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import {
    normalizeKidQuoteTriggerConfig, rollKidQuoteTrigger, type KidQuoteCandidate, type KidQuoteEvent,
} from '../assets/scripts/core/systems/nurture/AcademyKidQuoteTrigger';
import { buildAcademyWhimsyCollectionDef, type WhimsyUnlockWrite } from '../assets/scripts/shared/collection/AcademyWhimsyCollection';
import { EMPTY_COLLECTION_STATE, stateKey, type CollectionStateV1 } from '../assets/scripts/shared/collection/CollectionRules';
import {
    ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, ACADEMY_YEARS, ACADEMY_YEAR_TURNS, AcademyControlMode, AcademyId,
    type AcademyStateSnapshot, type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const SMOKE2_SEED = 'smoke2-36-0001';
const SMOKE2_CHILD_ID = 'child-smoke2';
const SMOKE2_CLAN_UUID = 'clan-smoke2';
const SMOKE2_MENTOR_IDS: readonly string[] = ['xun-yu', 'guo-jia', 'chen-qun'];
const SMOKE2_BOND = 40;
const SMOKE2_START: Readonly<Record<AcademyStatKey, number>> = { str: 120, lea: 110, int: 130, pol: 100, cha: 115 };
const SMOKE2_MAX_STEPS = 800;
const RECUPERATE_BELOW_ENERGY = 40;
/** 期中目標總和（使用者裁定 12/12：600） */
const MIDTERM_TOTAL = 600;
/** 傳承爆發回合（12/11 使用者裁定：第 10、28 回合） */
const BURST_TURNS: readonly number[] = [10, 28];
/** 彩圈整局次數區間（12/10 規格：6～10） */
const RAINBOW_MIN = 6;
const RAINBOW_MAX = 10;
const RAINBOW_BEFORE_TURN = 6;
const SECRET_TACTIC_ID = 'tactic-tpl-cao-cao-ult-control';
const PLAIN_TACTIC_ID = 'tactic-smoke2-plain';
const KID_PERSONALITY = 'Wise' as const;
const KID_OWNERS: readonly string[] = ['parent-smoke2', 'teacher-smoke2-a', 'teacher-smoke2-b'];

interface OutingRecord { turn: number; seasonIndex: number; place: string; placeKey: string | null; usedSeasons: number[] }
interface InterruptRecord { kind: string; turn: number; totalAtInterrupt: number; grade: 'MET' | 'MISSED' | null }
interface KidEventRecord { turn: number; event: KidQuoteEvent }

interface Smoke2Run {
    snap: AcademyStateSnapshot;
    steps: number;
    trains: number;
    outings: OutingRecord[];
    interrupts: InterruptRecord[];
    rainbowTurns: number[];
    kidEvents: KidEventRecord[];
    mentorIds: string[];
    specialtyMentors: { id: string; bond: number; specialty: AcademyStatKey }[];
}

function enrollSmoke2(): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: SMOKE2_SEED, clanUuid: SMOKE2_CLAN_UUID, childId: SMOKE2_CHILD_ID, academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { ...SMOKE2_START }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = SMOKE2_MENTOR_IDS.map((id) => ({
        ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!,
        initialBond: SMOKE2_BOND,
    }));
    const assigned = assignYingchuanMentors(base, defs);
    // 傳承爆發輸入：與引擎測試同形狀，固定種子
    return {
        ...assigned,
        lineageBurst: {
            policy: 'steady',
            saveSeed: 4242,
            childKey: 'smoke2-kid',
            contributors: [
                { sourceId: 'T1', role: 'teacher', attr: 'int', compatTotal: 0, hasSecret: true },
                { sourceId: 'G1', role: 'grand', attr: 'str', compatTotal: 0, hasSecret: false },
            ],
        },
    };
}

function sumStats(stats: Readonly<Record<AcademyStatKey, number>>): number {
    let total = 0;
    for (const k of ACADEMY_STAT_KEYS) total += stats[k];
    return total;
}

function countKind(s: AcademyStateSnapshot, kind: string): number {
    return s.chronicles.filter((c) => (c as { kind?: unknown }).kind === kind).length;
}

/** 依站位挑彩圈最多、加成最高的一維（與其他整局冒煙同一規則） */
function bestSpecialtyStat(s: AcademyStateSnapshot): AcademyStatKey {
    const station = stationAcademyCourses(s);
    const score = (k: AcademyStatKey): number => station[k].mentors.filter((m) => m.isSpecialty).length * 1000 + station[k].bonusPct;
    let best: AcademyStatKey = ACADEMY_STAT_KEYS[0];
    for (const key of ACADEMY_STAT_KEYS) {
        if (score(key) > score(best)) best = key;
    }
    return best;
}

function specialtyMentorsOf(s: AcademyStateSnapshot): { id: string; bond: number; specialty: AcademyStatKey }[] {
    const station = stationAcademyCourses(s);
    const seen = new Set<string>();
    const out: { id: string; bond: number; specialty: AcademyStatKey }[] = [];
    for (const key of ACADEMY_STAT_KEYS) {
        for (const m of station[key].mentors) {
            if (!m.isSpecialty || seen.has(m.id)) continue;
            seen.add(m.id);
            out.push({ id: m.id, bond: m.bond, specialty: key });
        }
    }
    return out;
}

/** 單次整局：只用引擎公開入口 resolveAcademyAction 推進，策略固定（同一種子永遠同結果） */
function driveSmoke2(): Smoke2Run {
    let s = enrollSmoke2();
    const need = ACADEMY_GROWTH_RULES.energy.trainCost.max + ACADEMY_TUNING.midtermBalanceExtraEnergy;
    const specialtyMentors = specialtyMentorsOf(s);
    const run: Smoke2Run = {
        snap: s, steps: 0, trains: 0, outings: [], interrupts: [], rainbowTurns: [], kidEvents: [],
        mentorIds: SMOKE2_MENTOR_IDS.slice(), specialtyMentors,
    };
    for (; run.steps < SMOKE2_MAX_STEPS && !s.graduated; run.steps++) {
        const turn = s.currentTurn;

        if (s.pendingInterrupt) {
            const kind = s.pendingInterrupt;
            const totalAtInterrupt = sumStats(s.stats);
            const option = s.interruptOptions[0];
            s = resolveAcademyAction(s, option === undefined
                ? { actionType: 'RESOLVE_INTERRUPT' }
                : { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option }, YINGCHUAN_GIMMICK);
            run.interrupts.push({ kind, turn, totalAtInterrupt, grade: null });
            if (kind === 'MIDTERM') run.kidEvents.push({ turn, event: 'exam' });
            continue;
        }
        if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
            continue;
        }

        const view = { outingUsedSeasons: normalizeOutingUsedSeasons(s.outingUsedSeasons), negativeStatuses: academyNegativeStatuses(s) };
        const seasonIndex = seasonIndexOf(turn);

        if (s.energy < RECUPERATE_BELOW_ENERGY && recuperateBlockReason(view) === null) {
            s = resolveAcademyAction(s, { actionType: 'RECUPERATE' }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (outingBlockReason(view, seasonIndex + 1) === null) {
            const place = ACADEMY_OUTING_PLACE_IDS[run.outings.length % ACADEMY_OUTING_PLACE_IDS.length];
            s = resolveAcademyAction(s, { actionType: 'OUTING', selectedOptionId: place }, YINGCHUAN_GIMMICK);
            run.outings.push({
                turn, seasonIndex, place, placeKey: s.lastOutingEvent?.placeKey ?? null,
                usedSeasons: normalizeOutingUsedSeasons(s.outingUsedSeasons),
            });
            run.kidEvents.push({ turn, event: 'outing' });
            continue;
        }
        if (s.energy < need) {
            s = resolveAcademyAction(s, { actionType: 'REST' }, YINGCHUAN_GIMMICK);
            continue;
        }

        const rainbowBefore = rainbowTotalOf(s);
        const failedBefore = countKind(s, 'TRAIN_FAILED');
        s = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: bestSpecialtyStat(s) }, YINGCHUAN_GIMMICK);
        run.trains++;
        if (rainbowTotalOf(s) > rainbowBefore) run.rainbowTurns.push(turn);
        if (countKind(s, 'TRAIN_FAILED') > failedBefore) run.kidEvents.push({ turn, event: 'trainingFail' });
    }
    assert.isTrue(s.graduated, `未在 ${SMOKE2_MAX_STEPS} 步內結業（停在第 ${s.currentTurn} 回合）`);
    run.snap = s;
    return run;
}

let cachedRun: Smoke2Run | null = null;
function smoke2Run(): Smoke2Run {
    if (cachedRun === null) cachedRun = driveSmoke2();
    return cachedRun;
}

function fingerprint(run: Smoke2Run): string {
    return JSON.stringify({
        stats: ACADEMY_STAT_KEYS.map((k) => run.snap.stats[k]),
        rainbow: rainbowTotalOf(run.snap),
        rainbowTurns: run.rainbowTurns,
        chronicles: run.snap.chronicles.length,
        ledger: run.snap.knowledgeLedger?.balance ?? null,
        outings: run.outings.map((o) => [o.turn, o.place]),
    });
}

/**
 * 童言圖鑑：整局 36 回合都擲一次（有真實事件的回合用真實事件，其餘回合以「訓練失敗」機率擲），
 * 寫入條目用真實設定檔；每擲一次就把寫入套回狀態，讓後續回合看得到已收錄的條目。
 */
function runKidQuotes(run: Smoke2Run): { writes: WhimsyUnlockWrite[]; triggered: number } {
    const eventByTurn = new Map<number, KidQuoteEvent>();
    for (const rec of run.kidEvents) eventByTurn.set(rec.turn, rec.event);
    const rounds: { turn: number; event: KidQuoteEvent }[] = [];
    for (let turn = 1; turn <= ACADEMY_TOTAL_TURNS; turn++) {
        rounds.push({ turn, event: eventByTurn.get(turn) ?? 'trainingFail' });
    }
    const whimsy = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'academy-whimsy-config.json'), 'utf8')) as {
        collectionId: string;
        entries: { id: string; category: string }[];
    };
    const cfg = normalizeKidQuoteTriggerConfig(JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'academy-kid-quote-trigger.json'), 'utf8')) as unknown);
    const candidates: KidQuoteCandidate[] = whimsy.entries.map((e) => ({ id: e.id, category: e.category }));
    const def = buildAcademyWhimsyCollectionDef(whimsy.collectionId, whimsy.entries);
    let state: CollectionStateV1 = EMPTY_COLLECTION_STATE;
    const writes: WhimsyUnlockWrite[] = [];
    let triggered = 0;
    for (const rec of rounds) {
        const result = rollKidQuoteTrigger({
            event: rec.event, personality: KID_PERSONALITY, worldSeed: SMOKE2_SEED, childId: SMOKE2_CHILD_ID,
            incarnation: 1, round: rec.turn, owners: KID_OWNERS,
        }, state, def, candidates, cfg);
        if (!result.triggered) continue;
        triggered++;
        for (const w of result.writes) {
            writes.push(w);
            const key = stateKey(def, w.subject);
            state = { ...state, unlocked: { ...state.unlocked, [key]: [...(state.unlocked[key] ?? []), w.entryId] } };
        }
    }
    return { writes, triggered };
}

function generalFor(): GeneralConfig {
    return { id: SMOKE2_CHILD_ID, name: '少主', str: 0, lea: 0, int: 0, pol: 0, cha: 0 } as unknown as GeneralConfig;
}

export function createAcademyFullRunSmoke2Suite(): TestSuite {
    const suite = new TestSuite('AcademyFullRunSmoke2 (學府整局純邏輯冒煙第二版 smoke2)');

    suite.test('期中目標判定：總和 600 達標、599 未達標（純判定式）', () => {
        assert.equals(MIDTERM_TOTAL, ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast, '期中目標總和應為 600');
        const at = (total: number): Record<AcademyStatKey, number> => ({ str: total, lea: 0, int: 0, pol: 0, cha: 0 });
        assert.isTrue(midtermGoalMet(at(MIDTERM_TOTAL)), '總和 600 應達標');
        assert.isFalse(midtermGoalMet(at(MIDTERM_TOTAL - 1)), '總和 599 應未達標');
    });

    suite.test('期中考只觸發一次，在期中回合；達標與否與觸發時的五維總和一致', () => {
        const run = smoke2Run();
        const midterms = run.interrupts.filter((h) => h.kind === 'MIDTERM');
        assert.equals(1, midterms.length, '期中考打斷點應只觸發一次');
        assert.equals(ACADEMY_GROWTH_RULES.midtermGoal.turn, midterms[0].turn, '期中考應在期中回合');
        const met = run.snap.chronicles.filter((c) => c.kind === 'MIDTERM_MET').length;
        const missed = run.snap.chronicles.filter((c) => c.kind === 'MIDTERM_MISSED').length;
        assert.equals(1, met + missed, '期中判定紀錄應恰一筆（達標或未達標）');
        if (met === 1) {
            assert.isTrue(midterms[0].totalAtInterrupt >= MIDTERM_TOTAL, `判定為達標，但期中總和僅 ${midterms[0].totalAtInterrupt}`);
            assert.isFalse(run.snap.midtermMissed === true, '達標不應留下未達標旗標');
        } else {
            assert.isTrue(midterms[0].totalAtInterrupt < MIDTERM_TOTAL, `判定為未達標，但期中總和已 ${midterms[0].totalAtInterrupt}`);
            assert.isTrue(run.snap.midtermMissed === true, '未達標應留下旗標');
        }
    });

    suite.test('傳承爆發只在第 10、28 回合各一次，共兩筆編年，且不重複結算', () => {
        const run = smoke2Run();
        assert.equals(JSON.stringify([...BURST_TURNS]), JSON.stringify(run.snap.burstState?.done ?? []), '爆發回合應為 10、28');
        const bursts = run.snap.chronicles.filter((c) => c.kind === 'LINEAGE_BURST');
        assert.equals(BURST_TURNS.length, bursts.length, '傳承爆發編年應恰兩筆');
        assert.equals(JSON.stringify([...BURST_TURNS]), JSON.stringify(bursts.map((c) => c.turn)), '爆發編年回合應為 10、28');
        assert.equals(BURST_TURNS.length, run.snap.burstState?.history.length ?? 0, '爆發歷史應恰兩筆');
    });

    suite.test('彩圈整局 6～10 次，且第 6 回合前至少 1 次', () => {
        const run = smoke2Run();
        const total = rainbowTotalOf(run.snap);
        assert.inRange(total, RAINBOW_MIN, RAINBOW_MAX, `彩圈整局次數 ${total} 不在 ${RAINBOW_MIN}～${RAINBOW_MAX}`);
        assert.equals(total, run.rainbowTurns.length, '彩圈次數應等於逐回合記到的彩圈訓練次數');
        assert.isTrue(run.rainbowTurns.length > 0 && run.rainbowTurns[0] < RAINBOW_BEFORE_TURN, `第 ${RAINBOW_BEFORE_TURN} 回合前應至少 1 次彩圈，實際首次於 ${run.rainbowTurns[0]}`);
    });

    suite.test('外出：每季最多一次、四去處依序輪用，外出紀錄的去處與季序正確', () => {
        const run = smoke2Run();
        assert.isTrue(run.outings.length >= 1, '整局應至少一次外出');
        assert.isTrue(run.outings.length <= ACADEMY_TOTAL_TURNS / ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason, '外出次數不得超過季數');
        const seasons = run.outings.map((o) => o.seasonIndex);
        assert.equals(new Set(seasons).size, seasons.length, '同一季不得外出兩次');
        run.outings.forEach((o, i) => {
            assert.equals(ACADEMY_OUTING_PLACE_IDS[i % ACADEMY_OUTING_PLACE_IDS.length], o.place, `第 ${i + 1} 次外出去處應依序輪用`);
            assert.equals(outingPlaceKeyOf(o.place as (typeof ACADEMY_OUTING_PLACE_IDS)[number]), o.placeKey, `第 ${o.turn} 回合外出紀錄去處鍵不符`);
            assert.isTrue(o.usedSeasons.indexOf(o.seasonIndex + 1) >= 0, `第 ${o.turn} 回合外出後本季未記為已用`);
        });
    });

    suite.test('學識點買戰法：餘額足夠時扣點並學會；奧義會被擋、餘額與學會清單都不變', () => {
        const run = smoke2Run();
        const ledger = run.snap.knowledgeLedger;
        assert.isTrue(ledger !== undefined, '整局結束應有學識點帳本');
        const price = quoteTacticPrice('small', { purchasesThisSeason: 0 });
        const shop = createKnowledgeShopState(ledger!);
        assert.isTrue(shop.ledger.balance >= price, `餘額 ${shop.ledger.balance} 不足以買一本 ${price}`);
        const bought = buyTactic(shop, { tacticId: PLAIN_TACTIC_ID, tier: 'small', turn: run.snap.currentTurn });
        assert.isTrue(bought.ok, '一般戰法應買成功');
        if (bought.ok) {
            assert.equals(shop.ledger.balance - price, bought.state.ledger.balance, '買戰法扣學識點');
            assert.isTrue(bought.state.learnedTactics.indexOf(PLAIN_TACTIC_ID) >= 0, '學會清單應含新戰法');
        }
        const blocked = buyTactic(shop, { tacticId: SECRET_TACTIC_ID, tier: 'small', secretIds: [SECRET_TACTIC_ID] });
        assert.isFalse(blocked.ok, '奧義不可用學識點買');
        if (!blocked.ok) assert.equals('secret', blocked.reason, '擋下原因應為奧義');
        assert.equals(shop.ledger.balance, blocked.state.ledger.balance, '被擋時餘額不動');
        assert.equals(0, blocked.state.learnedTactics.length, '被擋時不寫入學會清單');
    });

    suite.test('童言觸發：整局有觸發，且同一人同一條目不會重複寫入圖鑑', () => {
        const run = smoke2Run();
        const { writes, triggered } = runKidQuotes(run);
        assert.isTrue(triggered >= 1, '整局應至少觸發一次童言');
        const keys = writes.map((w) => `${w.subject}|${w.entryId}`);
        assert.equals(keys.length, new Set(keys).size, `童言寫入重複：${keys.length - new Set(keys).size} 筆`);
        for (const w of writes) {
            assert.isTrue(KID_OWNERS.indexOf(w.subject) >= 0, `寫入對象 ${w.subject} 不在解鎖對象內`);
        }
    });

    suite.test('結業結算：步驟依 祈禱→評級→師恩→因子 順序，評級落在 S／A／B／C，快照標為結業', () => {
        const run = smoke2Run();
        assert.isTrue(run.snap.graduated, '應已結業');
        assert.equals(ACADEMY_TOTAL_TURNS, run.snap.currentTurn, '結業應在第 36 回合');
        assert.equals(ACADEMY_YEARS * ACADEMY_YEAR_TURNS, ACADEMY_TOTAL_TURNS, '兩學年合計應為總回合數');
        const result: AcademyGraduationSettleResult = settleAcademyGraduation(generalFor(), run.snap, {
            year: ACADEMY_YEARS, prayerMentors: run.specialtyMentors, isFinalYear: true,
        });
        assert.equals(JSON.stringify([...ACADEMY_SETTLE_ORDER]), JSON.stringify(result.steps.map((s) => s.id)), '結算步驟順序不符');
        assert.equals(JSON.stringify([1, 2, 3, 4]), JSON.stringify(result.steps.map((s) => s.order)), '結算步驟編號應為 1～4');
        assert.isTrue(['S', 'A', 'B', 'C'].indexOf(result.rating.grade) >= 0, `評級 ${String(result.rating.grade)} 不在 S/A/B/C`);
        assert.equals(midtermMissRatingDeduction(run.snap.midtermMissed), result.rating.deduction, '扣分與期中旗標一致');
        assert.isTrue(result.snapshot.graduated === true, '結算後快照應為結業');
    });

    suite.test('女神祈禱每學年一次：第 18、36 回合各一筆年鑑', () => {
        const run = smoke2Run();
        const prayers = run.snap.chronicles.filter((c) => c.kind === 'GODDESS_PRAYER');
        assert.equals(ACADEMY_YEARS, prayers.length, '祈禱應恰 2 次');
        assert.equals(JSON.stringify([ACADEMY_YEAR_TURNS, ACADEMY_TOTAL_TURNS]), JSON.stringify(prayers.map((c) => c.turn)), '祈禱回合應為 18、36');
    });

    suite.test('整局固定種子：兩次跑出的結果指紋完全相同', () => {
        const first = smoke2Run();
        const second = driveSmoke2();
        assert.equals(fingerprint(first), fingerprint(second), '同一種子兩次整局結果應一致');
    });

    return suite;
}
