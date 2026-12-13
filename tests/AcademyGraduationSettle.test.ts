/**
 * AcademyGraduationSettle.test.ts — 結業結算彙整入口（先祈禱、評級、師恩、因子寫回）測試（12/09 裁定順序）。
 */
import { TestSuite, assert } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { academyGradeOf, academyRatingScore, AcademyGraduationError } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_SETTLE_ORDER, settleAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { settleYearEndPrayer, tallyYearRing, tallyYearTrain } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
import { computeMentorGratitude } from '../assets/scripts/core/systems/nurture/AcademyMentorGratitude';
import { ACADEMY_YEARS, AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_TOTAL_TURNS } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { applyAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { academyGraduationYear, buildGraduationSettleInput, usesGraduationSettle } from '../assets/scripts/core/systems/nurture/AcademyGraduationWire';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { mergeInheritedFactors } from '../assets/scripts/core/systems/nurture/AcademyFactorInheritance';
import { graduationTitleIdOf } from '../assets/scripts/core/systems/nurture/AcademyGraduationTitle';
import { resolveHeirOrigin } from '../assets/scripts/core/systems/nurture/AcademyHeirOrigin';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';

const CHILD = { id: 'k', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [] } as unknown as GeneralConfig;
const MENTORS = [{ id: 'm1', bond: 60, specialty: 'str' as const }];

function snap(stats = 150, extra: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'settle-test', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { str: stats, lea: stats, int: stats, pol: stats, cha: stats }, controlMode: AcademyControlMode.MANUAL,
    });
    let t = s;
    for (let i = 0; i < 6; i++) t = tallyYearTrain(t, 'str');
    t = tallyYearRing(t, 'str');
    return { ...t, ...extra, learnedTactics: ['TAC_A'], learnedTraits: ['TRT_A'] };
}

function wireSession(): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0.4);
    return session;
}

/** 修業走完的快照：回合在最後一回合、帶年度累計與教官（接線測試用） */
function finishedSnap(extra: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    return { ...snap(150), currentTurn: ACADEMY_TOTAL_TURNS, graduated: true, ...extra };
}

export function createAcademyGraduationSettleSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationSettle (結業結算順序)');

    suite.test('順序固定為 祈禱→評級→師恩→因子，steps 依序編號', () => {
        const r = settleAcademyGraduation(CHILD, snap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        assert.equals('prayer,rating,mentor,factors', ACADEMY_SETTLE_ORDER.join(','));
        assert.equals('prayer,rating,mentor,factors', r.steps.map((s) => s.id).join(','));
        assert.equals('1,2,3,4', r.steps.map((s) => s.order).join(','));
    });

    suite.test('評級吃祈禱後五維：與 settleYearEndPrayer 一致，且高於祈禱前分數', () => {
        const s0 = snap(150);
        const direct = settleYearEndPrayer(s0, { year: ACADEMY_YEARS, isFinalYear: true, mentors: MENTORS });
        const r = settleAcademyGraduation(CHILD, s0, { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        assert.equals(direct.ratingScore, r.rating.score);
        assert.equals(direct.grade, r.rating.grade);
        assert.equals(true, r.rating.score > academyRatingScore(s0.stats));
        assert.equals(true, r.prayer.applied);
        assert.equals(r.rating.grade, r.factors.graduation.grade);
        assert.equals(r.snapshot.stats.str, (r.general as unknown as { str: number }).str);
    });

    suite.test('期中未達標：評級扣固定分、附說明鍵；達標時無說明', () => {
        const hit = settleAcademyGraduation(CHILD, snap(200, { midtermMissed: true }), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        const ok = settleAcademyGraduation(CHILD, snap(200, { midtermMissed: false }), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        const d = ACADEMY_GROWTH_RULES.rating.midtermMissDeduction;
        assert.equals(d, hit.rating.deduction);
        assert.equals(ok.rating.score - d, hit.rating.score);
        assert.equals('ui.academy.rating.midterm_penalty', hit.rating.penaltyNote?.key);
        assert.equals(null, ok.rating.penaltyNote);
        assert.equals(academyGradeOf(hit.snapshot.stats, d), hit.rating.grade);
    });

    suite.test('舊存檔缺 midtermMissed／年累計／mood／師恩：不報錯，扣分 0、師恩 none 0 級', () => {
        const old = snap(120);
        const legacy = { ...old } as Partial<AcademyStateSnapshot>;
        delete legacy.midtermMissed; delete legacy.yearTrainByStat; delete legacy.yearRingByStat; delete legacy.mood; delete legacy.mentorGratitude;
        const r = settleAcademyGraduation(CHILD, legacy as AcademyStateSnapshot, { year: 1, prayerMentors: [] });
        assert.equals(0, r.rating.deduction);
        assert.equals('none', r.mentor.source);
        assert.equals(0, r.mentor.state.level);
        assert.equals(true, r.snapshot.graduated);
    });

    suite.test('師恩：給 mentorBonds 就重算並寫進快照；不給則沿用快照既有', () => {
        const bonds = { a: 80, b: 90, c: 100 };
        const r = settleAcademyGraduation(CHILD, snap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS, mentorBonds: bonds });
        const expect = computeMentorGratitude(bonds);
        assert.equals('computed', r.mentor.source);
        assert.equals(JSON.stringify(expect), JSON.stringify(r.mentor.state));
        assert.equals(JSON.stringify(expect), JSON.stringify(r.snapshot.mentorGratitude));
        const again = settleAcademyGraduation(CHILD, snap(150, { mentorGratitude: expect }), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        assert.equals('kept', again.mentor.source);
        assert.equals(JSON.stringify(expect), JSON.stringify(again.mentor.state));
    });

    suite.test('最後一年：預設 isFinalYear 為 true，祈禱結果標記結業年', () => {
        const r = settleAcademyGraduation(CHILD, snap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        assert.equals(true, r.prayer.result?.isFinalYear);
        const mid = settleAcademyGraduation(CHILD, snap(), { year: 1, prayerMentors: MENTORS, isFinalYear: false });
        assert.equals(false, mid.prayer.result?.isFinalYear === true);
    });

    suite.test('同學年祈禱已領過：重入不重領，五維不再增加', () => {
        const first = settleAcademyGraduation(CHILD, snap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        const second = settleAcademyGraduation(CHILD, { ...first.snapshot, graduated: false }, { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        assert.equals(false, second.prayer.applied);
        assert.equals(JSON.stringify(first.snapshot.stats), JSON.stringify(second.snapshot.stats));
        assert.equals('ui.academy.settle.prayer_done', second.steps[0].noteKey);
        assert.equals(JSON.stringify(first.factors.graduation.graduationFactors), JSON.stringify(second.factors.graduation.graduationFactors));
    });

    suite.test('結業因子：寫回武將並記進快照 graduatedFactors；戰法與特質照 applyAcademyGraduation', () => {
        const r = settleAcademyGraduation(CHILD, snap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        const f = r.factors.graduation.graduationFactors ?? [];
        assert.equals(JSON.stringify(f), JSON.stringify(r.snapshot.graduatedFactors));
        assert.equals(JSON.stringify(f), JSON.stringify(r.general.academyGraduationFactors ?? []));
        assert.equals('TAC_A', r.factors.graduation.newTactics.join(','));
        assert.equals('TRT_A', r.general.learnedTraits?.join(','));
    });

    suite.test('世代表：連三代傳承、存檔讀檔後第 3 代加成照樣觸發；舊檔無世代表當第 1 代', () => {
        const parent = [{ color: 'blue', key: 'str', stars: 5 }] as never;
        const id = 'blue:str';
        const run = (childId: string, generations?: Record<string, number>) => settleAcademyGraduation(
            { ...CHILD, id: childId }, { ...snap(), childId },
            { year: ACADEMY_YEARS, prayerMentors: MENTORS, inheritance: { rootSeedHex: 'seed', sources: [{ sourceId: 'p', factors: parent, generations }] } },
        );
        const reload = (r: ReturnType<typeof run>) => normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(r.snapshot)) as AcademyStateSnapshot);
        // 第 1 代來源（無世代表）→ 子嗣第 2 代，寫進快照
        const g2 = run('k0');
        assert.equals(2, g2.snapshot.factorGenerations?.[id]);
        assert.equals(false, g2.factors.generation?.factors[0]?.bonus ?? false);
        // 存檔讀檔後世代表仍在；第 3 代
        const saved = reload(g2);
        assert.equals(2, saved.factorGenerations?.[id]);
        let hit = 0;
        for (let i = 0; i < 200; i++) {
            const cid = `kid${i}`;
            const withSave = run(cid, saved.factorGenerations);
            const lost = run(cid, undefined);
            const gf = withSave.factors.generation?.factors.find((f) => `${f.color}:${f.key}` === id);
            if (!gf) continue;
            assert.equals(3, gf.generation);
            assert.equals(3, withSave.snapshot.factorGenerations?.[id]);
            assert.equals(2, lost.factors.generation?.factors.find((f) => `${f.color}:${f.key}` === id)?.generation);
            assert.equals(false, lost.factors.generation?.factors.find((f) => `${f.color}:${f.key}` === id)?.bonus ?? false);
            if (gf.bonus) hit++;
        }
        assert.isTrue(hit > 0, '200 個孩子裡第 3 代加成至少觸發一次');
        // 舊檔：沒有 factorGenerations 欄位，讀進來維持缺值（讀取端當第 1 代）；壞值被丟掉
        const legacy = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(snap())) as AcademyStateSnapshot);
        assert.equals(undefined, legacy.factorGenerations);
        const bad = normalizeAcademySnapshotP2({ ...snap(), factorGenerations: { 'blue:str': 0, 'red:x': 4, 'a': 'z' } } as unknown as AcademyStateSnapshot);
        assert.equals(JSON.stringify({ 'red:x': 4 }), JSON.stringify(bad.factorGenerations));
    });

    suite.test('承姓者與出身：寫進快照、存讀不丟；resolveHeirOrigin 承姓者優先、再主傳承者、再 undefined', () => {
        const r = settleAcademyGraduation(CHILD, snap(), {
            year: ACADEMY_YEARS, prayerMentors: MENTORS,
            inheritance: { rootSeedHex: 's', sources: [], surnameFromId: 'cao', surnameOriginId: 'noble', primaryOriginId: 'farmer' },
        });
        const loaded = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(r.snapshot)) as AcademyStateSnapshot);
        assert.equals('cao', loaded.surnameFromId);
        assert.equals('noble', resolveHeirOrigin(loaded));
        assert.equals('farmer', resolveHeirOrigin({ primaryOriginId: 'farmer' }));
        assert.equals('farmer', resolveHeirOrigin({ surnameOriginId: '', primaryOriginId: 'farmer' }));
        assert.equals(undefined, resolveHeirOrigin(normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(snap())) as AcademyStateSnapshot)));
        assert.equals(undefined, resolveHeirOrigin(null));
    });

    suite.test('父母因子傳承：給資料才算；傳到的因子寫進子嗣結業因子，其餘武將欄位不動；不給為 null', () => {
        const none = settleAcademyGraduation(CHILD, snap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        assert.equals(null, none.factors.inherited);
        const parent = [{ color: 'blue', key: 'str', stars: 5 }, { color: 'blue', key: 'lea', stars: 5 }] as never;
        let granted = 0;
        for (let i = 0; i < 60; i++) {
            const withParent = settleAcademyGraduation({ ...CHILD, id: 'k' }, snap(), {
                year: ACADEMY_YEARS, prayerMentors: MENTORS,
                inheritance: { rootSeedHex: 'seed' + i, sources: [{ sourceId: 'p1', factors: parent }] },
            });
            assert.equals(true, withParent.factors.inherited !== null);
            const have = (withParent.general.academyGraduationFactors ?? []) as Array<{ color: string; key: string; stars: number }>;
            for (const g of withParent.factors.inherited!.granted) {
                granted++;
                const own = have.find((f) => f.color === g.color && f.key === g.key);
                assert.isTrue(!!own, '傳到的因子在子嗣身上');
                assert.equals(g.stars, own!.stars, '星數同傳承結果');
            }
            const strip = (g: GeneralConfig) => JSON.stringify({ ...g, academyGraduationFactors: undefined });
            assert.equals(strip(none.general), strip(withParent.general), '除因子外武將欄位不動');
            // 重入：拿結算後的武將再結一次，因子不重複增加
            const again = settleAcademyGraduation(withParent.general, snap(), {
                year: ACADEMY_YEARS, prayerMentors: MENTORS,
                inheritance: { rootSeedHex: 'seed' + i, sources: [{ sourceId: 'p1', factors: parent }] },
            });
            assert.equals(JSON.stringify(withParent.general.academyGraduationFactors), JSON.stringify(again.general.academyGraduationFactors), '重入不重複');
        }
        assert.isTrue(granted > 0, '60 次裡至少傳到一個');
    });

    suite.test('mergeInheritedFactors：同鍵升星、新鍵加後面、不改輸入；空輸入安全', () => {
        const existing = [{ color: 'blue', key: 'str', stars: 2 }] as never;
        const frozen = JSON.stringify(existing);
        const out = mergeInheritedFactors(existing, [
            { color: 'blue', key: 'str', stars: 4, from: 'p', upgrade: true },
            { color: 'red', key: 'lifespan', stars: 3, from: 'p', upgrade: false },
        ] as never);
        assert.equals('blue:str:4,red:lifespan:3', out.map((f) => `${f.color}:${f.key}:${f.stars}`).join(','));
        assert.equals(frozen, JSON.stringify(existing), '輸入不變');
        assert.equals(0, mergeInheritedFactors(undefined, []).length);
        const low = mergeInheritedFactors([{ color: 'blue', key: 'str', stars: 5 }] as never, [{ color: 'blue', key: 'str', stars: 3, from: 'p', upgrade: true }] as never);
        assert.equals(5, low[0].stars, '不降星');
    });

    suite.test('輸入不被改動；同輸入同輸出；結果可 JSON 往返', () => {
        const s0 = snap();
        const before = JSON.stringify(s0);
        const gBefore = JSON.stringify(CHILD);
        const a = settleAcademyGraduation(CHILD, s0, { year: ACADEMY_YEARS, prayerMentors: MENTORS, mentorBonds: { a: 70 } });
        const b = settleAcademyGraduation(CHILD, s0, { year: ACADEMY_YEARS, prayerMentors: MENTORS, mentorBonds: { a: 70 } });
        assert.equals(before, JSON.stringify(s0));
        assert.equals(gBefore, JSON.stringify(CHILD));
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(JSON.stringify(a), JSON.stringify(JSON.parse(JSON.stringify(a))));
    });

    suite.test('結業年學年只認 1～2（兩學年制）：0、3、小數都拒絕', () => {
        for (const year of [0, 3, 1.5]) {
            let thrown: unknown = null;
            try {
                settleAcademyGraduation(CHILD, snap(), { year, prayerMentors: MENTORS });
            } catch (e) { thrown = e; }
            assert.equals(true, thrown instanceof AcademyGraduationError, `year=${year} 應被拒絕`);
        }
    });

    suite.test('快照不屬於該武將：拋 AcademyGraduationError', () => {
        let thrown: unknown = null;
        try {
            settleAcademyGraduation({ ...CHILD, id: 'other' } as unknown as GeneralConfig, snap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        } catch (e) { thrown = e; }
        assert.equals(true, thrown instanceof AcademyGraduationError);
    });

    suite.test('五維全低時評級為 C，師恩 0 級仍可結算', () => {
        const r = settleAcademyGraduation(CHILD, snap(40), { year: 1, prayerMentors: [] });
        assert.equals('C', r.rating.grade);
        assert.equals(0, r.mentor.state.bonusPct);
    });

    suite.test('重入冪等：用第一次回傳的 general／snapshot 再結算，不重複入帳因子與生平印記', () => {
        const base = snap(450, { graduatedCareerMark: { id: 'MARK_X', stars: 2 }, pendingAptitudeBoosts: ['TROOP_CAVALRY'] } as Partial<AcademyStateSnapshot>);
        const r1 = settleAcademyGraduation(CHILD, base, { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        const r2 = settleAcademyGraduation(r1.general, r1.snapshot, { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        assert.equals(true, (r1.general.academyGraduationFactors ?? []).length > 0);
        assert.equals(JSON.stringify(r1.general), JSON.stringify(r2.general));
        assert.equals((r1.general.careerMarks ?? []).length, (r2.general.careerMarks ?? []).length);
        assert.equals(1, (r2.general.careerMarks ?? []).length);
        assert.equals(JSON.stringify(r1.snapshot), JSON.stringify(r2.snapshot));
        const r3 = settleAcademyGraduation(r2.general, r2.snapshot, { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        assert.equals(JSON.stringify(r1.general), JSON.stringify(r3.general));
    });

    suite.test('引擎已祈禱過：結算的祈禱讀快照記錄，statsBefore／After 來自記錄、不重領', () => {
        const s0 = snap(150);
        const engine = settleYearEndPrayer(s0, { year: ACADEMY_YEARS, isFinalYear: true, mentors: MENTORS });
        const r = settleAcademyGraduation(CHILD, engine.snapshot, { year: ACADEMY_YEARS, prayerMentors: [] });
        assert.equals(false, r.prayer.applied);
        assert.equals(true, r.prayer.result !== null);
        assert.equals(JSON.stringify(engine.snapshot.stats), JSON.stringify(r.snapshot.stats));
        assert.equals(s0.stats.str, r.prayer.statsBefore.str);
        assert.equals(true, r.prayer.statsAfter.str > r.prayer.statsBefore.str);
    });

    suite.test('year 必須是 1～3 的整數，否則拋 AcademyGraduationError', () => {
        for (const bad of [0, 4, -1, 1.5, Number.NaN]) {
            let thrown: unknown = null;
            try { settleAcademyGraduation(CHILD, snap(), { year: bad, prayerMentors: MENTORS }); } catch (e) { thrown = e; }
            assert.equals(true, thrown instanceof AcademyGraduationError);
        }
    });

    suite.test('接線：GameSession.graduateFromAcademy 走結算入口，回傳 steps 且評級蓋章與結算一致', async () => {
        const session = wireSession();
        const s0 = finishedSnap();
        const result = await session.graduateFromAcademy('k', s0);
        assert.isTrue(result !== null);
        const steps = (result as unknown as { steps?: readonly { id: string }[] }).steps;
        assert.equals('prayer,rating,mentor,factors', (steps ?? []).map((x) => x.id).join(','));
        // 祈禱已入帳：寫進武將的五維高於祈禱前快照
        assert.isTrue((result!.general.str ?? 0) > s0.stats.str);
        assert.equals(result!.grade, (session.roster.find((g) => g.id === 'k') as unknown as { graduationRating: string }).graduationRating);
    });

    suite.test('接線：結業後風雲榜真的有寫入（呼叫端沒另外傳名稱，學府名稱存 i18n 鍵）', async () => {
        const session = wireSession();
        const s0 = finishedSnap();
        assert.equals('ui.academy.flow.name.yingchuan', buildGraduationSettleInput(s0).academyName);
        const result = await session.graduateFromAcademy('k', s0);
        const rec = (result as unknown as { snapshot?: AcademyStateSnapshot }).snapshot?.academyRankingRecord;
        assert.isTrue(!!rec, '結業後快照應有風雲榜紀錄');
        assert.equals('academyRankingRecord.v1', rec!.schema);
        assert.equals('k', rec!.generalId);
        assert.equals(AcademyId.YINGCHUAN, rec!.academyId);
        assert.equals('ui.academy.flow.name.yingchuan', rec!.academyName);
        assert.equals(result!.grade, rec!.grade);
    });

    suite.test('接線：結算快照回傳給呼叫端（祈禱已記錄、graduated），輸入快照不被改動', async () => {
        const session = wireSession();
        const s0 = finishedSnap();
        const before = JSON.stringify(s0);
        const result = await session.graduateFromAcademy('k', s0);
        const settled = (result as unknown as { snapshot?: AcademyStateSnapshot }).snapshot;
        assert.isTrue(!!settled && settled.graduated === true);
        assert.isTrue((settled!.goddessPrayer?.results ?? []).length > 0);
        assert.equals(before, JSON.stringify(s0));
    });

    suite.test('接線：同一份快照結業兩次不重複入帳（特質、因子、戰法冪等）', async () => {
        const session = wireSession();
        const s0 = finishedSnap();
        await session.graduateFromAcademy('k', s0);
        const once = session.roster.find((g) => g.id === 'k')!;
        const traits = (once.learnedTraits ?? []).join(',');
        const factors = JSON.stringify((once as unknown as { academyGraduationFactors?: unknown }).academyGraduationFactors ?? []);
        const tactics = (once.learnedTactics ?? []).join(',');
        await session.graduateFromAcademy('k', s0);
        const twice = session.roster.find((g) => g.id === 'k')!;
        assert.equals(traits, (twice.learnedTraits ?? []).join(','));
        assert.equals(factors, JSON.stringify((twice as unknown as { academyGraduationFactors?: unknown }).academyGraduationFactors ?? []));
        assert.equals(tactics, (twice.learnedTactics ?? []).join(','));
    });

    suite.test('舊路徑鎖定：快照沒有年度累計（舊存檔）時維持直接結業，不加祈禱、不帶 steps', async () => {
        const session = wireSession();
        const legacy = { ...finishedSnap() } as Partial<AcademyStateSnapshot>;
        delete legacy.yearTrainByStat; delete legacy.yearRingByStat;
        const s0 = legacy as AcademyStateSnapshot;
        const direct = applyAcademyGraduation(CHILD, s0, { tacticsGrantedBySkillApi: true, greenCandidates: s0.academyHintCandidates });
        const result = await session.graduateFromAcademy('k', s0);
        assert.equals(direct.grade, result!.grade);
        assert.equals(direct.general.str, result!.general.str);
        assert.equals(s0.stats.str, result!.general.str);
        assert.equals(undefined, (result as unknown as { steps?: unknown }).steps);
    });

    suite.test('接線換算：結業年由快照回合換算且落在合法範圍；缺回合視為最後一年', () => {
        const last = academyGraduationYear({ currentTurn: ACADEMY_TOTAL_TURNS });
        assert.equals(last, academyGraduationYear({ currentTurn: undefined as unknown as number }));
        assert.equals(1, academyGraduationYear({ currentTurn: 1 }));
        assert.isTrue(last >= 1);
        assert.equals(last, academyGraduationYear({ currentTurn: ACADEMY_TOTAL_TURNS + 99 }));
        // 結算入口接受這個年份（不拋錯）
        const r = settleAcademyGraduation(CHILD, finishedSnap(), buildGraduationSettleInput(finishedSnap()));
        assert.equals(true, r.snapshot.graduated);
    });

    suite.test('接線換算：有年度累計才走結算入口；沒有教官時不傳師恩羈絆；失敗年不算零失敗', () => {
        const s = finishedSnap();
        assert.equals(true, usesGraduationSettle(s));
        const legacy = { ...s } as Partial<AcademyStateSnapshot>;
        delete legacy.yearTrainByStat;
        assert.equals(false, usesGraduationSettle(legacy as AcademyStateSnapshot));
        assert.equals(undefined, buildGraduationSettleInput(s).mentorBonds);
        assert.equals(true, buildGraduationSettleInput(s).flawlessYear);
        const failed = { ...s, chronicles: [{ turn: ACADEMY_TOTAL_TURNS, title: '訓練失敗', description: '', highlightScore: 0 }] } as AcademyStateSnapshot;
        assert.equals(false, buildGraduationSettleInput(failed).flawlessYear);
    });

    suite.test('風雲榜：有學府名稱時結業寫入一筆紀錄，欄位對應結算結果並存進快照', () => {
        const r = settleAcademyGraduation(CHILD, finishedSnap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS, academyName: '潁川學府' });
        const rec = r.ranking.record;
        assert.isTrue(rec !== null);
        assert.equals(true, r.ranking.written);
        assert.equals('academyRankingRecord.v1', rec!.schema);
        assert.equals('k', rec!.generalId);
        assert.equals(ACADEMY_YEARS, rec!.year);
        assert.equals(AcademyId.YINGCHUAN, rec!.academyId);
        assert.equals('潁川學府', rec!.academyName);
        assert.equals(r.rating.grade, rec!.grade);
        assert.equals((r.factors.graduation.graduationFactors ?? []).length, rec!.factors.length);
        assert.equals(rec!.schema, r.snapshot.academyRankingRecord!.schema);
    });

    suite.test('風雲榜：同一屆重入不重寫，沿用快照既有紀錄', () => {
        const first = settleAcademyGraduation(CHILD, finishedSnap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS, academyName: '潁川學府' });
        const again = settleAcademyGraduation(CHILD, first.snapshot, { year: ACADEMY_YEARS, prayerMentors: MENTORS, academyName: '另一名稱' });
        assert.equals(false, again.ranking.written);
        assert.equals(JSON.stringify(first.ranking.record), JSON.stringify(again.ranking.record));
        assert.equals('潁川學府', again.snapshot.academyRankingRecord!.academyName);
    });

    suite.test('風雲榜：沒有學府名稱（缺值或空白）時不寫紀錄，快照不帶欄位', () => {
        const missing = settleAcademyGraduation(CHILD, finishedSnap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS });
        const blank = settleAcademyGraduation(CHILD, finishedSnap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS, academyName: '   ' });
        for (const r of [missing, blank]) {
            assert.equals(null, r.ranking.record);
            assert.equals(false, r.ranking.written);
            assert.equals(undefined, r.snapshot.academyRankingRecord);
        }
    });

    suite.test('風雲榜：紀錄可 JSON 往返且通過讀檔正規化（存檔保得住）', () => {
        const r = settleAcademyGraduation(CHILD, finishedSnap(), { year: ACADEMY_YEARS, prayerMentors: MENTORS, academyName: '潁川學府' });
        const back = JSON.parse(JSON.stringify(r.snapshot)) as AcademyStateSnapshot;
        const norm = normalizeAcademySnapshotP2(back);
        assert.equals(JSON.stringify(r.ranking.record), JSON.stringify(norm.academyRankingRecord));
    });

    suite.test('接線：結業稱號寫進名冊武將（傳承頁讀得到）；舊路徑無結算時不加', async () => {
        const session = wireSession();
        const s0 = finishedSnap();
        const result = await session.graduateFromAcademy('k', s0);
        const g = session.roster.find((x) => x.id === 'k') as unknown as { academyGraduationTitleId?: string };
        const expected = graduationTitleIdOf(result!.grade, s0.academyId);
        assert.isTrue(typeof expected === 'string', '此學府與評級查得到稱號');
        assert.equals(expected as string, g.academyGraduationTitleId as string);
        const legacySession = wireSession();
        const legacy = { ...finishedSnap() } as Partial<AcademyStateSnapshot>;
        delete legacy.yearTrainByStat; delete legacy.yearRingByStat;
        await legacySession.graduateFromAcademy('k', legacy as AcademyStateSnapshot);
        assert.equals(undefined, (legacySession.roster.find((x) => x.id === 'k') as unknown as { academyGraduationTitleId?: string }).academyGraduationTitleId);
    });

    return suite;
}
