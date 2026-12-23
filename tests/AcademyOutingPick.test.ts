/**
 * AcademyOutingPick.test.ts — 學府出遊依季節從 academy-outing-events.json 抽事件：
 * 季節對應、確定性（同存檔同回合重播一致）、事件數值套用、舊存檔（缺 inheritSeedHex）相容。
 */
import { assert, TestSuite } from './TestRunner';
import outingEvents from '../assets/resources/data/academy-outing-events.json';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_MOOD_STAGES } from '../assets/scripts/core/systems/nurture/AcademyMood';
import { outingSeasonOf, pickAcademyOutingEvent } from '../assets/scripts/core/systems/nurture/AcademyOutingEventPick';
import {
    cloneAcademySnapshot,
    createAcademySnapshot,
    resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_ENERGY_MAX, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = 'a'.repeat(64);

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
}

/** 這幾個測試驗的是舊（旗標關閉）心情公式；五段心情預設開啟後要明確關掉，跑完還原 */
function withLegacyMood<T>(fn: () => T): T {
    const prev = ACADEMY_MOOD_STAGES.enabled;
    ACADEMY_MOOD_STAGES.enabled = false;
    try { return fn(); } finally { ACADEMY_MOOD_STAGES.enabled = prev; }
}

export function createAcademyOutingPickSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingPick (學府出遊依季節抽事件)');

    suite.test('季序循環對應四季，抽到的事件都屬於該季', () => {
        const seasons = outingEvents.seasons;
        for (let idx = 0; idx < 8; idx++) {
            assert.equals(seasons[idx % 4], outingSeasonOf(idx), `季序 ${idx}`);
            const pick = pickAcademyOutingEvent(ROOT, 10 + idx, idx);
            const ev = outingEvents.outingEvents.find((e) => e.id === pick.id);
            assert.isTrue(ev !== undefined, `${pick.id} 存在於新檔`);
            assert.equals(seasons[idx % 4], ev!.season, `${pick.id} 季節`);
            assert.equals(ev!.placeKey, pick.placeKey, 'placeKey 來自事件');
            assert.equals(ev!.titleKey, pick.titleKey, 'titleKey 來自事件');
            assert.equals(ev!.lineKey, pick.lineKey, 'lineKey 來自事件');
            assert.equals(ev!.moodDelta, pick.moodDelta, 'moodDelta 來自事件');
            assert.inRange(pick.energyGain, ev!.energyGain.min, ev!.energyGain.max, 'energyGain 在事件範圍內');
        }
    });

    suite.test('同根種子同回合重播得到同一則事件；換回合會重新抽', () => {
        const a = pickAcademyOutingEvent(ROOT, 7, 1);
        const b = pickAcademyOutingEvent(ROOT, 7, 1);
        assert.equals(JSON.stringify(a), JSON.stringify(b), '同輸入同結果');
        const seen = new Set<string>();
        for (let turn = 1; turn <= 40; turn++) seen.add(pickAcademyOutingEvent(ROOT, turn, 0).id);
        assert.isTrue(seen.size > 1, '不同回合應能抽到不同事件');
    });

    suite.test('出遊結算寫入 lastOutingEvent（含 placeKey），精力與心情套用事件數值並夾限（舊心情公式，五段旗標關）', () => withLegacyMood(() => {
        const s = fresh();
        s.energy = 40;
        s.mood = 50;
        const expected = pickAcademyOutingEvent(s.inheritSeedHex ?? `${s.clanUuid}|${s.childId}|${s.academyId}`, s.currentTurn, 0);
        const after = resolveAcademyAction(s, { actionType: 'OUTING' });
        assert.equals(expected.titleKey, after.lastOutingEvent?.titleKey ?? '', 'titleKey');
        assert.equals(expected.lineKey, after.lastOutingEvent?.lineKey ?? '', 'lineKey');
        assert.equals(expected.placeKey, (after.lastOutingEvent as { placeKey?: string } | null)?.placeKey ?? '', 'placeKey');
        assert.equals(40 + expected.energyGain, after.energy, '精力加事件回復量');
        assert.equals(50 + expected.moodDelta, after.mood, '心情加事件心情量');
    }));

    suite.test('五段心情開啟：出遊仍寫入 lastOutingEvent 與精力回復，心情落在合法範圍內', () => {
        const prev = ACADEMY_MOOD_STAGES.enabled;
        ACADEMY_MOOD_STAGES.enabled = true;
        try {
            const s = fresh();
            s.energy = 40;
            s.mood = 50;
            const expected = pickAcademyOutingEvent(s.inheritSeedHex ?? `${s.clanUuid}|${s.childId}|${s.academyId}`, s.currentTurn, 0);
            const after = resolveAcademyAction(s, { actionType: 'OUTING' });
            assert.equals(expected.titleKey, after.lastOutingEvent?.titleKey ?? '', 'titleKey');
            assert.equals(expected.placeKey, (after.lastOutingEvent as { placeKey?: string } | null)?.placeKey ?? '', 'placeKey');
            assert.equals(40 + expected.energyGain, after.energy, '精力加事件回復量');
            assert.inRange(after.mood ?? -1, 0, ACADEMY_GROWTH_RULES.mood.max, '心情在上下限內');
        } finally { ACADEMY_MOOD_STAGES.enabled = prev; }
    });

    suite.test('出遊心情與精力仍受引擎上下限夾住（舊心情公式，五段旗標關）', () => withLegacyMood(() => {
        const s = fresh();
        s.energy = ACADEMY_ENERGY_MAX;
        s.mood = ACADEMY_GROWTH_RULES.mood.max;
        const after = resolveAcademyAction(s, { actionType: 'OUTING' });
        assert.equals(ACADEMY_ENERGY_MAX, after.energy, '精力不超過上限');
        assert.equals(ACADEMY_GROWTH_RULES.mood.max, after.mood, '心情不超過上限');
    }));

    suite.test('五段心情開啟：頂端與底端出遊後心情與精力仍在上下限內', () => {
        const prev = ACADEMY_MOOD_STAGES.enabled;
        ACADEMY_MOOD_STAGES.enabled = true;
        try {
            for (const mood of [0, ACADEMY_GROWTH_RULES.mood.max]) {
                const s = fresh();
                s.energy = ACADEMY_ENERGY_MAX;
                s.mood = mood;
                const after = resolveAcademyAction(s, { actionType: 'OUTING' });
                assert.equals(ACADEMY_ENERGY_MAX, after.energy, '精力不超過上限');
                assert.inRange(after.mood ?? -1, 0, ACADEMY_GROWTH_RULES.mood.max, '心情在上下限內');
            }
        } finally { ACADEMY_MOOD_STAGES.enabled = prev; }
    });

    suite.test('舊存檔缺 inheritSeedHex 仍可出遊且確定性', () => {
        const old = fresh();
        delete (old as { inheritSeedHex?: string }).inheritSeedHex;
        const copy = cloneAcademySnapshot(old);
        const a = resolveAcademyAction(old, { actionType: 'OUTING' });
        const b = resolveAcademyAction(copy, { actionType: 'OUTING' });
        assert.equals(JSON.stringify(a.lastOutingEvent), JSON.stringify(b.lastOutingEvent), '舊存檔重播一致');
        assert.isTrue(typeof a.lastOutingEvent?.titleKey === 'string' && a.lastOutingEvent.titleKey.length > 0, '有 titleKey');
    });

    suite.test('季序超出範圍的月份仍落在四季內（季節取模）', () => {
        assert.equals(outingEvents.seasons[0], outingSeasonOf(4), '第五季回到春');
        assert.equals(outingEvents.seasons[3], outingSeasonOf(-1), '負值不出錯（取模）');
    });

    return suite;
}
