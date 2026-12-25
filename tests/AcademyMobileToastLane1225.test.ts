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

function buttons(items: UxItem[]): UxButton[] { return items.filter((i): i is UxButton => i.k === 'button'); }
function texts(items: UxItem[]): UxText[] { return items.filter((i): i is UxText => i.k === 'text'); }

import { academyMobileToastTopRatio } from '../assets/scripts/ui/coreux/AcademyMobileLayout';
import { ACADEMY_MOBILE_PORTRAIT_TOP_RATIO } from '../assets/scripts/core/systems/ToastPlacement';

const BLOCKERS = ['mood', 'help', 'goal', 'back', 'turn', 'decide', 'rest', 'shop', 'menu', 'gain', 'bubble', 'fail', 'energy', 'knowledge', 'banner'];

export function createAcademyMobileToastLaneSuite(): TestSuite {
    const suite = new TestSuite('AcademyMobileToastLane1225 (學府直式快訊位置)');

    suite.test('快訊位置：各尺寸下不蓋心情泡泡／說明卡／陪練頭像／底部按鈕', () => {
        for (const [dw, dh] of PHONES) {
            for (const ex of [extra('str'), extra(null)]) {
                const ratio = academyMobileToastTopRatio(dw, dh);
                const screen = build(dw, dh, ex);
                const scale = screen.frame.scale;
                const cy = (ratio * dh) / scale - screen.frame.safe.y;
                const toastW = 200 / scale;
                const toastH = 30 / scale;
                const box = { x: screen.frame.w / 2 - toastW / 2, y: cy - toastH / 2, w: toastW, h: toastH };
                for (const r of screen.regions) {
                    if (!BLOCKERS.includes(r.name)) continue;
                    assert.isFalse(overlap({ name: 'toast', rect: box }, r), `${dw}x${dh} 快訊蓋到 ${r.name}`);
                }
                assert.isTrue(box.y + box.h < screen.frame.h, `${dw}x${dh} 快訊超出畫面`);
            }
        }
    });

    suite.test('快訊位置：版面算出的比例有效、與舊固定比例不同（學府直式）', () => {
        const r = academyMobileToastTopRatio(390, 844);
        assert.isTrue(r > 0.3 && r < 0.9, `ratio=${r}`);
        assert.isTrue(Math.abs(r - ACADEMY_MOBILE_PORTRAIT_TOP_RATIO) > 1e-6, '應改為版面位置');
        assert.equals(0.25, academyMobileToastTopRatio(0, 0), '無效尺寸退回預設');
    });

    return suite;
}
