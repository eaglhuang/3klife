/**
 * AcademyFullYearIntegration2 — 學府「一整年」串接測試第二批（yeartest2，12/10）
 *
 * 接在 AcademyFullYearIntegration（yeartest）之後，串起 12/09 當天新合併的規則：
 * 整年累計 tallyYearTrain／tallyYearRing → 學年末先祈禱再評級 settleYearEndPrayer（含結業年）→
 * 期中未達標扣分 → 學識點帳本 → 師恩 → 外出相遇 → 台詞庫取句 → 受傷 → 結業因子傳承。
 *
 * 只斷言各步資料互相銜接（快照欄位、只增不減、五維上限 500、舊存檔缺欄位不報錯）。
 * 接不起來的地方不在這裡修，列在 PR 描述；測試側的膠水標註「測試膠水」。
 *
 * 純邏輯，不依賴 cc。Unity 對照：EditMode 測試把同一局的快照依序餵給多個純計算器並檢查不變量。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { driveYear } from './AcademyFullYearIntegration.test';
import { AcademyLineBank, type DialogueLibraryPayload } from '../assets/scripts/core/dialogue/AcademyLineBank';
import contextCatalog from '../assets/resources/data/academy-lines/academy-line-contexts.json';
import libraryJson from '../assets/resources/data/academy-lines/academy-lines.library.json';
import { readGoddessPrayerResults } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { academyGradeOf, academyRatingScore, applyAcademyGraduation, midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { readYearTally, resetYearTally, settleYearEndPrayer, tallyYearRing, tallyYearTrain } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
import {
    createKnowledgeLedger, earnKnowledge, fromSkillPointLedger, readKnowledgeLedger, spendKnowledge, toSkillPointLedger,
    KNOWLEDGE_SOURCES, type AcademyKnowledgeLedger,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { ACADEMY_MENTOR_GRATITUDE_CONFIG, computeMentorGratitude, readMentorGratitude } from '../assets/scripts/core/systems/nurture/AcademyMentorGratitude';
import { ACADEMY_OUTING_ENCOUNTER_RULES, encounterChancePct, rollAcademyOutingEncounter } from '../assets/scripts/core/systems/nurture/AcademyOutingEncounter';
import { ACADEMY_INJURY_RULES, createInjury, injuryFailBonusPct, isInjured, readAcademyInjury, rollSprain, tickInjuryTurn } from '../assets/scripts/core/systems/nurture/AcademyInjury';
import { inheritAcademyFactors, DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyFactorInheritance';
import type { AcademyFactorRecord } from '../assets/scripts/core/systems/nurture/AcademyGraduationFactors';
import { readAcademyPoints } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import {
    ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

const SEED = 'yeartest2-01';
const BOND = 40;
const LIBRARY = libraryJson as unknown as DialogueLibraryPayload;
const PERSONALITIES: readonly string[] = (contextCatalog as unknown as { personalities: string[] }).personalities;
const CONTEXTS: ReadonlyArray<{ contextKey: string }> = (contextCatalog as unknown as { contexts: Array<{ contextKey: string }> }).contexts;
const OUTING_PLACES: readonly string[] = Object.keys(ACADEMY_OUTING_ENCOUNTER_RULES.places);
const CANDIDATES: readonly string[] = ['xun-yu', 'guo-jia', 'chen-qun'];
const LEGACY_FIELDS: readonly string[] = [
    'yearTrainByStat', 'yearRingByStat', 'midtermMissed', 'injury', 'knowledgeLedger', 'mentorGratitude',
    'goddessPrayer', 'summerCamp', 'academyPoints', 'graduatedFactors', 'mood', 'inheritSeedHex',
];

let cachedBase: ReturnType<typeof driveYear> | null = null;
function baseRun(): ReturnType<typeof driveYear> {
    if (!cachedBase) cachedBase = driveYear(SEED, BOND);
    return cachedBase;
}

/** 測試膠水：把呼叫端計好的整年訓練與彩圈次數，逐次用 tallyYearTrain／tallyYearRing 記進快照（引擎尚未呼叫） */
function withYearTally(run: ReturnType<typeof driveYear>): AcademyStateSnapshot {
    let snap = run.snap;
    for (const key of ACADEMY_STAT_KEYS) {
        for (let i = 0; i < run.trainByStat[key]; i++) snap = tallyYearTrain(snap, key);
        for (let i = 0; i < run.ringByStat[key]; i++) snap = tallyYearRing(snap, key);
    }
    return snap;
}

function legacyOf(snap: AcademyStateSnapshot): AcademyStateSnapshot {
    const copy = { ...snap } as Record<string, unknown>;
    for (const f of LEGACY_FIELDS) delete copy[f];
    return copy as unknown as AcademyStateSnapshot;
}

function bondsOf(run: ReturnType<typeof driveYear>): Record<string, number> {
    const bonds: Record<string, number> = {};
    for (const m of run.mentors) { if (m.id !== undefined) bonds[m.id] = m.bond; }
    return bonds;
}

function statSum(stats: Readonly<Record<AcademyStatKey, number>>): number {
    return ACADEMY_STAT_KEYS.reduce((a, k) => a + stats[k], 0);
}

export function createAcademyFullYearIntegration2Suite(): TestSuite {
    const suite = new TestSuite('AcademyFullYearIntegration2 (學府一整年串接第二批 yeartest2)');

    suite.test('整年累計：tallyYearTrain／tallyYearRing 與整年計數一致、不改原快照、重置歸零、舊存檔缺欄位為空', () => {
        const run = baseRun();
        const tallied = withYearTally(run);
        assert.isTrue(tallied !== run.snap, '累計後應為新物件');
        assert.isTrue(run.snap.yearTrainByStat === undefined, '原快照不應被改動');
        const { trainCounts, ringCounts } = readYearTally(tallied);
        for (const k of ACADEMY_STAT_KEYS) {
            assert.equals(run.trainByStat[k], trainCounts[k] ?? 0, `${k} 訓練累計與整年計數不符`);
            assert.equals(run.ringByStat[k], ringCounts[k] ?? 0, `${k} 彩圈累計與整年計數不符`);
        }
        const trainSum = ACADEMY_STAT_KEYS.reduce((a, k) => a + (trainCounts[k] ?? 0), 0);
        assert.equals(run.trains, trainSum, '整年訓練累計加總應等於訓練次數');
        const reset = resetYearTally(tallied);
        assert.equals(0, Object.keys(readYearTally(reset).trainCounts).length, '重置後訓練累計應為空');
        assert.equals(0, Object.keys(readYearTally(reset).ringCounts).length, '重置後彩圈累計應為空');
        const old = legacyOf(run.snap);
        assert.equals(0, Object.keys(readYearTally(old).trainCounts).length, '舊存檔訓練累計應為空');
        const once = tallyYearTrain(old, 'int');
        assert.equals(1, readYearTally(once).trainCounts.int ?? 0, '舊存檔可直接累計第一次訓練');
    });

    suite.test('學年末先祈禱再評級（含結業年）：評級用祈禱後五維、只增不減、五維不超過 500、同學年不重領', () => {
        const run = baseRun();
        const tallied = withYearTally(run);
        const before = tallied.stats;
        const deduction = midtermMissRatingDeduction(tallied.midtermMissed);
        for (const isFinalYear of [false, true]) {
            const out = settleYearEndPrayer(tallied, { year: 1, isFinalYear, mentors: run.mentors });
            assert.isTrue(out.prayer !== null, `isFinalYear=${isFinalYear} 沒有祈禱結果（每年都要演）`);
            for (const k of ACADEMY_STAT_KEYS) {
                assert.isTrue(out.snapshot.stats[k] >= before[k], `${k} 祈禱後下降`);
                assert.isTrue(out.snapshot.stats[k] <= ACADEMY_STAT_CAP, `${k} 祈禱後 ${out.snapshot.stats[k]} 超過 ${ACADEMY_STAT_CAP}`);
            }
            assert.equals(academyRatingScore(out.snapshot.stats, deduction), out.ratingScore, '評級分數必須用祈禱後五維');
            assert.equals(academyGradeOf(out.snapshot.stats, deduction), out.grade, '評級必須用祈禱後五維');
            assert.isTrue(out.ratingScore >= academyRatingScore(before, deduction), '先祈禱再評級：分數不低於祈禱前');
            assert.equals(1, readGoddessPrayerResults(out.snapshot).length, '祈禱紀錄筆數應為 1');
            const again = settleYearEndPrayer(out.snapshot, { year: 1, isFinalYear, mentors: run.mentors });
            assert.equals(statSum(out.snapshot.stats), statSum(again.snapshot.stats), '同學年重進不應再加五維');
            assert.equals(1, readGoddessPrayerResults(again.snapshot).length, '同學年重進紀錄不應重複');
            assert.equals(out.grade, again.grade, '同學年重進評級應一致');
        }
    });

    suite.test('舊存檔缺欄位走結算：無整年累計、無心情、無期中旗標仍可祈禱與評級，不報錯', () => {
        const run = baseRun();
        const old = legacyOf(run.snap);
        const out = settleYearEndPrayer(old, { year: 1, isFinalYear: true, mentors: run.mentors });
        for (const k of ACADEMY_STAT_KEYS) {
            assert.isTrue(out.snapshot.stats[k] >= old.stats[k] && out.snapshot.stats[k] <= ACADEMY_STAT_CAP, `${k} 超出範圍`);
        }
        assert.equals(academyRatingScore(out.snapshot.stats, 0), out.ratingScore, '舊存檔無扣分');
        assert.isTrue(out.grade === 'S' || out.grade === 'A' || out.grade === 'B' || out.grade === 'C', '評級異常');
    });

    suite.test('期中未達標扣分：固定扣 midtermMissDeduction、不低於 0、達標與舊存檔缺值不扣、扣分不改五維', () => {
        const run = baseRun();
        const tallied = withYearTally(run);
        const deduction = ACADEMY_GROWTH_RULES.rating.midtermMissDeduction;
        assert.isTrue(deduction > 0, '扣分設定應為正整數');
        assert.equals(deduction, midtermMissRatingDeduction(true), '未達標應扣設定值');
        assert.equals(0, midtermMissRatingDeduction(false), '達標不扣');
        assert.equals(0, midtermMissRatingDeduction(undefined), '舊存檔缺值不扣');
        const ok = settleYearEndPrayer({ ...tallied, midtermMissed: false }, { year: 1, isFinalYear: true, mentors: run.mentors });
        const miss = settleYearEndPrayer({ ...tallied, midtermMissed: true }, { year: 1, isFinalYear: true, mentors: run.mentors });
        assert.equals(JSON.stringify(ok.snapshot.stats), JSON.stringify(miss.snapshot.stats), '扣分只影響評級分，不改五維');
        assert.equals(Math.max(0, ok.ratingScore - deduction), miss.ratingScore, '未達標評級分應固定少設定值（不低於 0）');
        assert.isTrue(miss.ratingScore >= 0, '評級分不得為負');
        const zero = academyRatingScore({ str: 0, lea: 0, int: 0, pol: 0, cha: 0 }, deduction);
        assert.equals(0, zero, '零分再扣仍為 0');
    });

    suite.test('學識點帳本：四種來源入帳、兩種用途花費、餘額＝入帳−花費、不足不扣、舊存檔讀為空帳本、可轉接舊帳本', () => {
        let ledger: AcademyKnowledgeLedger = createKnowledgeLedger();
        let earnedTotal = 0;
        KNOWLEDGE_SOURCES.forEach((source, i) => {
            const amount = (i + 1) * 10;
            const r = earnKnowledge(ledger, source, amount, { turn: i + 1 });
            assert.isTrue(r.ok, `${source} 入帳失敗`);
            ledger = r.ledger;
            earnedTotal += amount;
        });
        assert.equals(earnedTotal, ledger.balance, '入帳後餘額');
        assert.equals(KNOWLEDGE_SOURCES.length, ledger.entries.length, '每筆入帳都有明細');
        const tooMuch = spendKnowledge(ledger, 'tactic', ledger.balance + 1);
        assert.isFalse(tooMuch.ok, '餘額不足應被擋下');
        assert.isTrue(tooMuch.ledger === ledger, '餘額不足帳本原樣');
        const s1 = spendKnowledge(ledger, 'tactic', 25, { refId: 'tactic-a' });
        assert.isTrue(s1.ok, '買戰法花費失敗');
        const s2 = spendKnowledge(s1.ledger, 'facility', 15, { refId: 'hall-1' });
        assert.isTrue(s2.ok, '升學堂花費失敗');
        ledger = s2.ledger;
        assert.equals(ledger.earned - ledger.spent, ledger.balance, '餘額必須等於入帳減花費');
        assert.equals(40, ledger.spent, '花費合計');
        let running = 0;
        for (const e of ledger.entries) {
            running += e.kind === 'earn' ? e.amount : -e.amount;
            assert.equals(running, e.balanceAfter, '明細的 balanceAfter 必須逐筆銜接');
        }
        const run = baseRun();
        const stored = { ...run.snap, knowledgeLedger: JSON.parse(JSON.stringify(ledger)) as AcademyKnowledgeLedger };
        assert.equals(ledger.balance, readKnowledgeLedger(stored.knowledgeLedger).balance, '存檔讀回餘額一致');
        assert.equals(0, readKnowledgeLedger(legacyOf(run.snap).knowledgeLedger).balance, '舊存檔缺欄位讀為空帳本');
        assert.equals(0, readKnowledgeLedger({ balance: 5, earned: 1, spent: 0 }).balance, '壞帳本不補點');
        const legacy = toSkillPointLedger(ledger);
        assert.equals(ledger.balance, fromSkillPointLedger(legacy).balance, '轉接舊帳本後餘額一致');
    });

    suite.test('師恩：由結業教官羈絆算出、等級與加成在設定範圍內、同輸入同輸出、存檔讀回一致、舊存檔為 null', () => {
        const run = baseRun();
        const bonds: Record<string, number> = { ...bondsOf(run), 'fixture-a': 100, 'fixture-b': ACADEMY_MENTOR_GRATITUDE_CONFIG.eligibleBondMin - 1 };
        const g = computeMentorGratitude(bonds);
        const maxLevel = ACADEMY_MENTOR_GRATITUDE_CONFIG.levels.reduce((m, r) => Math.max(m, r.level), 0);
        assert.isTrue(g.level >= 0 && g.level <= maxLevel, `師恩等級 ${g.level} 超出範圍`);
        assert.isTrue(g.bonusPct >= 0 && g.bonusPct <= ACADEMY_MENTOR_GRATITUDE_CONFIG.bonusCapPct, `傳承加成 ${g.bonusPct} 超出上限`);
        assert.equals(Object.keys(bonds).length, g.entries.length, '每位教官一筆紀錄');
        const below = g.entries.find((e) => e.mentorId === 'fixture-b')!;
        assert.equals(0, below.counted, '未達門檻的教官不計點');
        assert.equals(JSON.stringify(g), JSON.stringify(computeMentorGratitude(bonds)), '同輸入必同輸出');
        const stored = { ...run.snap, mentorGratitude: g };
        const back = readMentorGratitude(JSON.parse(JSON.stringify(stored.mentorGratitude)));
        assert.equals(JSON.stringify(g), JSON.stringify(back), '存檔讀回應一致');
        assert.isTrue(readMentorGratitude(legacyOf(run.snap).mentorGratitude) === null, '舊存檔缺師恩欄位應為 null');
        assert.equals(0, computeMentorGratitude({}).level, '沒有教官時師恩為 0 級');
    });

    suite.test('外出相遇：四地點×四季確定性、機率與好感夾在設定內、相遇者來自候選、舊存檔無種子退回字串仍可算', () => {
        const run = baseRun();
        const rules = ACADEMY_OUTING_ENCOUNTER_RULES;
        let encountered = 0;
        for (const rootKey of [run.snap.inheritSeedHex ?? run.seed, run.seed]) {
            for (const placeId of OUTING_PLACES) {
                for (let season = 0; season < 4; season++) {
                    for (const turn of [1, 10, 19, 28]) {
                        const input = { rootKey, turn, seasonIndex: season, placeId, mood: run.snap.mood ?? 50, currentFavor: 30, candidateIds: CANDIDATES };
                        const a = rollAcademyOutingEncounter(input);
                        const b = rollAcademyOutingEncounter(input);
                        assert.equals(JSON.stringify(a), JSON.stringify(b), `${placeId}/${season}/${turn} 同輸入應同結果`);
                        assert.equals(encounterChancePct(placeId, season, input.mood), a.chancePct, '機率與公式一致');
                        assert.isTrue(a.chancePct >= rules.chance.minPct && a.chancePct <= rules.chance.maxPct, `機率 ${a.chancePct} 超出夾限`);
                        assert.isTrue(a.newFavor >= rules.favor.min && a.newFavor <= rules.favor.max, `好感 ${a.newFavor} 超出夾限`);
                        assert.isTrue(a.newFavor >= input.currentFavor, '好感只增不減');
                        if (a.encountered) {
                            encountered++;
                            assert.isTrue(a.generalId !== null && CANDIDATES.includes(a.generalId), '相遇者必須來自候選');
                            assert.isTrue(!!a.lineKey && !!a.titleKey, '相遇要帶台詞鍵與標題鍵');
                        } else {
                            assert.equals(input.currentFavor, a.newFavor, '未相遇好感不變');
                        }
                    }
                }
            }
        }
        assert.isTrue(encountered > 0, '一整年的出遊樣本裡至少要有一次相遇');
        const none = rollAcademyOutingEncounter({ rootKey: run.seed, turn: 1, seasonIndex: 0, placeId: 'market', mood: 50, currentFavor: 30, candidateIds: [] });
        assert.isFalse(none.encountered, '沒有候選不相遇');
        const unknown = rollAcademyOutingEncounter({ rootKey: run.seed, turn: 1, seasonIndex: 0, placeId: 'no-such-place', mood: 50, currentFavor: 30, candidateIds: CANDIDATES });
        assert.isFalse(unknown.encountered, '不在表內的地點不相遇');
    });

    suite.test('台詞庫：每個情境×四種性格都取得到非空句；相遇台詞鍵所屬情境可用；英文語系也不為空', () => {
        const bank = new AcademyLineBank({ load: () => Promise.resolve(null), release: () => undefined }, () => 0);
        assert.isTrue(bank.load(LIBRARY), '台詞庫載入失敗');
        assert.isTrue(CONTEXTS.length > 0 && PERSONALITIES.length > 0, '情境或性格目錄為空');
        for (const ctx of CONTEXTS) {
            for (const p of PERSONALITIES) {
                const pick = bank.pickByContext(ctx.contextKey, p);
                assert.isTrue(pick !== null && pick.text.trim().length > 0, `${ctx.contextKey}/${p} 取不到句子`);
                const en = bank.pickByContext(ctx.contextKey, p, 'en');
                assert.isTrue(en !== null && en.text.trim().length > 0, `${ctx.contextKey}/${p} 英文取不到句子`);
            }
        }
        assert.isTrue(bank.pickByContext('no-such-context', PERSONALITIES[0]) === null, '不存在的情境應回 null 而非丟錯');
        const fresh = new AcademyLineBank({ load: () => Promise.resolve(null), release: () => undefined });
        assert.isFalse(fresh.load({ format: 'bad' }), '壞檔應回 false 不報錯');
        assert.isTrue(fresh.pickByContext(CONTEXTS[0].contextKey, PERSONALITIES[0]) === null, '未載入時取句回 null');
    });

    suite.test('受傷：擲骰命中扭傷、已傷不疊加、依回合推進痊癒、舊存檔讀為無傷、擲骰超出範圍丟錯', () => {
        const rules = ACADEMY_INJURY_RULES.sprain;
        const miss = rollSprain(createInjury(), 0.9999);
        assert.isFalse(miss.injuredNow, '高點數不應扭傷');
        const hit = rollSprain(createInjury(), 0);
        assert.isTrue(hit.injuredNow && isInjured(hit.state), '低點數應扭傷');
        assert.equals(rules.durationTurns, hit.state.turnsLeft, '扭傷持續回合應等於設定');
        assert.equals(rules.failBonusPct, injuryFailBonusPct(hit.state), '受傷時失敗率加成');
        const stacked = rollSprain(hit.state, 0);
        assert.isFalse(stacked.injuredNow, '已受傷不重複計');
        assert.isTrue(stacked.state === hit.state, '已受傷狀態原樣');
        let state = hit.state;
        let healed = false;
        for (let i = 0; i < rules.durationTurns; i++) {
            const t = tickInjuryTurn(state);
            state = t.state;
            healed = t.healed;
        }
        assert.isTrue(healed && !isInjured(state), '走完持續回合後應痊癒');
        assert.equals(0, injuryFailBonusPct(state), '痊癒後無加成');
        const noop = tickInjuryTurn(createInjury());
        assert.isFalse(noop.healed, '無傷推進不算痊癒');
        const run = baseRun();
        assert.isFalse(isInjured(readAcademyInjury(legacyOf(run.snap).injury)), '舊存檔缺欄位視為無傷');
        const stored = { ...run.snap, injury: hit.state };
        assert.isTrue(isInjured(readAcademyInjury(JSON.parse(JSON.stringify(stored.injury)))), '受傷狀態存檔讀回仍受傷');
        let threw = false;
        try { rollSprain(createInjury(), 1); } catch { threw = true; }
        assert.isTrue(threw, '擲骰 1 超出 [0,1) 應丟錯');
    });

    suite.test('結業因子傳承：只傳 3★ 以上藍紅、星數與格數不超上限、確定性、不改輸入、缺因子的舊存檔為空；已有因子只增不減', () => {
        const cfg = DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG;
        const run = baseRun();
        const general = { id: CHILD_ID_OF(run), name: '少主', str: 0, lea: 0, int: 0, pol: 0, cha: 0 } as unknown as GeneralConfig;
        const graduated = applyAcademyGraduation(general, settleYearEndPrayer(withYearTally(run), { year: 1, isFinalYear: true, mentors: run.mentors }).snapshot);
        const real = graduated.graduationFactors ?? [];
        const synthetic: AcademyFactorRecord[] = [
            { color: 'blue', key: 'str', stars: 5 }, { color: 'blue', key: 'int', stars: 4 }, { color: 'red', key: 'lifespan', stars: 3 },
            { color: 'blue', key: 'spare-2star', stars: 2 }, { color: 'green', key: 'tactic-x', stars: 5 },
        ];
        const sources = [{ sourceId: 'parent-a', factors: [...real, ...synthetic] }, { sourceId: 'parent-b', factors: undefined }];
        const snapshotBefore = JSON.stringify(sources);
        let grantedAny = false;
        for (let i = 0; i < 24; i++) {
            const input = { rootSeedHex: `yeartest2-root-${i}`, childId: 'child-yeartest2', sources };
            const a = inheritAcademyFactors(input);
            assert.equals(JSON.stringify(a), JSON.stringify(inheritAcademyFactors(input)), '同輸入應同結果');
            assert.isTrue(a.granted.length <= cfg.factorSlotCap, '傳承格數超過上限');
            for (const f of a.granted) {
                grantedAny = true;
                assert.isTrue(cfg.inheritableColors.includes(f.color), `${f.color} 不可傳承`);
                assert.isTrue(f.stars >= cfg.minStar && f.stars <= cfg.stackStarCap, `星數 ${f.stars} 超出範圍`);
                assert.isTrue(f.key !== 'tactic-x' && f.key !== 'spare-2star', '綠色與 2★ 因子不得進傳承池');
            }
        }
        assert.isTrue(grantedAny, '24 組種子裡至少要傳下一顆因子');
        assert.equals(snapshotBefore, JSON.stringify(sources), '傳承不得改動輸入');
        assert.equals(0, inheritAcademyFactors({ rootSeedHex: 'x', childId: 'c', sources: [{ sourceId: 'old', factors: undefined }] }).granted.length, '舊存檔缺因子傳承為空');
        const existing = [{ color: 'blue', key: 'str', stars: 9 }];
        for (let i = 0; i < 24; i++) {
            const r = inheritAcademyFactors({ rootSeedHex: `yeartest2-up-${i}`, childId: 'c', sources, existing });
            for (const f of r.granted) {
                if (f.key === 'str' && f.color === 'blue') assert.isTrue(f.stars > 9 || !f.upgrade, '已有同鍵只升不降');
            }
            assert.isTrue(!r.granted.some((f) => f.color === 'blue' && f.key === 'str' && f.stars <= 9), '已有 9★ 不應被較低星蓋回');
        }
    });

    suite.test('整串銜接：累計→祈禱→評級→師恩／帳本／受傷寫進快照→結業寫回，五維與評級一致、只增不減、不超過 500', () => {
        const run = baseRun();
        const settled = settleYearEndPrayer(withYearTally(run), { year: 1, isFinalYear: true, mentors: run.mentors });
        // 測試膠水：師恩、學識點帳本、受傷由流程控制器寫進快照，引擎尚未接線
        const gratitude = computeMentorGratitude(bondsOf(run));
        const ledger = earnKnowledge(createKnowledgeLedger(), 'midterm', 30, { turn: 12 }).ledger;
        const snap: AcademyStateSnapshot = { ...settled.snapshot, mentorGratitude: gratitude, knowledgeLedger: ledger, injury: createInjury() };
        const general = { id: CHILD_ID_OF(run), name: '少主', str: 0, lea: 0, int: 0, pol: 0, cha: 0 } as unknown as GeneralConfig;
        const result = applyAcademyGraduation(general, snap);
        for (const k of ACADEMY_STAT_KEYS) {
            const written = (result.general as unknown as Record<AcademyStatKey, number>)[k];
            assert.equals(snap.stats[k], written, `${k} 寫回武將應等於祈禱後快照`);
            assert.isTrue(written >= run.snap.stats[k] && written <= ACADEMY_STAT_CAP, `${k} 寫回後超出範圍`);
        }
        assert.equals(settled.grade, result.grade, '結算時算出的評級應與結業寫回的評級一致');
        assert.equals(30, readKnowledgeLedger(JSON.parse(JSON.stringify(snap.knowledgeLedger))).balance, '帳本隨快照存讀一致');
        assert.equals(gratitude.level, readMentorGratitude(JSON.parse(JSON.stringify(snap.mentorGratitude)))!.level, '師恩隨快照存讀一致');
        // 已知缺口（記在 PR 描述）：祈禱溢出學識點進 academyPoints，與 knowledgeLedger 是兩本帳
        const points = readAcademyPoints(settled.snapshot.academyPoints).balance;
        assert.isTrue(points >= 0, '祈禱溢出入帳的學識點不得為負');
        const legacyResult = applyAcademyGraduation({ id: CHILD_ID_OF(run), name: '舊存檔' } as unknown as GeneralConfig, legacyOf(settled.snapshot));
        assert.isTrue(legacyResult.grade === 'S' || legacyResult.grade === 'A' || legacyResult.grade === 'B' || legacyResult.grade === 'C', '舊存檔結業評級異常');
    });

    return suite;
}

function CHILD_ID_OF(run: ReturnType<typeof driveYear>): string {
    return run.snap.childId ?? 'child-yeartest';
}
