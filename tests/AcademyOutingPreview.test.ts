/**
 * AcademyOutingPreview.test.ts — 外出前四去處預覽（純模型）：
 * 效果範圍取本季事件、相遇機率沿用相遇規則、上次去過標記、不改快照、缺鍵清單。
 */
import { assert, TestSuite } from './TestRunner';
import outingEvents from '../assets/resources/data/academy-outing-events.json';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import {
    buildAcademyOutingPreview,
    missingOutingPreviewKeys,
    ACADEMY_OUTING_PREVIEW_TEXT_KEYS,
} from '../assets/scripts/core/systems/nurture/AcademyOutingPreview';
import { encounterChancePct } from '../assets/scripts/core/systems/nurture/AcademyOutingEncounter';
import { seasonIndexOf } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const PLACES = ['market', 'teahouse', 'hill', 'garden'];

function fresh(turn: number): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
    s.currentTurn = turn;
    return s;
}

/** 回傳屬於某季序的第一個回合 */
function turnOfSeason(idx: number): number {
    for (let t = 1; t <= 400; t++) {
        if (seasonIndexOf(t) === idx) return t;
    }
    throw new Error(`找不到季序 ${idx} 的回合`);
}

export function createAcademyOutingPreviewSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingPreview (外出前四去處預覽)');

    suite.test('預覽固定列出四個去處，順序為市場、茶館、山丘、庭園，名稱鍵用既有 ui.academy.outing.place.*', () => {
        const m = buildAcademyOutingPreview(fresh(1));
        assert.equals(PLACES.join(','), m.places.map((p) => p.placeId).join(','), '去處順序');
        for (const p of m.places) {
            assert.equals(`ui.academy.outing.place.${p.placeId}`, p.nameKey, `${p.placeId} 名稱鍵`);
        }
    });

    suite.test('心情與體力範圍等於本季該去處事件的最小／最大值（與事件表獨立重算一致）', () => {
        for (let idx = 0; idx < outingEvents.seasons.length; idx++) {
            const season = outingEvents.seasons[idx];
            const m = buildAcademyOutingPreview(fresh(turnOfSeason(idx)));
            assert.equals(season, m.season, `季 ${idx} 季名`);
            for (const p of m.places) {
                const evs = outingEvents.outingEvents.filter((e) => e.season === season && e.placeKey === `ui.academy.outing.place.${p.placeId}`);
                assert.isTrue(evs.length > 0, `${season} 的 ${p.placeId} 有事件`);
                assert.equals(false, p.fromAllSeasons, `${season} ${p.placeId} 不需退回全季`);
                assert.equals(evs.length, p.eventCount, `${season} ${p.placeId} 事件數`);
                assert.equals(Math.min(...evs.map((e) => e.moodDelta)), p.moodRange.min, `${season} ${p.placeId} 心情下限`);
                assert.equals(Math.max(...evs.map((e) => e.moodDelta)), p.moodRange.max, `${season} ${p.placeId} 心情上限`);
                assert.equals(Math.min(...evs.map((e) => e.energyGain.min)), p.energyRange.min, `${season} ${p.placeId} 體力下限`);
                assert.equals(Math.max(...evs.map((e) => e.energyGain.max)), p.energyRange.max, `${season} ${p.placeId} 體力上限`);
            }
        }
    });

    suite.test('沒有相遇候選時，每個去處相遇機率為 0 且候選名單為空', () => {
        const s = fresh(turnOfSeason(1));
        s.outingEncounterCandidates = [];
        const m = buildAcademyOutingPreview(s);
        for (const p of m.places) {
            assert.equals(0, p.encounterPct, `${p.placeId} 無候選機率為 0`);
            assert.equals(0, p.encounterCandidateIds.length, `${p.placeId} 無候選名單`);
        }
        const undef = buildAcademyOutingPreview({ ...s, outingEncounterCandidates: undefined });
        assert.equals(0, undef.places[0].encounterPct, '欄位缺值同樣為 0');
    });

    suite.test('有相遇候選時，機率與相遇規則 encounterChancePct 一致（心情沿用快照）', () => {
        const s = fresh(turnOfSeason(2));
        s.mood = 70;
        s.outingEncounterCandidates = ['g-b', 'g-a'];
        const m = buildAcademyOutingPreview(s);
        for (const p of m.places) {
            assert.equals(encounterChancePct(p.placeId, 2, 70), p.encounterPct, `${p.placeId} 機率一致`);
            assert.isTrue(p.encounterPct > 0, `${p.placeId} 機率大於 0`);
        }
    });

    suite.test('候選名單去重並排序，且不改動傳入的快照', () => {
        const s = fresh(turnOfSeason(0));
        s.outingEncounterCandidates = ['g-c', 'g-a', 'g-c', 'g-b'];
        const before = JSON.stringify(s);
        const m = buildAcademyOutingPreview(s);
        assert.equals('g-a,g-b,g-c', m.places[0].encounterCandidateIds.join(','), '去重排序');
        assert.equals(before, JSON.stringify(s), '快照未被改動');
        assert.equals(JSON.stringify(m), JSON.stringify(buildAcademyOutingPreview(s)), '同快照重算結果一致');
    });

    suite.test('上次去過：lastOutingEvent 的去處只標記該去處，其他去處不標記', () => {
        const s = fresh(turnOfSeason(1));
        s.lastOutingEvent = { turn: 3, titleKey: 't', lineKey: 'l', placeKey: 'ui.academy.outing.place.hill' };
        const m = buildAcademyOutingPreview(s);
        assert.equals('hill', m.lastVisitedPlaceId ?? '', '上次去過山丘');
        assert.equals('hill', m.places.filter((p) => p.visitedLast).map((p) => p.placeId).join(','), '只有山丘被標記');
    });

    suite.test('上次去過庭園（舊寫法 tutor）與無紀錄：舊寫法對到庭園，無紀錄則都不標記', () => {
        const s = fresh(turnOfSeason(1));
        s.lastOutingEvent = { turn: 3, titleKey: 't', lineKey: 'l', placeKey: 'tutor' };
        const m = buildAcademyOutingPreview(s);
        assert.equals('garden', m.lastVisitedPlaceId ?? '', 'tutor 對到庭園');
        const none = buildAcademyOutingPreview(fresh(1));
        assert.isTrue(none.lastVisitedPlaceId === null, '無紀錄為 null');
        assert.equals(0, none.places.filter((p) => p.visitedLast).length, '無紀錄不標記');
    });

    suite.test('上次去過舊河畔（river→山丘）或舊寺廟（temple→庭園）：依別名標記到四去處之一', () => {
        const expected: Record<string, string> = {
            'ui.academy.outing.place.river': 'hill',
            'ui.academy.outing.place.temple': 'garden',
        };
        for (const placeKey of Object.keys(expected)) {
            const s = fresh(turnOfSeason(1));
            s.lastOutingEvent = { turn: 3, titleKey: 't', lineKey: 'l', placeKey };
            const m = buildAcademyOutingPreview(s);
            assert.equals(expected[placeKey], m.lastVisitedPlaceId ?? '', `${placeKey} 別名對到四去處之一`);
            assert.equals(expected[placeKey], m.places.filter((p) => p.visitedLast).map((p) => p.placeId).join(','), `${placeKey} 只標記對映後的去處`);
        }
    });

    suite.test('四季各季的預覽去處名與事件數都對上四去處，不出現河畔或寺廟的鍵', () => {
        for (let idx = 0; idx < 4; idx++) {
            const m = buildAcademyOutingPreview(fresh(turnOfSeason(idx)));
            assert.equals(PLACES.join(','), m.places.map((p) => p.placeId).join(','), `第 ${idx} 季列出四去處`);
            assert.equals(PLACES.map((id) => `ui.academy.outing.place.${id}`).join(','), m.places.map((p) => p.nameKey).join(','), `第 ${idx} 季去處名鍵`);
            for (const p of m.places) {
                assert.isTrue(p.eventCount > 0, `第 ${idx} 季 ${p.placeId} 有事件可算範圍`);
                assert.isFalse(p.nameKey.indexOf('river') >= 0 || p.nameKey.indexOf('temple') >= 0, `第 ${idx} 季 ${p.placeId} 不含河畔／寺廟`);
            }
        }
    });

    suite.test('缺鍵清單：空字典列出全部需要的鍵；完整字典回傳空陣列', () => {
        const all = missingOutingPreviewKeys({});
        assert.equals(4 + ACADEMY_OUTING_PREVIEW_TEXT_KEYS.length, all.length, '空字典缺全部鍵');
        const full: Record<string, string> = {};
        for (const k of all) full[k] = 'x';
        assert.equals(0, missingOutingPreviewKeys(full).length, '補齊後無缺鍵');
    });

    suite.test('去處名鍵在現行 zh-TW 語系檔都存在，只缺預覽文字鍵', () => {
        const dict = zhTW as Record<string, string>;
        const missing = missingOutingPreviewKeys(dict);
        for (const id of PLACES) {
            assert.isFalse(missing.indexOf(`ui.academy.outing.place.${id}`) >= 0, `${id} 去處名已存在`);
        }
        for (const k of ACADEMY_OUTING_PREVIEW_TEXT_KEYS) {
            assert.isTrue(missing.indexOf(k) >= 0 || typeof dict[k] === 'string', `${k} 狀態可判定`);
        }
    });

    return suite;
}
