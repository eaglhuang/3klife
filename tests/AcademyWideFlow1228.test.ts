/**
 * 學府橫拿 844×390：原本用直式版面縮放的頁（風華祭、典禮成績單、勁敵比試）與結算「看全部」、
 * 上課／爆發的加速跳過鈕——字 ≥12 css px、鈕高 ≥44 css px、不出界、按鈕與字不相疊。
 */
import { ResolutionPolicy } from 'cc';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { computeSafeInsets } from '../assets/scripts/shared/cutin/cutinSupport';
import { runAcademyFestivalContest } from '../assets/scripts/core/systems/nurture/AcademyFestivalContest';
import { academyFestivalCast, academyFestivalScreen, type AcademyFestivalPageInput, type AcademyFestivalPhase } from '../assets/scripts/ui/coreux/AcademyFestivalLayout';
import { academyGradSeqScreen } from '../assets/scripts/ui/coreux/AcademyGradSeqLayout';
import { academyRivalScreen } from '../assets/scripts/ui/coreux/AcademyRivalLayout';
import { academyGradScreen } from '../assets/scripts/ui/coreux/AcademyGradLayout';
import { lessonStageLayout } from '../assets/scripts/ui/coreux/AcademyLessonTimeline';
import { uxFitText, uxTextWidth, type UxFrame, type UxItem, type UxRect } from '../assets/scripts/ui/coreux/UxDraw';

type Screen = { frame: UxFrame; items: UxItem[] };

/** 844×390 手機橫拿 → 畫布可見設計尺寸與「1 設計單位＝幾個 css px」 */
function canvas(): { width: number; height: number; css: number } {
    const policy = pickResolutionPolicy(844, 390, 1920, 1080);
    const css = policy === ResolutionPolicy.FIXED_WIDTH ? 844 / 1920 : policy === ResolutionPolicy.FIXED_HEIGHT ? 390 / 1080 : Math.min(844 / 1920, 390 / 1080);
    return { width: 844 / css, height: 390 / css, css };
}

const C = canvas();
/** 瀏海機：左右 47、下 21 css px */
const NOTCH = { left: 47 / C.css, right: 47 / C.css, top: 0, bottom: 21 / C.css };
const INSETS = [{ left: 0, right: 0, top: 0, bottom: 0 }, NOTCH];

/** 1.5 單位以內是行框相貼，看不出來 */
const overlap = (a: UxRect, b: UxRect): boolean => a.x < b.x + b.w - 1.5 && b.x < a.x + a.w - 1.5 && a.y < b.y + b.h - 1.5 && b.y < a.y + a.h - 1.5;

/** 回傳這一頁不合格的地方（空陣列＝過） */
function problems(sc: Screen, tag: string): string[] {
    const css = sc.frame.scale * C.css;
    const bad: string[] = [];
    const words = sc.items.filter((i) => i.k === 'text' || (i.k === 'button' && !!i.label));
    for (const i of words) {
        if (i.k !== 'text' && i.k !== 'button') continue;
        const label = (i.k === 'text' ? i.text : i.label) ?? '';
        const size = i.size ?? 0;
        if (size * css < 12) bad.push(`${tag} 字 ${(size * css).toFixed(1)}px ${label}`);
        // 多行字照宣告字級放得下（不靠引擎再縮）
        if (i.k === 'text' && i.wrap && !uxFitText(label, i.w, i.h + 1, size, size).fits) bad.push(`${tag} 多行放不下 ${label.slice(0, 20)}`);
        // 單行字放得下（不靠引擎再縮到下限以下）
        if (i.k === 'text' && !i.wrap) {
            const shrunk = size * Math.min(1, i.w / uxTextWidth(label, size));
            if (shrunk * css < 12) bad.push(`${tag} 框太窄 ${label}`);
        }
    }
    for (const i of sc.items) {
        if (i.k === 'button' && i.h * css < 44) bad.push(`${tag} 鈕 ${i.name} ${(i.h * css).toFixed(1)}px`);
        if ((i.k === 'text' || i.k === 'button') && (i.x < -0.5 || i.y < -0.5 || i.x + i.w > sc.frame.w + 0.5 || i.y + i.h > sc.frame.h + 0.5)) bad.push(`${tag} 出界 ${i.k === 'text' ? i.text : i.name}`);
    }
    for (let a = 0; a < words.length; a++) for (let b = a + 1; b < words.length; b++) {
        if (overlap(words[a], words[b])) bad.push(`${tag} 相疊 ${JSON.stringify(words[a]).slice(0, 80)} / ${JSON.stringify(words[b]).slice(0, 80)}`);
    }
    return bad;
}

/** 四語翻譯（收件中的 i18n-requests） */
function locales(file: string): Array<[string, (k: string) => string]> {
    const rows = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'i18n-requests', file), 'utf8')) as unknown;
    const list = (Array.isArray(rows) ? rows : Object.values(rows as object).find(Array.isArray)) as Array<Record<string, string>>;
    return (['zhTW', 'zhCN', 'ja', 'en'] as const).map((l) => {
        const table = new Map(list.map((r) => [r.key, r[l]]));
        return [l, (k: string): string => table.get(k) ?? k];
    });
}

function festivalInput(): AcademyFestivalPageInput {
    const cast = academyFestivalCast('seed', 'zhao-yun');
    const field = ['zhao-yun', ...cast.teammates, ...cast.rivals].map((id, i) => {
        const v = i === 0 ? 100 : 50;
        return { id, stats: { str: v, int: v, lea: v, pol: v, cha: v }, mood: 60 };
    });
    return { result: runAcademyFestivalContest('a1b2c3d4e5f60718'.repeat(4), field), cast, studentName: '趙雲', studentId: 'zhao-yun', studentGender: '男', studentAge: 16, rewardGranted: true };
}

export function createAcademyWideFlow1228Suite(): TestSuite {
    const suite = new TestSuite('學府橫拿 844×390：風華祭／典禮成績單／勁敵／結算／上課鈕 (1228)');

    suite.test('844×390 換算：1 設計單位約 0.361 css px', () => {
        assert.isTrue(Math.abs(C.css - 390 / 1080) < 1e-6);
        assert.isTrue(computeSafeInsets({ width: C.width, height: C.height }, null).left === 0);
    });

    suite.test('風華祭四段（含三個名次的舞台）、四語', () => {
        const base = festivalInput();
        const bad: string[] = [];
        for (const [lang, lookup] of locales('academy-festival-1224.json')) {
            for (const insets of INSETS) {
                for (const rank of [1, 2, 3]) {
                    const data = { ...base, result: { ...base.result, rank } };
                    for (const phase of ['intro', 'rounds', 'ranking', 'stage'] as AcademyFestivalPhase[]) {
                        for (const p of [0.5, 1]) {
                            const sc = academyFestivalScreen(C.width, C.height, data, phase, p, { lookup }, insets);
                            bad.push(...problems(sc, `${lang} ${phase} ${rank} ${p}`));
                        }
                    }
                }
            }
        }
        assert.equals('', bad.slice(0, 8).join('\n'), `共 ${bad.length}`);
    });

    suite.test('結業典禮與成績單、四語', () => {
        const bad: string[] = [];
        const view = (prefix: string): never => {
            const texts: Record<string, string> = {
                ceremonySummary: '評級 C ・ 五維合計 847', ceremonyHonor: '師長贈言', ceremonySectionTitle: '結業感言',
                ceremonySectionNote: '兩年寒窗，今日出師。願你不忘初心。', ceremonyStepInfo: '第 2／3 段', ceremonyNextLabel: '繼續',
                reportScore: '結業評級 C（421 分）', reportTotal: '評價分 421', reportSeasons: '修業 8 季', reportPenalty: '扣分 0',
                reportTag0: '猛將預備', reportTag1: '謀士預備', reportTag2: '文官路線',
            };
            for (let i = 0; i < 6; i++) texts[`ceremonyLine${i}`] = `第 ${i + 1} 位教官：好好保重身體。`;
            ['武力', '統率', '智力', '政治', '魅力'].forEach((name, i) => {
                texts[`${prefix}StatName${i}`] = name;
                texts[`${prefix}StatValue${i}`] = '193';
            });
            return { texts, fills: {}, actives: {} } as never;
        };
        for (const [lang, lookup] of locales('academy-grad-seq-1224.json')) {
            for (const insets of INSETS) {
                for (const stage of ['ceremony', 'reportCard'] as const) {
                    const sc = academyGradSeqScreen(C.width, C.height, { stage, view: view(stage === 'ceremony' ? 'ceremony' : 'report'), heroId: 'da-qiao', heroName: '大喬', grade: 'B' }, lookup, insets);
                    bad.push(...problems(sc, `${lang} ${stage}`));
                }
            }
        }
        assert.equals('', bad.slice(0, 8).join('\n'), `共 ${bad.length}`);
    });

    suite.test('勁敵比試：滾動中與三種結果、四語', () => {
        const bad: string[] = [];
        for (const [lang, lookup] of locales('academy-rival-1224.json')) {
            for (const insets of INSETS) {
                for (const outcome of ['win', 'lose', 'draw'] as const) {
                    for (const p of [0.5, 1]) {
                        const sc = academyRivalScreen(C.width, C.height, {
                            result: { schoolId: 'ACAD_YINGCHUAN', exam: 'midterm', round: 18, rivalScore: 300, playerScore: 330, outcome, lineKey: 'line', rivalNameKey: 'name' },
                            studentName: '趙雲', studentId: 'zhao-yun', studentGender: '男', studentAge: 16,
                        }, p, lookup, insets);
                        bad.push(...problems(sc, `${lang} ${outcome} ${p}`));
                    }
                }
            }
        }
        assert.equals('', bad.slice(0, 8).join('\n'), `共 ${bad.length}`);
    });

    suite.test('結業結算：收穫太長時的「看全部」鈕', () => {
        const lines = Array.from({ length: 12 }, (_v, i) => `收穫第 ${i + 1} 項：學會新戰法，名望提升`);
        for (const insets of INSETS) {
            const sc = academyGradScreen(C.width, C.height, {
                title: '學府・結業（第 36 回合）', subtitle: '大喬', heroId: 'da-qiao', heroName: '大喬', grade: 'B', scoreLabel: '結業評級分 596',
                stats: ['str', 'lea', 'int', 'pol', 'cha'].map((key) => ({ key, label: '武力', value: 193, pct: 40 })),
                result: { lines, gainsLabel: '本年收穫', moreLabel: '看全部', recapLabel: '回顧', recap: [], shop: { label: '買戰法', balance: '', rows: [], empty: '' } },
            } as never, insets);
            assert.isTrue(sc.items.some((i) => i.k === 'button' && i.name === 'GradMore'), '沒有看全部鈕');
            assert.equals('', problems(sc, '結算').slice(0, 6).join('\n'));
        }
    });

    suite.test('上課與爆發的加速／跳過鈕（150×68、字 24，乘同一倍率）', () => {
        // 爆發與上課同一套倍率：橫拿 u＝H/375
        const lay = lessonStageLayout(C.width, C.height, NOTCH, { barW: () => 300, barH: 80, btnW: 150, btnH: 68, mentors: 5, headroom: 0 });
        assert.isTrue(68 * lay.u * C.css >= 44);
        assert.isTrue(24 * lay.u * C.css >= 12);
        assert.isTrue(Math.abs(lay.u - Math.max(1, C.height / 375)) < 1e-6);
    });

    return suite;
}
