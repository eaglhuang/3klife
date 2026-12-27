/**
 * AcademyCoursePlacement — 學府教官站位、同格協同、彩圈與好感（PROG-2-11258）
 *
 * Unity 對照：EditMode Test 直接跑純 C# 狀態機，不開場景。
 */
import { assert, TestSuite } from './TestRunner';
import { normalizeAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { getAcademyCourseCards, getAcademyLastTrainFx, type IAcademyCourseCard } from '../assets/scripts/core/systems/nurture/AcademyCoursePlacement';
import { ACADEMY_COURSE_CONFIG, ACADEMY_MENTOR_TRAINING, academyCourseRoster } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { SAME_SCHOOL_BONUS_PCT } from '../assets/scripts/core/systems/nurture/AcademySameSchoolTraining';
import { ACADEMY_MOOD_STAGES } from '../assets/scripts/core/systems/nurture/AcademyMood';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import {
    ACADEMY_STAT_KEYS,
    AcademyControlMode,
    AcademyId,
    type AcademyStateSnapshot,
    type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    YINGCHUAN_GIMMICK,
    YINGCHUAN_MENTOR_CATALOG,
    assignYingchuanMentors,
    yingchuanStateOf,
} from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const G = YINGCHUAN_GIMMICK;
const GUO = 'guo-jia';

/** 測試要走「引擎掛接未啟用」的舊路徑：把新入學預設的掛接欄位拿掉 */
function withoutEngineHooks(s: AcademyStateSnapshot): AcademyStateSnapshot {
    const copy = { ...s } as Record<string, unknown>;
    delete copy.injury;
    delete copy.yearTrainByStat;
    delete copy.yearRingByStat;
    return copy as unknown as AcademyStateSnapshot;
}

function enrolled(seed: string, mentorIds: readonly string[] = [GUO], bond = 0): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-xun', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, G);
    const defs = mentorIds.map((id) => ({ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!, initialBond: bond }));
    return withoutEngineHooks(assignYingchuanMentors(base, defs));
}

function courseOf(cards: readonly IAcademyCourseCard[], mentorId: string): IAcademyCourseCard | undefined {
    return cards.find((c) => c.mentors.some((m) => m.id === mentorId));
}

/** 找一個種子，使郭嘉第 1 回合站在指定課 */
function seededAt(stat: AcademyStatKey, bond: number): AcademyStateSnapshot {
    for (let i = 0; i < 500; i++) {
        const s = enrolled(`seek-${i}`, [GUO], bond);
        if (courseOf(getAcademyCourseCards(s), GUO)?.stat === stat) return s;
    }
    throw new Error(`找不到郭嘉站在 ${stat} 的種子`);
}

const guoOn = (s: AcademyStateSnapshot, stat: AcademyStatKey) =>
    getAcademyCourseCards(s).find((c) => c.stat === stat)!.mentors.find((m) => m.id === GUO)!;

const train = (s: AcademyStateSnapshot, stat: AcademyStatKey) => resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: stat }, G);

export function createAcademyCoursePlacementSuite(): TestSuite {
    const suite = new TestSuite('AcademyCoursePlacement (學府教官站位與彩圈 PROG-2-11258)');

    suite.test('不擅長本課只剩人數協同：改前改後算例（R 好感40、SR 好感0、SSR 好感80，基礎 12）', () => {
        // [稀有度, 好感, 改前加成%, 改前增加, 改後加成%, 改後增加]
        const cases = [['R', 40, 9, 13, 0, 12], ['SR', 0, 10, 13, 0, 12], ['SSR', 80, 17, 14, 0, 12]] as const;
        for (const [rarity, bond, oldPct, oldGain, newPct, newGain] of cases) {
            const rarityPct = ACADEMY_COURSE_CONFIG.trainBoostPctByRarity[rarity];
            const factor = 100 + Math.floor((bond * ACADEMY_COURSE_CONFIG.bondScalePct) / 100);
            const pctAt = (off: number): number => Math.floor((rarityPct * off * factor) / 10000);
            assert.equals(oldPct, pctAt(50));
            assert.equals(newPct, pctAt(ACADEMY_COURSE_CONFIG.offSpecialtyPct));
            assert.equals(oldGain, Math.floor((12 * (100 + oldPct)) / 100));
            assert.equals(newGain, Math.floor((12 * (100 + newPct)) / 100));
        }
        // 引擎實站：不擅長且羈絆圈未開時，教官本身不給加成、不亮彩圈，好感仍會成長
        let seen = 0;
        for (let i = 0; i < 200 && seen < 3; i++) {
            const card = courseOf(getAcademyCourseCards(enrolled(`off-${i}`, [GUO], 40)), GUO);
            const m = card?.mentors.find((x) => x.id === GUO);
            if (!m || m.isSpecialty) continue;
            seen += 1;
            assert.equals(0, m.bonusPct);
            assert.isTrue(!m.rainbow && m.bondGain > 0);
        }
        assert.isTrue(seen > 0, '找不到不擅長的站位');
    });

    suite.test('可重現：同一快照與 JSON 往返得到同一站位；不改動快照', () => {
        const s = enrolled('repro', ['xun-yu', GUO, 'chen-qun']);
        const before = JSON.stringify(s);
        const first = JSON.stringify(getAcademyCourseCards(s));
        assert.equals(first, JSON.stringify(getAcademyCourseCards(JSON.parse(before))));
        assert.equals(before, JSON.stringify(s));
        assert.equals(ACADEMY_STAT_KEYS.join(), getAcademyCourseCards(s).map((c) => c.stat).join());
    });

    suite.test('重新分配：訓練或休息推進回合後站位會變；同一回合的互動不變', () => {
        let s = enrolled('reroll');
        const seen = new Set<string>();
        for (let turn = 0; turn < 4; turn++) {
            if (G.blockingInteraction!(s)) s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: G.autoInteraction!(s) }, G);
            seen.add(courseOf(getAcademyCourseCards(s), GUO)?.stat ?? 'absent');
            s = resolveAcademyAction(s, { actionType: 'REST' }, G);
        }
        assert.isTrue(seen.size > 1, `四回合都站同一課：${[...seen].join()}`);
    });

    suite.test('分布：缺席約 15%，出席者約 60% 站專長課', () => {
        let absent = 0;
        let specialty = 0;
        const total = 600;
        for (let i = 0; i < total; i++) {
            const card = courseOf(getAcademyCourseCards(enrolled(`dist-${i}`)), GUO);
            if (!card) absent += 1;
            else if (card.stat === 'int') specialty += 1;
        }
        assert.isTrue(absent / total > 0.08 && absent / total < 0.22, `缺席比例 ${absent / total}`);
        const ratio = specialty / (total - absent);
        const burst = ACADEMY_MENTOR_TRAINING.presence.burstRatePct / 100;
        assert.isTrue(Math.abs(ratio - burst) < 0.06, `專長課比例 ${ratio}，應約為 burstRatePct ${burst}`);
    });

    suite.test('駐院名師：帶 1 位教官時補到五維都有得意教官且不重複；沒帶教官不補', () => {
        const roster = academyCourseRoster(enrolled('resident'));
        assert.isTrue(roster.length >= ACADEMY_COURSE_CONFIG.residentFillTo, `名單 ${roster.length} 位`);
        assert.equals(1, roster.filter((m) => m.name === '郭嘉').length);
        assert.equals(roster.length, new Set(roster.map((m) => m.id)).size);
        for (const stat of ACADEMY_STAT_KEYS) assert.isTrue(roster.some((m) => m.specialty === stat), `${stat} 沒有得意教官`);
        assert.equals(0, academyCourseRoster(enrolled('none', [])).length);
    });

    suite.test('五維彩圈：開學前幾回合駐院名師必到場站專長課；教官沒帶的武力／統率／魅力三課也亮得出彩圈', () => {
        const s = enrolled('five-rainbow');
        const cards = getAcademyCourseCards(s);
        for (const stat of ['str', 'lea', 'cha'] as const) {
            const card = cards.find((c) => c.stat === stat)!;
            assert.isTrue(card.mentors.some((m) => m.rainbow && m.isSpecialty), `${stat} 第 ${s.currentTurn} 回合沒有彩圈`);
        }
    });

    suite.test('彩圈：好感達 80 且在專長課才亮；79 或非專長課或鎖定期間不亮', () => {
        assert.isTrue(guoOn(seededAt('int', 80), 'int').rainbow);
        assert.isFalse(guoOn(seededAt('int', 79), 'int').rainbow);
        assert.isFalse(guoOn(seededAt('str', 100), 'str').rainbow);
        const locked = seededAt('int', 80);
        locked.resonanceLockTurns = 2;
        assert.isFalse(guoOn(locked, 'int').rainbow);
    });

    suite.test('加成：專長高於非專長、好感高者較高、稀有度高者較高、彩圈大幅提升', () => {
        const cold = seededAt('int', 0);
        const warm = JSON.parse(JSON.stringify(cold)) as AcademyStateSnapshot;
        yingchuanStateOf(warm).mentors[0].bond = 79;
        assert.isTrue(guoOn(warm, 'int').bonusPct > guoOn(cold, 'int').bonusPct);
        const rare = JSON.parse(JSON.stringify(cold)) as AcademyStateSnapshot;
        yingchuanStateOf(rare).mentors[0].rarity = 'SSR';
        assert.isTrue(guoOn(rare, 'int').bonusPct > guoOn(cold, 'int').bonusPct);
        assert.isTrue(guoOn(cold, 'int').bonusPct > guoOn(seededAt('str', 0), 'str').bonusPct);
        const hot = seededAt('int', 80);
        assert.isTrue(guoOn(hot, 'int').bonusPct >= 65 + guoOn(cold, 'int').bonusPct);
    });

    suite.test('同堂教官越多，該堂總加成不低於其中任一位的個別加成', () => {
        let multi = 0;
        for (let i = 0; i < 60; i++) {
            for (const card of getAcademyCourseCards(enrolled(`more-${i}`, ['xun-yu', GUO, 'chen-qun']))) {
                if (card.mentors.length < 2) continue;
                multi += 1;
                for (const m of card.mentors) assert.isTrue(card.bonusPct >= m.bonusPct, '多人同堂的總加成不可低於單人');
            }
        }
        assert.isTrue(multi > 0, '60 個種子內應出現多人同堂');
    });

    suite.test('同格協同：同課每多一位 +synergyPctPerExtraMentor，封頂 synergyCapPct（PROG-2-12573 provisional）', () => {
        const per = ACADEMY_COURSE_CONFIG.synergyPctPerExtraMentor;
        const cap = ACADEMY_COURSE_CONFIG.synergyCapPct;
        let multi = false;
        for (let i = 0; i < 60; i++) {
            for (const card of getAcademyCourseCards(enrolled(`syn-${i}`, ['xun-yu', GUO, 'chen-qun']))) {
                assert.equals(Math.min(cap, Math.max(0, card.mentors.length - 1) * per), card.synergyPct);
                if (card.mentors.length >= 2) multi = true;
            }
        }
        assert.isTrue(multi, '60 個種子內應出現多人同格');
    });

    suite.test('同格協同：人數越多加成越高，且不超過封頂（一堂上限內逐人數檢查）', () => {
        const cfg = ACADEMY_COURSE_CONFIG;
        let prev = -1;
        for (let n = 1; n <= ACADEMY_MENTOR_TRAINING.support.perCourseMax; n++) {
            const synergy = Math.min(cfg.synergyCapPct, (n - 1) * cfg.synergyPctPerExtraMentor);
            assert.isTrue(synergy >= prev, `${n} 人協同 ${synergy} 低於 ${n - 1} 人的 ${prev}`);
            assert.isTrue(synergy <= cfg.synergyCapPct, `${n} 人協同 ${synergy} 超過封頂`);
            prev = synergy;
        }
        assert.isTrue(cfg.synergyCapPct >= (ACADEMY_MENTOR_TRAINING.support.perCourseMax - 1) * cfg.synergyPctPerExtraMentor, '封頂應不低於一堂滿員的協同');
    });

    suite.test('雲遊名師（guest）：站課訓練加成乘 guestMultPct/100 無條件捨去；彩圈部分不變', () => {
        const cfg = ACADEMY_COURSE_CONFIG;
        const mult = cfg.guestMultPct ?? 100;
        assert.equals(120, mult);
        let checked = 0;
        for (let i = 0; i < 40; i++) {
            const s = enrolled(`guest-${i}`, ['xun-yu', GUO, 'chen-qun']);
            const plain = getAcademyCourseCards(s);
            try {
                for (const r of cfg.residents) r.guest = true;
                for (const card of getAcademyCourseCards(s)) {
                    const base = plain.find((c) => c.stat === card.stat)!;
                    for (const m of card.mentors) {
                        if (!cfg.residents.some((r) => r.id === m.id)) continue;
                        const before = base.mentors.find((x) => x.id === m.id);
                        if (!before) continue;
                        assert.equals(before.rainbow, m.rainbow, `${m.id} 彩圈不應因客串改變`);
                        const rainbowPart = m.rainbow ? SAME_SCHOOL_BONUS_PCT - 100 : 0;
                        const trainBefore = before.bonusPct - rainbowPart;
                        assert.equals(Math.floor((trainBefore * mult) / 100) + rainbowPart, m.bonusPct, `${m.id} 客串加成`);
                        checked += 1;
                    }
                }
            } finally {
                for (const r of cfg.residents) delete r.guest;
            }
        }
        assert.isTrue(checked > 0, '應有駐院名師被檢查到客串加成');
    });

    suite.test('沒有 guest 欄位時行為不變：改動 guestMultPct 不影響任何站課結果', () => {
        const cfg = ACADEMY_COURSE_CONFIG;
        const original = cfg.guestMultPct;
        try {
            for (let i = 0; i < 20; i++) {
                const s = enrolled(`noguest-${i}`, ['xun-yu', GUO, 'chen-qun']);
                assert.isTrue(academyCourseRoster(s).every((m) => !m.guest), '預設資料不應有客串名師');
                const before = JSON.stringify(getAcademyCourseCards(s));
                cfg.guestMultPct = 200;
                assert.equals(before, JSON.stringify(getAcademyCourseCards(s)));
            }
        } finally {
            cfg.guestMultPct = original;
        }
    });

    suite.test('預覽等於結算：整屆 36 回合逐回合比對（失敗與受挫除外）', () => {
        let compared = 0;
        let rainbowSeen = false;
        for (const seed of ['full-a', 'full-b', 'full-c']) {
            let s = enrolled(seed, ['xun-yu', GUO, 'chen-qun'], 60);
            for (let step = 0; step < 200 && !s.graduated; step++) {
                if (s.pendingInterrupt) {
                    s = resolveAcademyAction(s, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: s.interruptOptions[0] }, G);
                    continue;
                }
                if (G.blockingInteraction!(s)) {
                    s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: G.autoInteraction!(s) }, G);
                    continue;
                }
                if (s.energy < 20) {
                    s = resolveAcademyAction(s, { actionType: 'REST' }, G);
                    assert.equals(null, getAcademyLastTrainFx(s));
                    continue;
                }
                const cards = getAcademyCourseCards(s);
                const card = cards.reduce((best, c) => (c.mentors.length > best.mentors.length ? c : best), cards[(step * 3) % 5]);
                const next = train(s, card.stat);
                const fx = getAcademyLastTrainFx(next)!;
                assert.equals(card.mentors.map((m) => m.id).join(), fx.mentorIds.join());
                assert.equals(card.bonusPct, fx.bonusPct, `${seed} t${s.currentTurn} 加成`);
                rainbowSeen = rainbowSeen || fx.rainbow;
                if (!fx.failed && !fx.setback) {
                    assert.equals(card.gainPreview, fx.gain, `${seed} 第 ${s.currentTurn} 回合 ${card.stat}`);
                    // 期中達標獎勵在打斷點出現時就結算、季末天賦覺醒也在同一步加主修屬性，那一回合的屬性差會多出獎勵
                    if (next.pendingInterrupt !== 'MIDTERM' && next.talentAwakenEffect?.turn !== s.currentTurn) assert.equals(card.gainPreview, next.stats[card.stat] - s.stats[card.stat], `${seed} t${s.currentTurn} 屬性差`);
                    compared += 1;
                }
                s = next;
            }
            assert.isTrue(s.graduated, `${seed} 未結業`);
        }
        assert.isTrue(compared > 30 && rainbowSeen, `比對 ${compared} 次、彩圈 ${rainbowSeen}`);
    });

    suite.test('好感：訓練後同格教官上升（專長 ×multiplier、其他 +bondGain，JSON 驅動、上限 100）；沒同格不變', () => {
        const specGain = ACADEMY_MENTOR_TRAINING.train.bondGain * ACADEMY_MENTOR_TRAINING.train.specialtyBondMultiplier;
        const offGain = ACADEMY_MENTOR_TRAINING.train.bondGain;
        assert.equals(specGain, yingchuanStateOf(train(seededAt('int', 0), 'int')).mentors[0].bond);
        assert.equals(offGain, yingchuanStateOf(train(seededAt('str', 0), 'str')).mentors[0].bond);
        assert.equals(100, yingchuanStateOf(train(seededAt('int', 98), 'int')).mentors[0].bond);
        assert.equals(20, yingchuanStateOf(train(seededAt('str', 20), 'int')).mentors[0].bond);
        const unlocked = getAcademyLastTrainFx(train(seededAt('int', 75), 'int'))!;
        assert.isTrue(unlocked.bondChanges.find((b) => b.id === GUO)!.unlockedRainbow);
        assert.isFalse(unlocked.rainbow, '彩圈以訓練前好感判定');
    });

    suite.test('駐院名師好感寫在 courseResidentBonds', () => {
        const s = enrolled('resident-bond');
        const card = getAcademyCourseCards(s).find((c) => c.mentors.some((m) => m.id.startsWith('resident-')));
        assert.isTrue(!!card, '此種子應有駐院名師出席');
        const id = card!.mentors.find((m) => m.id.startsWith('resident-'))!.id;
        assert.isTrue((train(s, card!.stat).courseResidentBonds?.[id] ?? 0) > 0);
    });

    suite.test('重大共鳴：每位教官首次彩圈觸發一次打斷並計數，之後不再打斷', () => {
        const hot = seededAt('int', 80);
        const first = train(hot, 'int');
        assert.equals('RESONANCE', first.pendingInterrupt);
        assert.equals(1, first.resonanceHitCount);
        assert.isTrue(first.rainbowResonanceDoneIds!.indexOf(GUO) >= 0);
        const again = JSON.parse(JSON.stringify(hot)) as AcademyStateSnapshot;
        again.rainbowResonanceDoneIds = [GUO];
        const second = train(again, 'int');
        assert.equals(null, second.pendingInterrupt);
        assert.isTrue(getAcademyLastTrainFx(second)!.rainbow);
    });

    suite.test('存讀檔：站位、演出資料與共鳴紀錄保留；舊存檔缺欄可直接用', () => {
        const s = train(seededAt('int', 80), 'int');
        const record = normalizeAcademyRecord(
            JSON.parse(JSON.stringify({ committed: s, before: null, action: null, acknowledged: true })),
            { currentYear: 190, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'normal' } as never,
        )!;
        assert.equals(JSON.stringify(getAcademyCourseCards(s)), JSON.stringify(getAcademyCourseCards(record.committed)));
        assert.equals(JSON.stringify(s.lastTrainFx), JSON.stringify(getAcademyLastTrainFx(record.committed)));
        assert.equals(JSON.stringify(s.rainbowResonanceDoneIds), JSON.stringify(record.committed.rainbowResonanceDoneIds));
        const legacy = enrolled('legacy');
        delete legacy.inheritSeedHex;
        (yingchuanStateOf(legacy) as unknown as Record<string, unknown>).mentorPresence = { generalId: GUO, position: 'int' };
        assert.equals(null, getAcademyLastTrainFx(legacy));
        assert.equals(JSON.stringify(getAcademyCourseCards(legacy)), JSON.stringify(getAcademyCourseCards(JSON.parse(JSON.stringify(legacy)))));
    });

    suite.test('疲勞：上一季末結算為疲勞時失敗率 +10；連續訓練會累積（舊心情公式，五段旗標關；五段開啟時心情修正會另外加減失敗率）', () => {
        const prevMood = ACADEMY_MOOD_STAGES.enabled;
        ACADEMY_MOOD_STAGES.enabled = false;
        try { fatigueBody(); } finally { ACADEMY_MOOD_STAGES.enabled = prevMood; }
    });

    function fatigueBody(): void {
        const s = enrolled('fatigue');
        assert.equals(0, getAcademyCourseCards(s)[0].failRatePct);
        s.academyFatigue = { consecutiveTraining: 5, settledLevel: 'EXHAUSTED' };
        assert.equals(10, getAcademyCourseCards(s)[0].failRatePct);
        assert.equals(1, train(enrolled('fatigue'), 'str').academyFatigue!.consecutiveTraining);
    }

    return suite;
}
