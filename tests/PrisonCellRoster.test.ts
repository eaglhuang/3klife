/**
 * PrisonCellRoster.test.ts — 監獄列表與探望（純邏輯）
 *
 * 鎖住：被關季數（不為負、缺值為 null）、列表保持關押順序、產出數值與勢力帶入、
 * 探望台詞決定性、空監獄不報錯、選不存在的人會被拒絕、分頁、大廳入口顯示條件、畫面對照表。
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildPrisonCellRows,
    factionLabelOf,
    pickVisitLine,
    PRISON_TEXT,
    PRISON_VISIT_LINES,
    seasonsHeldOf,
} from '../assets/scripts/core/systems/PrisonCell';
import type { PrisonEntry } from '../assets/scripts/core/systems/PrisonerOfWar';
import type { PrisonEntryWithOptionalFields } from '../assets/scripts/core/systems/PrisonCell';
import { PRISON_PAGE_SIZE, PrisonCellController } from '../assets/scripts/ui/core/PrisonCellController';
import { createPrisonState } from '../assets/scripts/core/systems/PrisonerOfWar';

function entry(uid: string, name: string, season: number): PrisonEntry {
    return { targetUid: uid, targetName: name, imprisonedSeason: season, yieldPerSeason: { intel: 3, resource: 40 } };
}

function sessionWith(entries: PrisonEntryWithOptionalFields[], now: number) {
    const prison = createPrisonState();
    prison.prisoners = entries as PrisonEntry[];
    return { prison, gameTime: { totalSeasonsElapsed: now } };
}

export function createPrisonCellRosterSuite(): TestSuite {
    const suite = new TestSuite('PrisonCellRoster (監獄列表與探望)');

    suite.test('被關季數：現在減入獄季，不為負；缺值回 null', () => {
        assert.equals(5, seasonsHeldOf(10, 15));
        assert.equals(0, seasonsHeldOf(15, 15));
        assert.equals(0, seasonsHeldOf(20, 15));
        assert.equals(null, seasonsHeldOf(Number.NaN, 15));
        assert.equals(null, seasonsHeldOf(undefined as unknown as number, 15));
    });

    suite.test('列表保持關押順序，帶入季數與每季產出', () => {
        const rows = buildPrisonCellRows([entry('A', '甲', 2), entry('B', '乙', 7)], 9);
        assert.equals('A', rows[0].targetUid);
        assert.equals('乙', rows[1].targetName);
        assert.equals(7, rows[0].seasonsHeld);
        assert.equals(2, rows[1].seasonsHeld);
        assert.equals(3, rows[0].intelPerSeason);
        assert.equals(40, rows[0].resourcePerSeason);
    });

    suite.test('被關季數以 capturedSeason 為準；舊存檔缺它時退而讀 imprisonedSeason，兩者都缺為「不詳」', () => {
        const captured = { ...entry('C', '丙', 1), capturedSeason: 4 };
        const oldSave = { ...entry('D', '丁', 3), capturedSeason: undefined };
        const noInfo = { ...entry('E', '戊', 0), imprisonedSeason: undefined as unknown as number };
        const rows = buildPrisonCellRows([captured, oldSave, noInfo], 9);
        assert.equals(5, rows[0].seasonsHeld);
        assert.equals(6, rows[1].seasonsHeld);
        assert.equals(null, rows[2].seasonsHeld);
    });

    suite.test('舊存檔沒有 capturedSeason／factionId 時不壞：列表與畫面都照常顯示', () => {
        const legacy = [entry('L', '舊', 2)];
        const rows = buildPrisonCellRows(legacy, 5);
        assert.equals(3, rows[0].seasonsHeld);
        assert.equals(null, rows[0].factionLabel);
        const c = new PrisonCellController({ session: sessionWith(legacy, 5) });
        assert.equals('被關：3 季', c.getView().texts.prisonRowHeld0);
        assert.equals('勢力：不詳', c.getView().texts.prisonRowFaction0);
    });

    suite.test('不詳字串走 translate 查譯文；查無時退回 zh-TW 基底', () => {
        const translated = new PrisonCellController({
            translate: (key) => (key === 'prison.unknown' ? 'Unknown' : undefined),
            session: sessionWith([entry('A', '甲', 1)], 4),
        });
        assert.equals('被關：3 季', translated.getView().texts.prisonRowHeld0);
        assert.equals('勢力：Unknown', translated.getView().texts.prisonRowFaction0);
        const fallback = new PrisonCellController({ translate: () => undefined, session: sessionWith([entry('A', '甲', 1)], 4) });
        assert.equals('勢力：不詳', fallback.getView().texts.prisonRowFaction0);
    });

    suite.test('勢力：魏蜀吳對應中文，缺值或未知代號回 null（畫面顯示不詳）', () => {
        assert.equals('魏', factionLabelOf('wei'));
        assert.equals('蜀', factionLabelOf('shu'));
        assert.equals('吳', factionLabelOf('wu'));
        assert.equals(null, factionLabelOf(undefined));
        assert.equals(null, factionLabelOf('xx-unknown'));
        const rows = buildPrisonCellRows([{ ...entry('E', '戊', 1), factionId: 'wu' }, entry('F', '己', 1)], 2);
        assert.equals('吳', rows[0].factionLabel);
        assert.equals(null, rows[1].factionLabel);
    });

    suite.test('探望台詞：同一人同一季決定性，且一定來自台詞表；台詞不含悲慘字眼', () => {
        const a = pickVisitLine('E_LvBu_01', 12);
        assert.equals(a, pickVisitLine('E_LvBu_01', 12));
        assert.isTrue(PRISON_VISIT_LINES.includes(a));
        assert.isTrue(PRISON_VISIT_LINES.includes(pickVisitLine('X', 1)));
        for (const line of PRISON_VISIT_LINES) {
            assert.isFalse(line.includes('死'));
            assert.isFalse(line.includes('血'));
        }
    });

    suite.test('空監獄：列表為空、探望回 null、選人失敗、入口隱藏', () => {
        const c = new PrisonCellController({ session: sessionWith([], 4) });
        assert.lengthEquals(0, c.rows());
        assert.equals(null, c.selectedUid);
        assert.equals(null, c.visit());
        assert.isFalse(c.select('nobody'));
        assert.isFalse(c.entryView().visible);
        assert.equals(true, c.getView().actives.prisonEmptyHint);
        assert.equals(PRISON_TEXT.empty, c.getView().texts.prisonEmptyHint);
    });

    suite.test('控制器：預設選第一位，選定後探望有台詞並寫入通知', () => {
        const c = new PrisonCellController({ session: sessionWith([entry('A', '甲', 1), entry('B', '乙', 2)], 5) });
        assert.equals('A', c.selectedUid);
        assert.isTrue(c.select('B'));
        assert.equals('B', c.selectedUid);
        const line = c.visit();
        assert.isTrue(line !== null && PRISON_VISIT_LINES.includes(line));
        assert.isTrue(c.getView().texts.prisonNotice.startsWith('乙：'));
    });

    suite.test('列上的探望：選中該人並回傳台詞；不存在的人回 null', () => {
        const c = new PrisonCellController({ session: sessionWith([entry('A', '甲', 1), entry('B', '乙', 2)], 5) });
        assert.isTrue(c.visitRow('B') !== null);
        assert.equals('B', c.selectedUid);
        assert.equals(null, c.visitRow('ghost'));
    });

    suite.test('分頁：超過一頁時可換頁，邊界停住', () => {
        const many = Array.from({ length: PRISON_PAGE_SIZE + 2 }, (_, i) => entry(`P${i}`, `囚${i}`, 1));
        const c = new PrisonCellController({ session: sessionWith(many, 3) });
        assert.equals(2, c.pageCount());
        assert.lengthEquals(PRISON_PAGE_SIZE, c.pageRows());
        c.turnPage(1);
        assert.lengthEquals(2, c.pageRows());
        c.turnPage(1);
        assert.equals(1, c.page);
        assert.isFalse(c.getView().enabled.btnPrisonNext);
        assert.isTrue(c.getView().enabled.btnPrisonPrev);
    });

    suite.test('入口：有俘虜才顯示並標人數', () => {
        const c = new PrisonCellController({ session: sessionWith([entry('A', '甲', 1), entry('B', '乙', 1)], 3) });
        assert.isTrue(c.entryView().visible);
        assert.equals('監獄（2）', c.entryView().label);
    });

    suite.test('畫面對照表：每列只在有人時顯示；缺值顯示不詳', () => {
        const c = new PrisonCellController({ session: sessionWith([{ ...entry('A', '甲', 1), factionId: 'shu' }, { ...entry('B', '乙', 1), imprisonedSeason: undefined as unknown as number }], 4) });
        const view = c.getView();
        assert.equals(true, view.actives.prisonRow0);
        assert.equals(true, view.actives.prisonRow1);
        assert.equals(false, view.actives.prisonRow2);
        assert.equals('甲', view.texts.prisonRowName0);
        assert.equals('被關：3 季', view.texts.prisonRowHeld0);
        assert.equals('勢力：蜀', view.texts.prisonRowFaction0);
        assert.equals('被關：不詳', view.texts.prisonRowHeld1);
        assert.equals('勢力：不詳', view.texts.prisonRowFaction1);
        assert.equals(true, view.enabled.btnPrisonVisit0);
        assert.equals(false, view.enabled.btnPrisonVisit2);
    });

    return suite;
}
