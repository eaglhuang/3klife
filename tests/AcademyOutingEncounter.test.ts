/**
 * AcademyOutingEncounter.test.ts — 學府外出遇到其他武將（相遇）的純邏輯：
 * 地點白名單、候選池、機率夾限、季節與心情影響、好感增量與夾限、結緣候選旗標、確定性重播、文案 key 完整性。
 */
import { assert, TestSuite } from './TestRunner';
import encounterJson from '../assets/resources/data/academy-outing-encounter.json';
import {
    ACADEMY_OUTING_ENCOUNTER_RULES,
    encounterChancePct,
    rollAcademyOutingEncounter,
    type AcademyOutingEncounterInput,
} from '../assets/scripts/core/systems/nurture/AcademyOutingEncounter';
import { ACADEMY_OUTING_DESTINATIONS } from '../assets/scripts/core/systems/nurture/AcademyOutingMenuViewModel';
import { clampMood } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';

const ROOT = 'b'.repeat(64);
const POOL = ['zhao-yun', 'zhuge-liang', 'guan-yu'];

function input(over: Partial<AcademyOutingEncounterInput> = {}): AcademyOutingEncounterInput {
    return {
        rootKey: ROOT,
        turn: 7,
        seasonIndex: 0,
        placeId: 'market',
        mood: 50,
        currentFavor: 10,
        candidateIds: POOL,
        ...over,
    };
}

/** 在多個回合上數相遇次數（固定種子，結果可重現） */
function countEncounters(over: Partial<AcademyOutingEncounterInput>, turns: number): number {
    let n = 0;
    for (let t = 1; t <= turns; t++) {
        if (rollAcademyOutingEncounter(input({ ...over, turn: t })).encountered) n++;
    }
    return n;
}

export function createAcademyOutingEncounterSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingEncounter');

    suite.test('同存檔同回合重播結果一致（防 SL）', () => {
        const a = rollAcademyOutingEncounter(input({ turn: 11 }));
        const b = rollAcademyOutingEncounter(input({ turn: 11 }));
        assert.equals(JSON.stringify(a), JSON.stringify(b), '同輸入同結果');
    });

    suite.test('相遇武將只會從傳入的候選池抽出', () => {
        let seen = 0;
        for (let t = 1; t <= 120; t++) {
            const r = rollAcademyOutingEncounter(input({ turn: t }));
            if (r.encountered) {
                seen++;
                assert.isTrue(POOL.indexOf(r.generalId ?? '') >= 0, `武將必在候選池內（turn ${t}）`);
            }
        }
        assert.isTrue(seen > 0, '120 回合內至少相遇一次');
    });

    suite.test('候選池為空或未知地點一律不相遇', () => {
        assert.isFalse(rollAcademyOutingEncounter(input({ candidateIds: [] })).encountered, '空池不相遇');
        assert.isFalse(rollAcademyOutingEncounter(input({ placeId: 'river' })).encountered, '河畔不在相遇地點內');
        assert.isFalse(rollAcademyOutingEncounter(input({ placeId: 'no-such-place' })).encountered, '未知地點不相遇');
        assert.equals(0, countEncounters({ placeId: 'temple' }, 60), '寺廟 60 回合皆不相遇');
    });

    suite.test('未相遇時好感不變、無文案 key、無結緣旗標', () => {
        const r = rollAcademyOutingEncounter(input({ candidateIds: [], currentFavor: 42 }));
        assert.equals(0, r.favorDelta, '增量 0');
        assert.equals(42, r.newFavor, '好感不變');
        assert.isFalse(r.bondCandidate, '無結緣候選');
        assert.isTrue(r.titleKey === null && r.lineKey === null && r.generalId === null, '無文案與武將');
    });

    suite.test('好感增量落在該地點的 favorGain 範圍內，且好感夾在上下限', () => {
        const rule = ACADEMY_OUTING_ENCOUNTER_RULES.places.market;
        const max = ACADEMY_OUTING_ENCOUNTER_RULES.favor.max;
        for (let t = 1; t <= 150; t++) {
            const r = rollAcademyOutingEncounter(input({ turn: t, currentFavor: max - 1 }));
            if (!r.encountered) continue;
            assert.isTrue(r.favorDelta >= 0 && r.favorDelta <= rule.favorGain.max, `增量不超過 favorGain 上限（turn ${t}）`);
            assert.isTrue(r.newFavor <= max, '好感不超過上限');
            assert.equals(max, r.newFavor, '好感 99 夾在上限');
            assert.equals(1, r.favorDelta, '實際只增加 1');
            const mid = rollAcademyOutingEncounter(input({ turn: t, currentFavor: 10 }));
            assert.isTrue(mid.favorDelta >= rule.favorGain.min && mid.favorDelta <= rule.favorGain.max, `未夾限時增量在 favorGain 範圍（turn ${t}）`);
        }
    });

    suite.test('結緣候選旗標只在相遇且增量後好感達門檻時為真', () => {
        const at = ACADEMY_OUTING_ENCOUNTER_RULES.favor.bondCandidateAt;
        let checkedHigh = 0;
        let checkedLow = 0;
        for (let t = 1; t <= 150; t++) {
            const r = rollAcademyOutingEncounter(input({ turn: t, currentFavor: at - 1 }));
            if (!r.encountered) continue;
            assert.equals(r.newFavor >= at, r.bondCandidate, `旗標與門檻一致（turn ${t}）`);
            if (r.bondCandidate) checkedHigh++; else checkedLow++;
        }
        const high = rollAcademyOutingEncounter(input({ currentFavor: 100 }));
        if (high.encountered) assert.isTrue(high.bondCandidate, '好感已滿時相遇必為結緣候選');
        assert.isTrue(checkedHigh + checkedLow > 0, '有樣本可驗');
    });

    suite.test('心情越高相遇機率越高，季節與地點也會影響機率', () => {
        const lowMood = encounterChancePct('market', 0, 0);
        const highMood = encounterChancePct('market', 0, 100);
        assert.isTrue(highMood > lowMood, '高心情機率較高');
        assert.isTrue(encounterChancePct('market', 3, 50) < encounterChancePct('market', 0, 50), '冬季低於春季');
        assert.isTrue(encounterChancePct('market', 0, 50) > encounterChancePct('garden', 0, 50), '市場高於後園');
        assert.equals(0, encounterChancePct('river', 0, 50), '非相遇地點機率為 0');
    });

    suite.test('相遇機率夾在 minPct～maxPct 之間', () => {
        const { minPct, maxPct } = ACADEMY_OUTING_ENCOUNTER_RULES.chance;
        for (const season of [0, 1, 2, 3]) {
            for (const mood of [0, 50, 100, 999]) {
                const p = encounterChancePct('market', season, mood);
                assert.isTrue(p >= minPct && p <= maxPct, `季 ${season} 心情 ${mood} 機率 ${p} 在範圍內`);
            }
        }
    });

    suite.test('高機率與低機率的實際相遇次數有明顯差距（同回合序列）', () => {
        const high = countEncounters({ mood: 100, placeId: 'market', seasonIndex: 0 }, 300);
        const low = countEncounters({ mood: 0, placeId: 'garden', seasonIndex: 3 }, 300);
        assert.isTrue(high > low, `高機率相遇 ${high} 次應多於低機率 ${low} 次`);
    });

    suite.test('每個相遇地點至少 3 句相遇文字，且 key 都存在於數值檔', () => {
        for (const [placeId, rule] of Object.entries(ACADEMY_OUTING_ENCOUNTER_RULES.places)) {
            assert.isTrue(rule.lineKeys.length >= 3, `${placeId} 至少 3 句`);
            assert.isTrue(rule.titleKey.indexOf('ui.academy.encounter.') === 0, `${placeId} 標題 key 命名`);
        }
        assert.equals(4, Object.keys(ACADEMY_OUTING_ENCOUNTER_RULES.places).length, '四個相遇地點');
    });

    suite.test('相遇時文案 key 屬於該地點，且季序超出範圍仍取模', () => {
        for (let t = 1; t <= 200; t++) {
            const r = rollAcademyOutingEncounter(input({ turn: t, placeId: 'teahouse', seasonIndex: 9 }));
            if (!r.encountered) continue;
            assert.isTrue(ACADEMY_OUTING_ENCOUNTER_RULES.places.teahouse.lineKeys.indexOf(r.lineKey ?? '') >= 0, '句子屬於茶館');
            assert.equals(ACADEMY_OUTING_ENCOUNTER_RULES.places.teahouse.titleKey, r.titleKey, '標題屬於茶館');
            return;
        }
        assert.isTrue(false, '200 回合內應有相遇樣本');
    });

    suite.test('JSON 數值檔內每個機率與好感範圍合理', () => {
        const chance = encounterJson.chance;
        assert.isTrue(chance.minPct >= 0 && chance.maxPct <= 100 && chance.minPct <= chance.maxPct, '機率上下限合理');
        assert.isTrue(encounterJson.favor.min <= encounterJson.favor.bondCandidateAt && encounterJson.favor.bondCandidateAt <= encounterJson.favor.max, '結緣門檻在好感範圍內');
        for (const rule of Object.values(encounterJson.places)) {
            assert.isTrue(rule.favorGain.min >= 0 && rule.favorGain.min <= rule.favorGain.max, '地點好感增量範圍合理');
        }
    });

    suite.test('M2：favorDelta 等於實際增加的好感（夾限後），好感已滿時為 0', () => {
        const max = ACADEMY_OUTING_ENCOUNTER_RULES.favor.max;
        let seen = 0;
        for (const cur of [max - 2, max]) {
            for (let t = 1; t <= 150; t++) {
                const r = rollAcademyOutingEncounter(input({ turn: t, currentFavor: cur }));
                if (!r.encountered) continue;
                seen++;
                assert.equals(r.newFavor - cur, r.favorDelta, `增量＝實際增加（好感 ${cur}、turn ${t}）`);
            }
        }
        assert.isTrue(seen > 0, '有樣本可驗');
    });

    suite.test('M2：心情為 NaN／未給時視為預設心情，不會每次都相遇', () => {
        const base = encounterChancePct('market', 0, clampMood(undefined));
        assert.equals(base, encounterChancePct('market', 0, Number.NaN), 'NaN 退回預設心情');
        assert.equals(base, encounterChancePct('market', 0, undefined as unknown as number), 'undefined 退回預設心情');
        assert.isTrue(Number.isFinite(rollAcademyOutingEncounter(input({ mood: Number.NaN })).chancePct), '機率為有限數');
        const n = countEncounters({ mood: Number.NaN }, 200);
        assert.isTrue(n > 0 && n < 200, `NaN 心情 200 回合相遇 ${n} 次，應有相遇也有沒遇到`);
    });

    suite.test('M2：外出選單四個去處（含「與教官同行」的庭園）都對得到相遇設定', () => {
        for (const d of ACADEMY_OUTING_DESTINATIONS) {
            assert.isTrue(encounterChancePct(d.id, 0, 50) > 0, `${d.id} 對得到相遇地點`);
            assert.equals(encounterChancePct(d.placeKey.split('.').pop() as string, 0, 50), encounterChancePct(d.id, 0, 50), `${d.id} 與其地點 key 機率一致`);
        }
        assert.isTrue(countEncounters({ placeId: 'tutor' }, 200) > 0, '庭園（tutor）會相遇');
        const garden = rollAcademyOutingEncounter(input({ placeId: 'tutor', turn: 3 }));
        const gardenDirect = rollAcademyOutingEncounter(input({ placeId: 'garden', turn: 3 }));
        assert.equals(JSON.stringify(garden), JSON.stringify(gardenDirect), 'tutor 與 garden 結果相同');
    });

    suite.test('M2：候選池順序不同（Set／Object.keys 順序變動）仍抽到同一位', () => {
        const forward = ['a-1', 'b-2', 'c-3', 'd-4', 'e-5'];
        const reversed = [...forward].reverse();
        let seen = 0;
        for (let t = 1; t <= 120; t++) {
            const x = rollAcademyOutingEncounter(input({ turn: t, candidateIds: forward }));
            const y = rollAcademyOutingEncounter(input({ turn: t, candidateIds: reversed }));
            assert.equals(JSON.stringify(x), JSON.stringify(y), `池順序不影響結果（turn ${t}）`);
            if (x.encountered) seen++;
        }
        assert.isTrue(seen > 0, '有樣本可驗');
    });

    return suite;
}
