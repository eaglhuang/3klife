/**
 * AcademyMobileToastLane1225.test.ts — 學府手機直式：一般快訊位置不蓋心情泡泡、說明卡、陪練頭像、底部按鈕。
 * 測試用的假資料與 AcademyMobileLayout.test.ts 相同。
 */
import { assert, TestSuite } from './TestRunner';
import { academySessionPageView, type AcademySessionExtra, type AcademySessionInput, type SessionCourseInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academySessionScreen } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import { academyMobileEligible, academyMobileScreen, statIconPath, type MobileArt, type MobileRegion } from '../assets/scripts/ui/coreux/AcademyMobileLayout';
import type { AcademyMobileData, AcademyStatKey, MobileMentor } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import { uxFitText, uxImageStem, type UxHead, type UxButton, type UxImage, type UxItem, type UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { courseIconOf, sceneOf, studentHeadOf, studentHeroOf, studentShadowOf } from '../assets/scripts/ui/coreux/AcademyMobileArt';
import { mentorArtIdOf } from '../assets/scripts/ui/core/AcademyMobileData';
import { ACADEMY_COURSE_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { PHONES, phoneCanvas } from './helpers/PortraitPhoneScale';
import * as fs from 'fs';
import * as path from 'path';

const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const NAMES: Record<AcademyStatKey, string> = { str: '武力', lea: '統率', int: '智力', pol: '政治', cha: '魅力' };
const ART: MobileArt = {
    sceneOf: (s) => [`life/scenes/${s}`, 'life/scenes/edu_academy'],
    courseIconOf: (s) => [`icons/${s}`],
    studentHeroOf: (id) => [`hero/${id}`],
    studentShadowOf: () => 'hero/shadow',
    studentHeadOf: () => [],
};
const NO_I18N = () => undefined;

function mobile(mentorCount = 5): AcademyMobileData {
    const mentors: MobileMentor[] = Array.from({ length: mentorCount }, (_, i) => ({
        id: `m${i}`, name: `教官${i}`, bond: i === 1 ? 100 : 20 * i, specialty: i % 2 === 0 ? STATS[i % 5] : null, burst: i === 1, stat: STATS[i % 5],
    }));
    return {
        studentId: 'da-qiao', studentName: '大喬', turnNo: 8, turnsLeft: 28, energy: 80, energyMax: 100,
        stats: STATS.map((stat, i) => ({ stat, name: NAMES[stat], value: 60 + i * 7, grade: 'D' })),
        knowledge: 284, statCap: 500,
        courses: STATS.map((stat, i) => ({
            stat, name: NAMES[stat], gain: 10 + i, failPct: i * 5, bonusPct: 30, burst: i === 1,
            mentors: mentors.filter((m) => m.stat === stat).map((m) => ({ id: m.id, name: m.name, bonusPct: 15, burst: m.burst })),
        })),
        mentors,
    };
}

function extra(selected: AcademyStatKey | null, mentorCount = 5, patch: Partial<AcademySessionExtra> = {}): AcademySessionExtra {
    const courses: SessionCourseInput[] = STATS.map((stat) => ({
        action: `course:${stat}`, label: `${NAMES[stat]} 60`, detail: '', sub: '', rainbow: false, selected: stat === selected, enabled: true, stat,
    }));
    return {
        energyLine: '', hintLine: '', notice: '', guide: '', courses, panel: null, shop: null,
        shopEntry: { label: '商店', enabled: true, visible: true },
        entries: [
            { action: 'outing', label: '外出', sub: '', enabled: true, visible: true },
            { action: 'canteen', label: '食堂', sub: '', enabled: true, visible: true },
            { action: 'summer', label: '夏訓', sub: '', enabled: true, visible: true },
            { action: 'ledger', label: '學識帳本', sub: '', enabled: true, visible: true },
        ],
        mood: { id: 'GOOD', label: '心情佳' },
        goalLines: [{ kind: 'goal', text: '期中前　智力達 B　還剩 8 回合' }, { kind: 'summer', text: '夏訓還剩 3 回合' }],
        mobile: mobile(mentorCount),
        ...patch,
    };
}

function inputOf(ex: AcademySessionExtra): AcademySessionInput {
    return { seasonNo: 2, currentWeek: 1, mentorName: '郭嘉', dialogue: '今日想練武，師兄可願陪我？', canTrain: ex.courses.some((c) => c.selected), canRest: true, extra: ex };
}

function build(w: number, h: number, ex: AcademySessionExtra, menuOpen = false, hidePanel = false) {
    const input = inputOf(ex);
    const view = academySessionPageView(input, NO_I18N);
    return academyMobileScreen(w, h, view, ex, ex.mobile!, { left: 0, right: 0, top: 0, bottom: 0 }, { art: ART, lookup: NO_I18N, menuOpen, hidePanel });
}

function overlap(a: MobileRegion, b: MobileRegion): boolean {
    const x = Math.min(a.rect.x + a.rect.w, b.rect.x + b.rect.w) - Math.max(a.rect.x, b.rect.x);
    const y = Math.min(a.rect.y + a.rect.h, b.rect.y + b.rect.h) - Math.max(a.rect.y, b.rect.y);
    return x > 0.5 && y > 0.5;
}


import { academyMobileToastRect, kinsokuWrap } from '../assets/scripts/ui/coreux/AcademyMobileLayout';
import { courseRoster, mentorRingLit } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import { startTapTooSoon } from '../assets/scripts/ui/coreux/AcademyTrainDock';
import { burstConfig, burstNumbers, burstStage, burstStarTrail, burstMentorTagAt } from '../assets/scripts/ui/coreux/AcademyBurstTimeline';

const INSETS = { left: 0, right: 0, top: 47, bottom: 34 };

function screenWith(selected: AcademyStatKey | null, data: AcademyMobileData) {
    const ex = extra(selected, 5, { mobile: data });
    const input = inputOf(ex);
    return academyMobileScreen(390, 844, academySessionPageView(input, NO_I18N), ex, data, INSETS, { art: ART, lookup: NO_I18N, menuOpen: false, hidePanel: false });
}

export function createAcademyRound1228Suite(): TestSuite {
    const suite = new TestSuite('AcademyRound1228 (本課教官、開始上課、快訊、爆發)');

    suite.test('五門課各選一次：右側只列本課參與者；沒人參與整排不畫', () => {
        const data = mobile(4);
        for (const stat of STATS) {
            const expected = data.courses.find((c) => c.stat === stat)!.mentors.map((m) => m.id).sort().join();
            assert.equals(courseRoster(data, stat).map((m) => m.id).sort().join(), expected);
            const screen = screenWith(stat, data);
            assert.equals(screen.regions.some((r) => r.name === 'heads'), expected !== '');
        }
        assert.equals(courseRoster(data, null).length, 0);
    });

    suite.test('不擅長（引擎不給爆發）就算友情滿也不亮彩圈', () => {
        assert.isTrue(!mentorRingLit({ burst: false }));
        const data = mobile(1);
        data.mentors[0].bond = 100;
        data.mentors[0].specialty = null;
        const stat = data.mentors[0].stat;
        assert.isTrue(!mentorRingLit(courseRoster(data, stat)[0]));
        assert.equals(screenWith(stat, data).fx.filter((f) => f.key.indexOf('col:') === 0).length, 0);
    });

    suite.test('選課後 0.25 秒內的第二下不算開始', () => {
        assert.isTrue(startTapTooSoon(1100, 1000));
        assert.isTrue(startTapTooSoon(1249, 1000));
        assert.isTrue(!startTapTooSoon(1250, 1000));
        assert.isTrue(!startTapTooSoon(1000, 0));
    });

    suite.test('390x844 含安全區：快訊、右側教官、圓鈕、提示、功能列互不重疊', () => {
        const screen = screenWith('str', mobile(5));
        const toast = { name: 'toast', rect: academyMobileToastRect(screen.frame) } as MobileRegion;
        const bottom = screen.regions.filter((r) => /^(course\d|menu|shop|rest|decide|tapAgain|fail|burst)$/.test(r.name));
        for (const r of bottom) assert.isTrue(!overlap(toast, r), 'toast x ' + r.name);
        const dock = screen.regions.filter((r) => /^(course\d|menu|shop|rest|decide|tapAgain)$/.test(r.name));
        for (let i = 0; i < dock.length; i++) for (let j = i + 1; j < dock.length; j++) assert.isTrue(!overlap(dock[i], dock[j]), dock[i].name + ' x ' + dock[j].name);
        const heads = screen.regions.find((r) => r.name === 'heads');
        if (heads) for (const r of dock) assert.isTrue(!overlap(heads, r), 'heads x ' + r.name);
        const start = screen.regions.find((r) => r.name === 'decide')!.rect;
        assert.isTrue(start.x + start.w >= screen.frame.safe.x + screen.frame.safe.w - 8);
    });

    suite.test('結算斷行不讓收尾括號落在行首', () => {
        const text = kinsokuWrap('紀事：重大共鳴：名師與專屬機制達成大共鳴（1）', 14, 14 * 21);
        assert.isTrue(text.split('\n').every((line) => !/^[）」』，。；：、！？]/.test(line)));
    });

    suite.test('爆發 1～8 位都在固定時長內走完（5 位也一樣）', () => {
        assert.equals(burstConfig(5).dur, 4.45);
        for (let n = 1; n <= 8; n++) {
            for (const [w, h] of [[390, 844], [844, 390]]) {
                const cfg = burstConfig(n);
                const stage = burstStage(w, h, n);
                assert.isTrue(cfg.dur <= 4.5 && cfg.booms.every((b) => b + cfg.fly < cfg.dur) && cfg.show < cfg.dur);
                assert.isTrue(burstNumbers(cfg, stage, 19).length > 0);
                assert.isTrue(burstMentorTagAt(cfg, stage, cfg.dur).visible);
            }
        }
    });

    suite.test('橫拿星星拖尾在大頭飛出前就看得到；直拿沒有', () => {
        const cfg = burstConfig(3);
        assert.isTrue(burstStarTrail(cfg, burstStage(844, 390, 3), 0, cfg.booms[0] - 0.1).length > 0);
        assert.equals(burstStarTrail(cfg, burstStage(390, 844, 3), 0, cfg.booms[0]).length, 0);
    });

    return suite;
}
