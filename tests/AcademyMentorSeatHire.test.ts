/**
 * AcademyMentorSeatHire — 單人聘任先生（assignSingleMentorSeat，丙1b）headless 測試
 *
 * 涵蓋：T1 空位寫入、T2 位子在位不寫、T3 人選被擋（不在名冊／被俘／出征／借調／已任教）、
 * T4 不回算、T5 重複呼叫只生效一次、T6 費用（現有聘任不收費，本函式不收）、T7 正式存檔讀回。
 * assignYingchuanMentors 本身未改，其既有測試在 tests/YingchuanAcademy.test.ts（約 236～242 行）。
 *
 * Unity 對照：EditMode Test，直接驅動純函式，不開場景。
 */
import { assert, TestSuite } from './TestRunner';
import { standaloneAcademyRig } from './AcademyApiRig';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { AcademySaveRecord } from '../assets/scripts/core/systems/nurture/AcademyAntiSLManager';
import {
    YINGCHUAN_GIMMICK,
    YINGCHUAN_MENTOR_CATALOG,
    YingchuanSeatHireDeps,
    YingchuanSeatHireReason,
    assignSingleMentorSeat,
    assignYingchuanMentors,
    yingchuanStateOf,
} from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import type { AcademyRecordPort, PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';

const ADMISSION = {
    worldSeed: 'world-seat-hire',
    clanUuid: 'clan-seat-hire',
    childId: 'child-seat-hire',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 60,
    initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 },
};

/** 目錄：荀彧（座位 0，會被視為已離任）、郭嘉（座位 1，在名冊內）、陳群（候選人） */
const XUN = YINGCHUAN_MENTOR_CATALOG[0];
const GUO = YINGCHUAN_MENTOR_CATALOG[1];
const CHEN = YINGCHUAN_MENTOR_CATALOG[2];

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

/** 不含先生名單的快照副本：用來比對「除了先生座位以外什麼都沒動」 */
function withoutMentors(state: AcademyStateSnapshot): unknown {
    const copy = clone(state);
    delete (copy.gimmickStatePayload as { mentors?: unknown }).mentors;
    return copy;
}

/** 開局快照：座位 0＝荀彧（已不在名冊，空位）、座位 1＝郭嘉（在名冊內） */
function startState(): AcademyStateSnapshot {
    const s = createAcademySnapshot({ ...ADMISSION }, YINGCHUAN_GIMMICK);
    return assignYingchuanMentors(s, [XUN, GUO]);
}

/** 預設名冊：荀彧已不在名冊，郭嘉與陳群在名冊內；其餘條件都不成立 */
function deps(over: Partial<{ roster: string[]; captive: string[]; expedition: string[]; borrowed: string[]; teaching: string[] }> = {}): YingchuanSeatHireDeps {
    const roster = new Set(over.roster ?? [GUO.generalId, CHEN.generalId]);
    const captive = new Set(over.captive ?? []);
    const expedition = new Set(over.expedition ?? []);
    const borrowed = new Set(over.borrowed ?? []);
    const teaching = new Set(over.teaching ?? []);
    return {
        isInRoster: (id) => roster.has(id),
        isCaptive: (id) => captive.has(id),
        isOnExpedition: (id) => expedition.has(id),
        isBorrowed: (id) => borrowed.has(id),
        isTeaching: (id) => teaching.has(id),
    };
}

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}

export function createAcademyMentorSeatHireSuite(): TestSuite {
    const suite = new TestSuite('AcademyMentorSeatHire (單人聘任先生 丙1b)');

    suite.test('T1 位子真的空著 → 成功寫入，該位子之後為該人選', () => {
        const s = startState();
        const r = assignSingleMentorSeat(s, 0, CHEN, deps());
        assert.isTrue(r.ok, '空位應成功');
        if (!r.ok) return;
        assert.equals(0, r.seat);
        const mentors = yingchuanStateOf(r.state).mentors;
        assert.equals(CHEN.generalId, mentors[0].generalId);
        assert.equals(CHEN.name, mentors[0].name);
        assert.equals(CHEN.category, mentors[0].category);
        assert.equals(0, mentors[0].bond, '初始羈絆為 initialBond ?? 0');
        assert.isFalse(mentors[0].epiphanyDone);
        assert.equals(GUO.generalId, mentors[1].generalId, '其他座位不動');
    });

    suite.test('T2 位子在位（不空）→ 回失敗，名單完全不變（深比對）', () => {
        const s = startState();
        const before = JSON.stringify(s);
        const r = assignSingleMentorSeat(s, 1, CHEN, deps());
        assert.isFalse(r.ok);
        assert.equals('SEAT_NOT_VACANT', (r as { reason: YingchuanSeatHireReason }).reason);
        assert.equals(before, JSON.stringify(s), '輸入快照不動');
        assert.equals(JSON.stringify(yingchuanStateOf(s).mentors), JSON.stringify(yingchuanStateOf(JSON.parse(before) as AcademyStateSnapshot).mentors));
    });

    suite.test('T2b 座位編號超出名單 → 回失敗，不寫入', () => {
        const s = startState();
        const before = JSON.stringify(s);
        const r = assignSingleMentorSeat(s, 5, CHEN, deps());
        assert.isFalse(r.ok);
        assert.equals('SEAT_OUT_OF_RANGE', (r as { reason: YingchuanSeatHireReason }).reason);
        assert.equals(before, JSON.stringify(s));
    });

    suite.test('T3 人選不在名冊／被俘／出征／借調／已任教／已在座 → 各一案，回失敗、不寫入', () => {
        const cases: Array<{ name: string; d: YingchuanSeatHireDeps; candidate: typeof CHEN; reason: YingchuanSeatHireReason }> = [
            { name: '不在名冊', d: deps({ roster: [GUO.generalId] }), candidate: CHEN, reason: 'NOT_IN_ROSTER' },
            { name: '被俘', d: deps({ captive: [CHEN.generalId] }), candidate: CHEN, reason: 'CAPTIVE' },
            { name: '出征', d: deps({ expedition: [CHEN.generalId] }), candidate: CHEN, reason: 'ON_EXPEDITION' },
            { name: '借調', d: deps({ borrowed: [CHEN.generalId] }), candidate: CHEN, reason: 'BORROWED' },
            { name: '已任教', d: deps({ teaching: [CHEN.generalId] }), candidate: CHEN, reason: 'ALREADY_TEACHING' },
            { name: '已在座（另一位子）', d: deps(), candidate: GUO, reason: 'ALREADY_SEATED' },
        ];
        for (const c of cases) {
            const s = startState();
            const before = JSON.stringify(s);
            const r = assignSingleMentorSeat(s, 0, c.candidate, c.d);
            assert.isFalse(r.ok, `${c.name} 應失敗`);
            assert.equals(c.reason, (r as { reason: YingchuanSeatHireReason }).reason, `${c.name} 原因`);
            assert.equals(before, JSON.stringify(s), `${c.name} 不寫入`);
        }
    });

    suite.test('T4 不回算：已上課程、成績、其他先生羈絆在呼叫前後相同', () => {
        const s = startState();
        // 模擬已上過的課：郭嘉羈絆 40、能力與紀錄都已有數值
        yingchuanStateOf(s).mentors[1].bond = 40;
        s.currentTurn = 9;
        s.stepIndex = 2;
        s.energy = 55;
        const before = clone(s);
        const r = assignSingleMentorSeat(s, 0, CHEN, deps());
        assert.isTrue(r.ok);
        if (!r.ok) return;
        assert.equals(JSON.stringify(withoutMentors(before)), JSON.stringify(withoutMentors(r.state)), '除先生名單外完全不變');
        assert.equals(9, r.state.currentTurn, '回合不重設');
        assert.equals(2, r.state.stepIndex, '步驟不重設');
        assert.equals(40, yingchuanStateOf(r.state).mentors[1].bond, '既有羈絆不回算');
        assert.equals(JSON.stringify(before.stats), JSON.stringify(r.state.stats), '成績（五維）不回算');
        assert.equals(JSON.stringify(before.chronicles), JSON.stringify(r.state.chronicles), '紀錄不回算');
    });

    suite.test('T5 重複呼叫兩次 → 只生效一次（在位人數只多一人，第二次回失敗）', () => {
        const s = startState();
        const roster = deps();
        const countIn = (st: AcademyStateSnapshot): number =>
            yingchuanStateOf(st).mentors.filter((m) => roster.isInRoster(m.generalId)).length;
        const first = assignSingleMentorSeat(s, 0, CHEN, roster);
        assert.isTrue(first.ok);
        if (!first.ok) return;
        assert.equals(countIn(s) + 1, countIn(first.state), '第一次：在位人數 +1');
        const second = assignSingleMentorSeat(first.state, 0, CHEN, roster);
        assert.isFalse(second.ok, '第二次應失敗');
        assert.equals('SEAT_NOT_VACANT', (second as { reason: YingchuanSeatHireReason }).reason);
        assert.equals(2, yingchuanStateOf(first.state).mentors.length, '名單長度不變（補的是空位，不是加一格）');
        assert.equals(1, yingchuanStateOf(first.state).mentors.filter((m) => m.generalId === CHEN.generalId).length, '陳群只出現一次');
    });

    suite.test('T6 費用：現有聘任不收費（assignYingchuanMentors 無費用），本函式也不收；能力與精力不扣', () => {
        // 依據：assignYingchuanMentors 只寫 mentors，不碰 energy、stats、紀錄；沒有聘任費用規則，故本函式不扣任何東西
        const s = startState();
        const r = assignSingleMentorSeat(s, 0, CHEN, deps());
        assert.isTrue(r.ok);
        if (!r.ok) return;
        assert.equals(s.energy, r.state.energy, '精力不扣');
        assert.equals(JSON.stringify(s.stats), JSON.stringify(r.state.stats), '五維不扣');
        assert.equals(JSON.stringify(s.chronicles), JSON.stringify(r.state.chronicles), '不寫收費紀錄');
        assert.equals(JSON.stringify(withoutMentors(s)), JSON.stringify(withoutMentors(r.state)), '其餘欄位完全不變');
    });

    suite.test('T7 存檔讀回：寫入後經正式存檔（save.write）再讀回，先生仍在該位子', async () => {
        const s = startState();
        const r = assignSingleMentorSeat(s, 0, CHEN, deps());
        assert.isTrue(r.ok);
        if (!r.ok) return;
        const port = new FakePort();
        const rig = standaloneAcademyRig(port);
        const record = { committed: r.state, before: null, action: null, acknowledged: true } as unknown as AcademySaveRecord;
        await rig.api.saveRecord(record);
        const loaded = await rig.api.loadRecord();
        assert.isTrue(loaded !== null, '讀得回存檔');
        if (!loaded) return;
        const mentors = yingchuanStateOf(loaded.committed).mentors;
        assert.equals(CHEN.generalId, mentors[0].generalId, '讀回後座位 0 仍是陳群');
        assert.equals(GUO.generalId, mentors[1].generalId, '讀回後座位 1 仍是郭嘉');
    });

    suite.test('T8 轉蛋教官卡（cardId）：空位可入座、不查名冊（卡不在武將名冊也成功）；已任教擋下、不寫入', () => {
        const s = startState();
        const cardCandidate = { ...CHEN, generalId: 'SUP_CHEN_CARD', cardId: 'SUP_CHEN_CARD' };
        // 名冊只有郭嘉與陳群武將，卡 id 不在名冊內：卡應不受名冊限制
        const ok = assignSingleMentorSeat(s, 0, cardCandidate, deps());
        assert.isTrue(ok.ok, '教官卡空位應成功');
        if (ok.ok) {
            const seated = yingchuanStateOf(ok.state).mentors[0] as unknown as { uid?: string; generalId: string };
            assert.equals('mentor-supcard-SUP_CHEN_CARD', seated.uid ?? '', '座位 uid 為教官卡前綴');
            assert.equals('SUP_CHEN_CARD', seated.generalId);
        }
        // 已任教（在別處站課）→ 擋下
        const teaching = assignSingleMentorSeat(s, 0, cardCandidate, deps({ teaching: ['SUP_CHEN_CARD'] }));
        assert.isFalse(teaching.ok, '已任教的教官卡應失敗');
        assert.equals('ALREADY_TEACHING', (teaching as { reason: YingchuanSeatHireReason }).reason);
    });

    suite.test('T9 未滿的空槽（陣列無該索引、座位上限內）視為空位：尾端依序補成功；跳格擋下、不寫入', () => {
        // 只指派一位（陣列長 1），座位上限預設 3：索引 1 是尾端空槽
        const s = assignYingchuanMentors(createAcademySnapshot({ ...ADMISSION, childId: 'child-tail' }, YINGCHUAN_GIMMICK), [XUN]);
        assert.equals(1, yingchuanStateOf(s).mentors.length);
        const tail = assignSingleMentorSeat(s, 1, CHEN, deps());
        assert.isTrue(tail.ok, '尾端空槽應成功');
        if (tail.ok) {
            assert.equals(2, yingchuanStateOf(tail.state).mentors.length);
            assert.equals(CHEN.generalId, yingchuanStateOf(tail.state).mentors[1].generalId);
        }
        // 索引 2 會跨過空的索引 1 → 擋下，不留洞
        const before = JSON.stringify(s);
        const gap = assignSingleMentorSeat(s, 2, CHEN, deps());
        assert.isFalse(gap.ok, '跳格應失敗');
        assert.equals('SEAT_GAP', (gap as { reason: YingchuanSeatHireReason }).reason);
        assert.equals(before, JSON.stringify(s), '跳格不寫入');
    });

    return suite;
}
