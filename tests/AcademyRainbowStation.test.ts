/**
 * AcademyRainbowStation — 教官站位彩圈頻率與加分單調性（200 局固定種子，只跑站位純邏輯）
 *
 * 不跑整局引擎模擬：每回合只呼叫 stationAcademyCourses／applyAcademyCourseBonds，
 * 並照引擎的規則寫入 rainbowLastTurn 與 rainbowTotalCount（不失敗、本課 rainbowCount > 0 才寫）。
 * 不擲失敗率、不計 Gimmick，所以結果只反映教官站位與彩圈冷卻本身。
 *
 * 規則：
 *   1. 每局彩圈出現 6～10 次，且第 6 回合以前（第 1～5 回合）至少 1 次。
 *   2. 同一堂課的教官越多、好感越高，加分越高（不減少）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_COURSE_CONFIG,
    applyAcademyCourseBonds,
    stationAcademyCourses,
} from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import {
    ACADEMY_STAT_KEYS,
    ACADEMY_TOTAL_TURNS,
    AcademyControlMode,
    AcademyId,
    type AcademyStateSnapshot,
    type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const GAMES = 200;
const SEED_PREFIX = 'rainbowtest';
const GUO = 'guo-jia';
const XUN = 'xun-yu';

/** 固定種子：同一組種子永遠得到同一局 */
const gameSeed = (i: number): string => `${SEED_PREFIX}-${i}`;

function enrolled(seed: string, mentorIds: readonly string[], bond: number): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-rainbowtest', childId: 'child-rainbowtest', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = mentorIds.map((id) => ({ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!, initialBond: bond }));
    return assignYingchuanMentors(base, defs);
}

/** 不含駐院名師的站位：刪掉 courseResidentBonds 且回合 ≥ 2，讓 academyCourseRoster 只回傳玩家帶入的教官 */
function playerOnly(seed: string, mentorIds: readonly string[], bond: number, turn: number): AcademyStateSnapshot {
    const s = enrolled(seed, mentorIds, bond);
    delete (s as { courseResidentBonds?: unknown }).courseResidentBonds;
    s.currentTurn = turn;
    return s;
}

/**
 * 訓練選課政策（固定，不隨機）：
 *   greedy：有任一課本回合亮彩圈就訓練它（玩家一律選彩圈）；
 *   roundRobin：不看彩圈，依序輪流五課（turn - 1 取餘）。
 */
type TrainPolicy = 'greedy' | 'roundRobin';

function chooseTarget(s: AcademyStateSnapshot, station: ReturnType<typeof stationAcademyCourses>, policy: TrainPolicy): AcademyStatKey {
    const hit = policy === 'greedy' ? ACADEMY_STAT_KEYS.find((k) => station[k].rainbowCount > 0) : undefined;
    return hit ?? ACADEMY_STAT_KEYS[(s.currentTurn - 1) % ACADEMY_STAT_KEYS.length];
}

interface GameResult {
    rainbowTurns: number[];
}

/** 一局 36 回合的站位純邏輯，不含失敗擲骰與 Gimmick */
function playGame(seed: string, policy: TrainPolicy): GameResult {
    const s = enrolled(seed, [GUO], 0);
    const rainbowTurns: number[] = [];
    for (let turn = 1; turn <= ACADEMY_TOTAL_TURNS; turn++) {
        s.currentTurn = turn;
        const station = stationAcademyCourses(s);
        const target = chooseTarget(s, station, policy);
        const here = station[target];
        if (here.rainbowCount > 0) {
            rainbowTurns.push(turn);
            s.rainbowLastTurn = { ...(s.rainbowLastTurn ?? {}), [target]: turn };
            s.rainbowTotalCount = (s.rainbowTotalCount ?? 0) + 1;
        }
        applyAcademyCourseBonds(s, here.mentors);
    }
    return { rainbowTurns };
}

export function createAcademyRainbowStationSuite(): TestSuite {
    const suite = new TestSuite('AcademyRainbowStation (教官站位彩圈頻率與加分單調性，200 局固定種子)');

    for (const policy of ['greedy', 'roundRobin'] as const) {
        suite.test(`規則 1（${policy}）：${GAMES} 局每局彩圈 6～10 次，且第 1～5 回合至少 1 次`, () => {
            for (let i = 0; i < GAMES; i++) {
                const { rainbowTurns } = playGame(gameSeed(i), policy);
                assert.isTrue(rainbowTurns.length >= 6 && rainbowTurns.length <= 10,
                    `第 ${i} 局（${gameSeed(i)}）彩圈 ${rainbowTurns.length} 次，回合 ${rainbowTurns.join(',')}`);
                assert.isTrue(rainbowTurns.some((t) => t <= 5),
                    `第 ${i} 局（${gameSeed(i)}）第 6 回合以前沒有彩圈，回合 ${rainbowTurns.join(',')}`);
            }
        });
    }

    suite.test('規則 2a：同一教官站同一課，好感越高加分不降（同種子、同回合，只改好感）', () => {
        let compared = 0;
        for (let i = 0; i < GAMES; i++) {
            for (let turn = 2; turn <= ACADEMY_TOTAL_TURNS; turn += 4) {
                const bonuses: Array<{ bond: number; stat: AcademyStatKey; pct: number }> = [];
                for (const bond of [0, 40, 79, 80, 100]) {
                    const station = stationAcademyCourses(playerOnly(gameSeed(i), [GUO], bond, turn));
                    const stat = ACADEMY_STAT_KEYS.find((k) => station[k].mentors.some((m) => m.id === GUO));
                    if (stat) bonuses.push({ bond, stat, pct: station[stat].bonusPct });
                }
                // 站位只由種子與回合決定，好感不影響站哪課，所以五種好感落在同一課
                if (bonuses.length < 2) continue;
                const stat0 = bonuses[0].stat;
                assert.isTrue(bonuses.every((b) => b.stat === stat0), `第 ${i} 局第 ${turn} 回合站位隨好感改變`);
                for (let k = 1; k < bonuses.length; k++) {
                    assert.isTrue(bonuses[k].pct >= bonuses[k - 1].pct,
                        `第 ${i} 局第 ${turn} 回合 好感 ${bonuses[k - 1].bond}→${bonuses[k].bond} 加分由 ${bonuses[k - 1].pct} 降到 ${bonuses[k].pct}`);
                }
                compared += 1;
            }
        }
        assert.isTrue(compared > 0, '沒有任何可比較的站位');
    });

    suite.test('規則 2b：同一堂課多一位教官，加分不降，且多一位時嚴格變高', () => {
        let strictGains = 0;
        for (let i = 0; i < GAMES; i++) {
            for (let turn = 2; turn <= ACADEMY_TOTAL_TURNS; turn += 4) {
                const seed = gameSeed(i);
                const solo = stationAcademyCourses(playerOnly(seed, [GUO], 80, turn));
                const pair = stationAcademyCourses(playerOnly(seed, [GUO, XUN], 80, turn));
                for (const stat of ACADEMY_STAT_KEYS) {
                    const before = solo[stat];
                    const after = pair[stat];
                    assert.isTrue(after.bonusPct >= before.bonusPct,
                        `第 ${i} 局第 ${turn} 回合 ${stat} 多一位教官加分由 ${before.bonusPct} 降到 ${after.bonusPct}`);
                    // 兩人都站同一課時，人數多一位、協同加成必定增加，加分應嚴格變高
                    if (before.mentors.length === 1 && after.mentors.length === 2 && after.mentors.some((m) => m.id === GUO)) {
                        assert.isTrue(after.bonusPct > before.bonusPct,
                            `第 ${i} 局第 ${turn} 回合 ${stat} 同課加人卻沒有加分（${before.bonusPct}→${after.bonusPct}）`);
                        strictGains += 1;
                    }
                }
            }
        }
        assert.isTrue(strictGains > 0, '沒有任何「同課兩人」的情境可檢查');
    });

    suite.test('設定讀取：彩圈冷卻參數與本測試假設一致（全域冷卻 3、單課冷卻 6）', () => {
        assert.equals(3, ACADEMY_COURSE_CONFIG.rainbowGlobalCooldownTurns);
        assert.equals(6, ACADEMY_COURSE_CONFIG.rainbowCooldownTurns);
    });

    return suite;
}
