/**
 * AcademyPortraitGap1226.test.ts — 學府直屏分鏡缺口：陪練大頭排法、本次預覽、課名帶與 Lv、結算細條、事件選項效果與實際結算一致。
 */
import { assert, TestSuite } from './TestRunner';
import { academyMobileScreen, academyMobileToastTopRatio, coursePreview, lessonPlaque, type MobileArt } from '../assets/scripts/ui/coreux/AcademyMobileLayout';
import { academySessionPageView, type AcademySessionExtra, type AcademySessionInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academyEventPageViewOf, schoolOptionEffect, type AcademyEventPageSnapshot } from '../assets/scripts/ui/core/AcademyEventPageModel';
import { academyEventPageLayout } from '../assets/scripts/ui/coreux/AcademyEventPageLayout';
import { ACADEMY_SCHOOL_EVENTS } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { settleSchoolEvent } from '../assets/scripts/core/systems/nurture/AcademySchoolEventEngine';
import type { AcademyMobileData, AcademyStatKey } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const ART: MobileArt = { sceneOf: (s) => [s], courseIconOf: (s) => [s], studentHeroOf: (id) => [`hero/${id}`], studentShadowOf: () => 'shadow', studentHeadOf: () => [] };
const NO_I18N = () => undefined;
const ZERO = { left: 0, right: 0, top: 0, bottom: 0 };

const MOBILE: AcademyMobileData = {
    studentId: 'da-qiao', studentName: '大喬', turnNo: 8, turnsLeft: 28, energy: 80, energyMax: 100, knowledge: 284, statCap: 500, facilityLevel: 3,
    stats: STATS.map((stat) => ({ stat, name: stat, value: 80, grade: 'D' })),
    courses: STATS.map((stat) => ({ stat, name: '武力', gain: 18, failPct: 0, bonusPct: 30, burst: false, mentors: [{ id: 'm0', name: '甲', bonusPct: 30, burst: false }] })),
    mentors: Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, name: `甲${i}`, bond: i === 0 ? 100 : 20, specialty: 'str' as const, burst: i === 0, stat: 'str' as const })),
};

function screenOf(patch: Partial<AcademySessionExtra> = {}, extraOpts: { settleFrom?: AcademyMobileData['stats']; settleBonus?: number } = {}, mobile = MOBILE) {
    const ex: AcademySessionExtra = {
        energyLine: '', hintLine: '', notice: '', guide: '', panel: null, shop: null, shopEntry: { label: '商店', enabled: true, visible: true }, mobile,
        courses: STATS.map((stat) => ({ action: `course:${stat}`, label: stat, detail: '', sub: '', rainbow: false, selected: stat === 'str', enabled: true, stat })),
        ...patch,
    };
    const input: AcademySessionInput = { seasonNo: 1, currentWeek: 1, mentorName: null, dialogue: '', canTrain: true, canRest: true, extra: ex };
    return academyMobileScreen(390, 844, academySessionPageView(input, NO_I18N), ex, mobile, ZERO, { art: ART, lookup: NO_I18N, menuOpen: false, hidePanel: false, ...extraOpts });
}

const texts = (items: UxItem[]): string[] => items.flatMap((i) => (i.k === 'text' ? [i.text] : []));

export function createAcademyPortraitGap1226Suite(): TestSuite {
    const suite = new TestSuite('AcademyPortraitGap1226 (學府直屏分鏡缺口)');

    suite.test('課名帶寫 Lv 與場地；五顆訓練鈕都標 Lv', () => {
        const all = texts(screenOf().items);
        assert.isTrue(all.includes('武力 Lv3'));
        assert.isTrue(all.some((t) => t.startsWith('練武場')));
        assert.equals(5, all.filter((t) => t === 'Lv3').length);
    });

    suite.test('上課頂牌：課名 Lv・場地', () => {
        assert.equals('武力 Lv3・練武場', lessonPlaque(NO_I18N, 'str', '武力', 3));
    });

    suite.test('五維格上方預覽：總增加量＋其中陪練帶來的部分', () => {
        assert.equals(18, coursePreview(MOBILE.courses[0]).total);
        assert.equals(4, coursePreview(MOBILE.courses[0]).bonus);
        const all = texts(screenOf().items);
        assert.isTrue(all.includes('+4'));
        assert.equals(0, coursePreview({ ...MOBILE.courses[0], mentors: [] }).bonus);
    });

    suite.test('教官大頭：五顆一直排、不互疊，彩圈只套蓄勢的人', () => {
        const screen = screenOf();
        const heads = screen.items.filter((i) => i.k === 'head' && i.w >= 40);
        const column = [...heads, ...screen.fx.filter((a) => a.kind === 'column')] as { x: number; y: number; h: number }[];
        assert.equals(5, column.length);
        assert.equals(1, new Set(column.map((h) => Math.round(h.x))).size, '一直排');
        column.sort((a, b) => a.y - b.y).forEach((h, i) => { if (i) assert.isTrue(h.y >= column[i - 1].y + column[i - 1].h, '不互疊'); });
        assert.equals(6, screen.items.filter((i) => i.k === 'shape' && i.stroke === 5).length);
        assert.isTrue(texts(screen.items).includes('滿'));
    });

    suite.test('快訊落在訓練圓鈕那一排，不蓋上方看得到的人物', () => {
        const circle = screenOf().regions.find((r) => r.name === 'course0')!.rect;
        const y = academyMobileToastTopRatio(390, 844) * 844;
        const scale = screenOf().frame.scale;
        assert.isTrue(y > circle.y * scale && y < (circle.y + circle.h) * scale, `快訊 ${y} 鈕 ${circle.y}`);
    });

    suite.test('結算是細條：寫增加量與友情加成，沒有按鈕、點任何地方繼續', () => {
        const from = MOBILE.stats.map((s) => ({ ...s, value: s.stat === 'str' ? 68 : s.value }));
        const panel = { title: '', body: '第 8 回合結算\n精力 100 → 77', buttons: [{ action: 'confirm', label: '下一回合', enabled: true }] };
        const screen = screenOf({ panel }, { settleFrom: from, settleBonus: 4 });
        assert.isTrue(texts(screen.items).includes('（友情加成 +4）'));
        assert.isTrue(screen.fx.some((a) => a.text === '+12'));
        const sheet = screen.regions.find((r) => r.name === 'panel')!.rect;
        assert.isTrue(sheet.h <= 130, `結算條高 ${sheet.h}`);
        assert.isFalse(screen.items.some((i) => i.k === 'button'), '沒有按鈕');
        const tap = screen.items.find((i) => i.k === 'image' && i.action === 'confirm');
        assert.isTrue(!!tap && tap.x === 0 && tap.y === 0 && tap.w >= screen.frame.w - 0.5 && tap.h >= screen.frame.h - 0.5, '整個畫面都能點');
        assert.isFalse(screen.items.some((i) => i.k === 'head') || screen.fx.some((a) => a.kind === 'column'), '結算時主角旁沒有大頭');
    });

    suite.test('校內事件：每個選項標示的效果與引擎結算一致，直拿用大立繪與全寬選項', () => {
        const event = ACADEMY_SCHOOL_EVENTS.find((e) => e.id === 'school_rnd_15')!;
        const snap: AcademyEventPageSnapshot = {
            pendingInterrupt: 'SCHOOL_EVENT', schoolEventPending: event.id, interruptOptions: event.options.map((o) => o.id),
            stats: { str: 50, lea: 50, int: 50, pol: 50, cha: 50 }, mood: 50, currentTurn: 7,
        };
        for (const option of event.options) {
            const settled = settleSchoolEvent(event, option.id, { season: '', age: 0, childOrigin: null, doneEventIds: [], mentorBond: {}, stats: { ...snap.stats! }, mood: snap.mood });
            const text = schoolOptionEffect(event, option, snap, (k) => k);
            for (const k of STATS) {
                const d = settled.stats[k] - snap.stats![k];
                if (d) assert.isTrue(text.includes(`ui.stat.${k} ${d > 0 ? '+' : ''}${d}`) || text.includes(`${d > 0 ? '+' : ''}${d}`), text);
            }
            if (settled.moodApplied) assert.isTrue(text.includes(`心情 ${settled.moodApplied > 0 ? '+' : ''}${settled.moodApplied}`), text);
        }
        assert.isTrue(schoolOptionEffect(event, event.options[0], snap, (k) => k).includes('祝融好感 +8'));
        const view = academyEventPageViewOf(snap, (k) => k, null, ['hero/da-qiao'], 'shadow')!;
        assert.equals(3, view.effects!.length);
        const { items } = academyEventPageLayout(390, 844, { ...view, studentName: '大喬' });
        assert.isTrue(items.some((i) => i.k === 'image' && i.fit === 'hero'));
        assert.equals('EventOptA,EventOptB,EventOptC', items.flatMap((i) => (i.k === 'button' ? [i.name] : [])).join(','));
    });

    return suite;
}
