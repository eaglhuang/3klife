/**
 * AcademyOutingPlaces.test.ts — 學府外出四個去處（市場／茶館／山丘／庭園）的單一對照：
 * 選單、出遊事件挑選、相遇判定讀同一組地點鍵；舊寫法（去處 id tutor、完整 placeKey）相容；河畔、寺廟對映到山丘、庭園，事件與相遇只產生四種地點。
 */
import { assert, TestSuite } from './TestRunner';
import outingEvents from '../assets/resources/data/academy-outing-events.json';
import {
    ACADEMY_OUTING_PLACE_IDS,
    ACADEMY_OUTING_DESTINATION_PLACE,
    canonicalOutingPlaceId,
    isOutingPlaceKey,
    outingPlaceKeyOf,
} from '../assets/scripts/core/systems/nurture/AcademyOutingPlaces';
import {
    ACADEMY_OUTING_DESTINATIONS,
    buildAcademyOutingMenuViewModel,
    isTutorBondUnlocked,
    outingEventPlaceKeys,
} from '../assets/scripts/core/systems/nurture/AcademyOutingMenuViewModel';
import { pickAcademyOutingEvent } from '../assets/scripts/core/systems/nurture/AcademyOutingEventPick';
import {
    ACADEMY_OUTING_ENCOUNTER_RULES,
    encounterChancePct,
    rollAcademyOutingEncounter,
} from '../assets/scripts/core/systems/nurture/AcademyOutingEncounter';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = 'b'.repeat(64);

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
}

export function createAcademyOutingPlacesSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingPlaces (外出四去處單一對照)');

    suite.test('四個地點 id 固定為市場、茶館、山丘、庭園，且各自對到完整 placeKey', () => {
        assert.equals(4, ACADEMY_OUTING_PLACE_IDS.length, '四個去處');
        assert.equals('market,teahouse,hill,garden', ACADEMY_OUTING_PLACE_IDS.join(','), '地點 id 順序');
        assert.equals('ui.academy.outing.place.garden', outingPlaceKeyOf('garden'), '庭園 placeKey');
        for (const id of ACADEMY_OUTING_PLACE_IDS) {
            assert.equals(id, canonicalOutingPlaceId(outingPlaceKeyOf(id)), `${id} 完整 key 對回自己`);
            assert.equals(id, canonicalOutingPlaceId(id), `${id} 地點 id 對回自己`);
        }
    });

    suite.test('選單去處 id tutor（與教官同行）對應庭園；舊寫法也對得到庭園', () => {
        assert.equals('garden', ACADEMY_OUTING_DESTINATION_PLACE.tutor, '去處表 tutor → garden');
        assert.equals('garden', canonicalOutingPlaceId('tutor'), '去處 id tutor');
        assert.equals('garden', canonicalOutingPlaceId('ui.academy.outing.place.tutor'), '舊存檔完整 key tutor');
        assert.equals('market', canonicalOutingPlaceId('ui.academy.outing.place.market'), '市場完整 key');
    });

    suite.test('舊寫法河畔（river）對到山丘、寺廟（temple）對到庭園：舊存檔與舊事件 key 讀得到', () => {
        assert.equals('hill', canonicalOutingPlaceId('ui.academy.outing.place.river'), '舊完整 key 河畔 → 山丘');
        assert.equals('hill', canonicalOutingPlaceId('river'), '河畔地點 id → 山丘');
        assert.equals('garden', canonicalOutingPlaceId('ui.academy.outing.place.temple'), '舊完整 key 寺廟 → 庭園');
        assert.equals('garden', canonicalOutingPlaceId('temple'), '寺廟地點 id → 庭園');
        assert.isTrue(isOutingPlaceKey('ui.academy.outing.place.river'), '舊河畔 key 仍視為外出去處');
        assert.isTrue(isOutingPlaceKey('ui.academy.outing.place.temple'), '舊寺廟 key 仍視為外出去處');
    });

    suite.test('不認得的地點（未知、空值）對不到，不屬於外出去處', () => {
        assert.isTrue(canonicalOutingPlaceId('no-such-place') === null, '未知地點');
        assert.isTrue(canonicalOutingPlaceId('') === null, '空字串');
        assert.isTrue(canonicalOutingPlaceId(null) === null, 'null');
        assert.isTrue(canonicalOutingPlaceId(undefined) === null, 'undefined');
        assert.isFalse(isOutingPlaceKey('ui.academy.outing.place.unknown'), 'isOutingPlaceKey 未知為假');
    });

    suite.test('出遊事件資料層的 placeKey 只有四個去處的完整 key（河畔、寺廟已對映，不再寫在資料裡）', () => {
        const allowed = ACADEMY_OUTING_PLACE_IDS.map((id) => outingPlaceKeyOf(id));
        for (const e of outingEvents.outingEvents) {
            assert.isTrue(allowed.indexOf(e.placeKey) >= 0, `${e.id} placeKey=${e.placeKey} 必須是四去處之一`);
        }
    });

    suite.test('選單四個去處的 placeKey 都屬於四個地點，且與去處表一致', () => {
        assert.equals(4, ACADEMY_OUTING_DESTINATIONS.length, '選單四個去處');
        for (const d of ACADEMY_OUTING_DESTINATIONS) {
            assert.isTrue(isOutingPlaceKey(d.placeKey), `${d.id} placeKey 屬於四個去處`);
            assert.equals(ACADEMY_OUTING_DESTINATION_PLACE[d.id], canonicalOutingPlaceId(d.placeKey), `${d.id} 與去處表一致`);
        }
    });

    suite.test('出遊事件池抽出的 placeKey 只有四個去處的完整 key', () => {
        const allowedKeys: string[] = ACADEMY_OUTING_PLACE_IDS.map((id) => outingPlaceKeyOf(id));
        for (let idx = 0; idx < 8; idx++) {
            for (let turn = 1; turn <= 60; turn++) {
                const pick = pickAcademyOutingEvent(ROOT, turn, idx);
                assert.isTrue(allowedKeys.indexOf(pick.placeKey) >= 0, `季序 ${idx} 回合 ${turn} 抽到 ${pick.placeKey}`);
            }
        }
    });

    suite.test('每一季的事件池都涵蓋四個去處（四季皆可在四處出遊）', () => {
        const seasons: string[] = outingEvents.seasons;
        for (let idx = 0; idx < seasons.length; idx++) {
            const covered = new Set<string>();
            for (let turn = 1; turn <= 400; turn++) {
                covered.add(pickAcademyOutingEvent(ROOT, turn, idx).placeKey);
            }
            for (const id of ACADEMY_OUTING_PLACE_IDS) {
                assert.isTrue(covered.has(outingPlaceKeyOf(id)), `${seasons[idx]} 抽得到 ${id}`);
            }
        }
    });

    suite.test('事件池的地點與選單、相遇讀同一組：事件地點 id 都是相遇規則有的地點', () => {
        for (const id of ACADEMY_OUTING_PLACE_IDS) {
            assert.isTrue(Object.prototype.hasOwnProperty.call(ACADEMY_OUTING_ENCOUNTER_RULES.places, id), `相遇規則有 ${id}`);
            assert.isTrue(encounterChancePct(id, 0, 50) > 0, `${id} 相遇機率 > 0`);
        }
        assert.equals(4, Object.keys(ACADEMY_OUTING_ENCOUNTER_RULES.places).length, '相遇規則只有四個地點');
        for (let turn = 1; turn <= 40; turn++) {
            const pick = pickAcademyOutingEvent(ROOT, turn, turn % 4);
            const placeId = canonicalOutingPlaceId(pick.placeKey);
            assert.isTrue(placeId !== null, `回合 ${turn} 事件地點可對照`);
            const r = rollAcademyOutingEncounter({
                rootKey: ROOT, turn, seasonIndex: turn % 4, placeId: pick.placeKey.slice(pick.placeKey.lastIndexOf('.') + 1),
                mood: 80, currentFavor: 0, candidateIds: ['general-a', 'general-b'],
            });
            assert.isTrue(r.chancePct > 0, `回合 ${turn} 相遇機率由四處之一決定`);
        }
    });

    suite.test('選單的 outingPlaceKeys 只列四個去處', () => {
        const keys = outingEventPlaceKeys().slice().sort();
        const expected = ACADEMY_OUTING_PLACE_IDS.map((id) => outingPlaceKeyOf(id)).sort();
        assert.equals(expected.join(','), keys.join(','), '四個去處的 placeKey');
    });

    suite.test('同存檔同回合重播，事件與相遇結果一致（不因過濾改變確定性）', () => {
        const a = pickAcademyOutingEvent(ROOT, 17, 2);
        const b = pickAcademyOutingEvent(ROOT, 17, 2);
        assert.equals(JSON.stringify(a), JSON.stringify(b), '同種子同回合同事件');
        const s = fresh();
        s.currentTurn = 1;
        const vm1 = buildAcademyOutingMenuViewModel(s, { tutorBondUnlocked: true });
        const vm2 = buildAcademyOutingMenuViewModel(s, { tutorBondUnlocked: true });
        assert.equals(JSON.stringify(vm1), JSON.stringify(vm2), '選單資料重算一致');
    });

    suite.test('選單與相遇對「與教官同行」一致：tutor 機率等於 garden', () => {
        const tutor = ACADEMY_OUTING_DESTINATIONS.find((d) => d.id === 'tutor');
        assert.isTrue(tutor !== undefined, '有與教官同行');
        assert.equals(encounterChancePct('garden', 2, 60), encounterChancePct('tutor', 2, 60), 'tutor 與 garden 機率一致');
        assert.equals(canonicalOutingPlaceId(tutor!.placeKey), 'garden', '與教官同行 placeKey 對到庭園');
    });

    suite.test('每個去處的事件都有非空的標題與句子 key（畫面可顯示）', () => {
        for (const e of outingEvents.outingEvents) {
            if (!isOutingPlaceKey(e.placeKey)) continue;
            assert.isTrue(e.titleKey.length > 0 && e.lineKey.length > 0, `${e.id} 有標題與句子 key`);
        }
    });

    suite.test('庭園開放：任一教官羈絆達門檻即開；未達且未到保底回合則關', () => {
        const s = fresh();
        s.currentTurn = 1;
        const rules = { bondThreshold: 60, fallbackFromTurn: 13 };
        assert.isTrue(!isTutorBondUnlocked(s, [], rules), '無羈絆資料、未到保底回合 → 關');
        assert.isTrue(!isTutorBondUnlocked(s, [59, 30], rules), '全部低於門檻 → 關');
        assert.isTrue(isTutorBondUnlocked(s, [30, 60], rules), '任一教官達門檻 → 開');
        assert.isTrue(isTutorBondUnlocked(s, [60.5], rules), '超過門檻 → 開');
        assert.isTrue(!isTutorBondUnlocked(s, [Number.NaN], rules), 'NaN 不算達標');
    });

    suite.test('庭園保底：第 13 回合起開放，第 12 回合仍關（羈絆接線前）', () => {
        const s = fresh();
        s.currentTurn = 12;
        assert.isTrue(!isTutorBondUnlocked(s), '第 12 回合 → 關');
        s.currentTurn = 13;
        assert.isTrue(isTutorBondUnlocked(s), '第 13 回合 → 開');
        const m = buildAcademyOutingMenuViewModel(s, { tutorBondUnlocked: isTutorBondUnlocked(s) });
        const garden = m.destinations.find((d) => d.id === 'tutor');
        assert.isTrue(garden !== undefined && garden.enabled, '選單庭園可去');
    });

    suite.test('預設門檻取自 academy-outing-events.json 的 tutorGarden', () => {
        const cfg = (outingEvents as unknown as { tutorGarden: { bondThreshold: number; fallbackFromTurn: number } }).tutorGarden;
        assert.equals(60, cfg.bondThreshold, '羈絆門檻');
        assert.equals(13, cfg.fallbackFromTurn, '保底回合');
    });

    return suite;
}
