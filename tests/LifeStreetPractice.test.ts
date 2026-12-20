/**
 * LifeStreetPractice.test.ts — 街上武將練技能、玩家一起練（PROG-2-12265）
 * 覆蓋：挑店面（作息、技能、籌備中、未到開放季、確定性）、店面清單、一起練結算（同技能加成、每日上限、冷卻、重複點、換天）、存檔正規化。
 */
import { TestSuite, assert } from './TestRunner';
import { listSkillEntries } from '../assets/scripts/core/life/skillplay/SkillEntryMap';
import type { SkillEntry } from '../assets/scripts/core/life/skillplay/SkillEntryMap';
import {
    STREET_PRACTICE_DATA, emptyPracticeJoinState, isEmptyPracticeJoinState, joinPractice, listPracticingGenerals,
    normalizePracticeJoinState, pickPracticeSpot, PRACTICE_LINE_KEYS,
} from '../assets/scripts/core/life/LifeStreetPractice';
import type { PracticeSkillProfile, StreetPracticeData } from '../assets/scripts/core/life/LifeStreetPractice';

const RAW_ENTRIES = listSkillEntries();
const openEntry = RAW_ENTRIES.find((e) => e.spotStatus === 'open' && e.unlock.minSeason <= 1) as SkillEntry;
// 景點陸續開放後資料可能已無籌備中入口：挑另一個景點的開放入口，改成籌備中來測
const realPrep = RAW_ENTRIES.find((e) => e.spotStatus === 'preparing' && e.unlock.minSeason <= 1);
const prepBase = realPrep ?? RAW_ENTRIES.find((e) => e.spotStatus === 'open' && e.unlock.minSeason <= 1 && e.spotId !== openEntry.spotId) as SkillEntry;
const prepEntry: SkillEntry = realPrep ?? { ...prepBase, spotStatus: 'preparing' };
const ENTRIES = RAW_ENTRIES.map((e) => (e === prepBase ? prepEntry : e));
const lateEntry = ENTRIES.find((e) => e.unlock.minSeason > 1);

/** 全時段必練的資料，排除機率干擾 */
const ALWAYS: StreetPracticeData = {
    ...STREET_PRACTICE_DATA,
    chanceByPeriod: { morning: 1, noon: 1, afternoon: 1, evening: 1, night: 1 },
};
const mk = (skills: Record<string, number>, hobby: string[] = []): PracticeSkillProfile => ({ skills, hobby });

export function createLifeStreetPracticeSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetPractice 街上練技能與一起練 (PROG-2-12265)');

    suite.test('前提：入口表有開放與籌備中的景點', () => {
        assert.isTrue(!!openEntry && !!prepEntry);
    });

    suite.test('無技能（沒有熟練也沒有愛好）不出門練', () => {
        assert.equals(null, pickPracticeSpot('g1', 1, mk({}), ENTRIES, { data: ALWAYS }));
        assert.equals(null, pickPracticeSpot('g1', 1, mk({ [openEntry.skillId]: 0 }), ENTRIES, { data: ALWAYS }));
    });

    suite.test('有技能且機率必中：去該技能對應的店面', () => {
        const p = pickPracticeSpot('g1', 3, mk({ [openEntry.skillId]: 2 }), ENTRIES, { data: ALWAYS });
        assert.isTrue(!!p);
        assert.equals(openEntry.spotId, p!.spotId);
        assert.equals(openEntry.skillId, p!.skillId);
        assert.equals(openEntry.hotspotId, p!.hotspotId);
    });

    suite.test('愛好也算（等級 0 但列為愛好）', () => {
        const p = pickPracticeSpot('g1', 3, mk({}, [openEntry.skillId]), ENTRIES, { data: ALWAYS });
        assert.equals(openEntry.skillId, p!.skillId);
    });

    suite.test('籌備中的店面不選：只會的技能在籌備中就不出門', () => {
        assert.equals(null, pickPracticeSpot('g1', 3, mk({ [prepEntry.skillId]: 3 }), ENTRIES, { data: ALWAYS }));
        // 兩項技能並存時永遠只選開放的
        for (let d = 0; d < 30; d++) {
            const p = pickPracticeSpot('g1', 3, mk({ [prepEntry.skillId]: 5, [openEntry.skillId]: 1 }), ENTRIES, { data: ALWAYS, dayKey: d });
            assert.equals(openEntry.skillId, p!.skillId);
        }
    });

    suite.test('未到開放季的技能不選', () => {
        if (!lateEntry) return;
        assert.equals(null, pickPracticeSpot('g1', 3, mk({ [lateEntry.skillId]: 3 }), ENTRIES, { data: ALWAYS, seasonIndex: lateEntry.unlock.minSeason - 1 }));
    });

    suite.test('夜間機率為 0（暫定資料）：睡覺時段不練', () => {
        for (let d = 0; d < 20; d++) assert.equals(null, pickPracticeSpot('g1', 7, mk({ [openEntry.skillId]: 3 }), ENTRIES, { dayKey: d }));
    });

    suite.test('確定性：同一天同時段同武將結果一致；時段越界會夾到 1～7', () => {
        const prof = mk({ [openEntry.skillId]: 2 });
        const a = pickPracticeSpot('g1', 3, prof, ENTRIES, { data: ALWAYS, dayKey: 5 });
        const b = pickPracticeSpot('g1', 3, prof, ENTRIES, { data: ALWAYS, dayKey: 5 });
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(JSON.stringify(pickPracticeSpot('g1', 99, prof, ENTRIES, { data: ALWAYS })), JSON.stringify(pickPracticeSpot('g1', 7, prof, ENTRIES, { data: ALWAYS })));
        assert.equals(null, pickPracticeSpot('', 3, prof, ENTRIES, { data: ALWAYS }));
    });

    suite.test('暫定機率下，白天長期會有出門與不出門兩種結果', () => {
        const prof = mk({ [openEntry.skillId]: 2 });
        let out = 0;
        for (let d = 0; d < 200; d++) if (pickPracticeSpot('g1', 4, prof, ENTRIES, { dayKey: d })) out++;
        assert.isTrue(out > 20 && out < 180, `出門 ${out}/200`);
    });

    suite.test('listPracticingGenerals：只列此店面、依 id 排序、受每店上限限制', () => {
        const roster = ['g5', 'g2', 'g4', 'g1', 'g3'].map((id) => ({ generalId: id, profile: mk({ [openEntry.skillId]: 1 }) }));
        roster.push({ generalId: 'other', profile: mk({ [prepEntry.skillId]: 1 }) });
        const time = { dayKey: 1, hourSlot: 3, seasonIndex: 1 };
        const list = listPracticingGenerals(openEntry.spotId, time, roster, ENTRIES, ALWAYS);
        assert.equals(ALWAYS.maxPerSpot, list.length);
        assert.equals('g1', list[0].generalId);
        assert.equals('g2', list[1].generalId);
        assert.lengthEquals(0, listPracticingGenerals(prepEntry.spotId, time, roster, ENTRIES, ALWAYS));
        assert.lengthEquals(0, listPracticingGenerals(openEntry.spotId, time, [], ENTRIES, ALWAYS));
    });

    const gProf = mk({ [openEntry.skillId]: 2 });
    const ctx = (dayKey: number, hourSlot: number, generalProfile = gProf) => ({ time: { dayKey, hourSlot, seasonIndex: 1 }, generalProfile, entryMap: ENTRIES, data: ALWAYS });
    const sid = openEntry.skillId;

    suite.test('一起練：玩家沒練過 → 基本友誼＋少量熟練＋基本台詞', () => {
        const r = joinPractice(emptyPracticeJoinState(), mk({}), 'g1', sid, ctx(1, 3));
        assert.isTrue(r.ok);
        assert.equals(ALWAYS.join.friendBase, r.friendshipDelta);
        assert.equals(ALWAYS.join.expBase, r.skillExpDelta);
        assert.isFalse(r.sameSkill);
        assert.equals(PRACTICE_LINE_KEYS.together, r.lineKey);
    });

    suite.test('一起練：同技能有加成與專屬台詞', () => {
        const r = joinPractice(emptyPracticeJoinState(), mk({ [sid]: 1 }), 'g1', sid, ctx(1, 3));
        assert.equals(ALWAYS.join.friendBase + ALWAYS.join.sameSkillBonus, r.friendshipDelta);
        assert.equals(ALWAYS.join.expBase + ALWAYS.join.expSameSkillBonus, r.skillExpDelta);
        assert.isTrue(r.sameSkill);
        assert.equals(PRACTICE_LINE_KEYS.sameSkill, r.lineKey);
    });

    suite.test('一起練：武將愛好該技能再加一點，用愛好台詞', () => {
        const r = joinPractice(emptyPracticeJoinState(), mk({}), 'g1', sid, ctx(1, 3, mk({ [sid]: 2 }, [sid])));
        assert.equals(ALWAYS.join.friendBase + ALWAYS.join.hobbyBonus, r.friendshipDelta);
        assert.equals(PRACTICE_LINE_KEYS.hobby, r.lineKey);
    });

    suite.test('一起練：武將沒在練（無技能／技能不符）→ 拒絕且狀態不變', () => {
        const s0 = emptyPracticeJoinState();
        const r1 = joinPractice(s0, mk({}), 'g1', sid, ctx(1, 3, mk({})));
        assert.isFalse(r1.ok);
        assert.equals('not_practicing', r1.reason);
        assert.isTrue(r1.state === s0);
        const r2 = joinPractice(s0, mk({}), 'g1', 'no_such_skill', ctx(1, 3));
        assert.equals('not_practicing', r2.reason);
        assert.equals(0, r2.friendshipDelta);
    });

    suite.test('重複點：冷卻內拒絕，過了冷卻可再練', () => {
        const s1 = joinPractice(emptyPracticeJoinState(), mk({}), 'g1', sid, ctx(1, 3)).state;
        const again = joinPractice(s1, mk({}), 'g1', sid, ctx(1, 3));
        assert.isFalse(again.ok);
        assert.equals('cooldown', again.reason);
        assert.equals(PRACTICE_LINE_KEYS.cooldown, again.lineKey);
        const later = joinPractice(s1, mk({}), 'g1', sid, ctx(1, 3 + ALWAYS.join.cooldownSlots));
        assert.isTrue(later.ok);
    });

    suite.test('每季上限：單一武將達上限後友誼為 0，台詞改 capped；換天不恢復，換季恢復', () => {
        const capData: StreetPracticeData = { ...ALWAYS, join: { ...ALWAYS.join, seasonCapPerGeneral: 6 } };
        const cc = (dayKey: number, slot: number, seasonIndex = 1) => ({ time: { dayKey, hourSlot: slot, seasonIndex }, generalProfile: gProf, entryMap: ENTRIES, data: capData });
        let s = emptyPracticeJoinState();
        let total = 0;
        let hitCap = false;
        for (let slot = 1; slot <= 7; slot += ALWAYS.join.cooldownSlots) {
            const r = joinPractice(s, mk({}), 'g1', sid, cc(1, slot));
            assert.isTrue(r.ok);
            total += r.friendshipDelta;
            s = r.state;
            if (r.friendshipDelta === 0) { hitCap = true; assert.equals(PRACTICE_LINE_KEYS.capped, r.lineKey); assert.isTrue(r.capped); }
        }
        assert.equals(capData.join.seasonCapPerGeneral, total);
        assert.isTrue(hitCap);
        const nextDay = joinPractice(s, mk({}), 'g1', sid, cc(2, 3));
        assert.equals(0, nextDay.friendshipDelta);
        assert.equals(2, nextDay.state.dayKey);
        const nextSeason = joinPractice(nextDay.state, mk({}), 'g1', sid, cc(2, 5, 2));
        assert.equals(ALWAYS.join.friendBase, nextSeason.friendshipDelta);
        assert.equals(2, nextSeason.state.seasonIndex);
    });

    suite.test('每日總上限與熟練上限：多位武將合計不超過', () => {
        const tiny: StreetPracticeData = { ...ALWAYS, join: { ...ALWAYS.join, seasonCapTotal: 3, expDailyCap: 3 } };
        const c = (slot: number) => ({ ...ctx(1, slot), data: tiny });
        let s = emptyPracticeJoinState();
        const r1 = joinPractice(s, mk({}), 'g1', sid, c(3)); s = r1.state;
        const r2 = joinPractice(s, mk({}), 'g2', sid, c(3));
        assert.equals(2, r1.friendshipDelta);
        assert.equals(1, r2.friendshipDelta);
        assert.isTrue(r2.capped);
        assert.equals(1, r2.skillExpDelta);
        assert.equals(3, r2.state.expToday);
    });

    suite.test('存檔正規化：垃圾輸入回空狀態，合法資料保留，空狀態不入檔', () => {
        for (const bad of [undefined, null, 5, 'x', [], {}]) assert.isTrue(isEmptyPracticeJoinState(normalizePracticeJoinState(bad)));
        const s = joinPractice(emptyPracticeJoinState(), mk({}), 'g1', sid, ctx(4, 3)).state;
        const back = normalizePracticeJoinState(JSON.parse(JSON.stringify(s)));
        assert.equals(JSON.stringify(s), JSON.stringify(back));
        assert.isFalse(isEmptyPracticeJoinState(back));
        const dirty = normalizePracticeJoinState({ dayKey: -1, seasonIndex: 'x', friendToday: { a: -2, b: 1.5, c: 3 }, expToday: 'x', lastJoin: { k: 'z', m: 7 } });
        assert.equals(0, dirty.dayKey);
        assert.equals(0, dirty.seasonIndex);
        assert.equals(3, dirty.friendToday.c);
        assert.equals(undefined, dirty.friendToday.a);
        assert.equals(7, dirty.lastJoin.m);
    });

    suite.test('暫定資料標 provisional，且台詞 key 全有翻譯申請', () => {
        assert.isTrue(STREET_PRACTICE_DATA.provisional);
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const req = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'i18n-requests', 'PROG-2-12265.json'), 'utf8')) as { requests: { key: string }[] };
        const keys = new Set(req.requests.map((r) => r.key));
        for (const k of Object.values(PRACTICE_LINE_KEYS)) assert.isTrue(keys.has(k), `缺翻譯：${k}`);
    });

    return suite;
}
