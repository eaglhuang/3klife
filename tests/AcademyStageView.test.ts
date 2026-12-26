/**
 * AcademyStageView — 修業舞台 ViewModel、演出劇本與特效像素（PROG-2-11272）
 *
 * Unity 對照：EditMode Test 驗證 Presenter 產出的 ViewModel。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_STAGE_FALLBACK_ZH_TW, stageGoalOf, stageModel, statGradeOf, trainFxScript } from '../assets/scripts/ui/core/AcademyStageView';
import { glowPixels, rainbowRingPixels, rayPixels, sparkPixels } from '../assets/scripts/ui/core/AcademyFxPixels';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import type { IAcademyCourseCard, IAcademyTrainFx } from '../assets/scripts/core/systems/nurture/AcademyCoursePlacement';
import type { AcademyStateSnapshot, AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ROOT = path.resolve(__dirname, '..');
const same = (key: string): string => key;

function stats(value: number): AcademyStats {
    return { str: value, lea: value, int: value, pol: value, cha: value };
}

function snap(patch: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    return {
        childId: 'c1', currentTurn: 3, stats: stats(20), chronicles: [], pendingInterrupt: null, mood: 60,
        lastTrainMentorEffect: null, ...patch,
    } as unknown as AcademyStateSnapshot;
}

function card(rainbow: boolean, mentorCount: number): IAcademyCourseCard {
    return {
        stat: 'int', gainPreview: 18, bonusPct: rainbow ? 85 : 0, failRatePct: 12, rainbow, rainbowCount: rainbow ? 1 : 0, synergyPct: 0,
        mentors: Array.from({ length: mentorCount }, (_, i) => ({
            id: `m${i}`, name: `教官${i}`, bond: i === mentorCount - 1 && rainbow ? 90 : 30, isSpecialty: false,
            rainbow: rainbow && i === mentorCount - 1, rarity: 'SR' as const, bonusPct: 0, bondGain: 5,
        })),
    };
}

const FX: IAcademyTrainFx = {
    turn: 3, stat: 'int', gain: 30, rainbow: true, rainbowCount: 1, mentorIds: ['m0'], failed: false, setback: false,
    bonusPct: 85, bondChanges: [{ id: 'm0', before: 75, after: 85, unlockedRainbow: true }], resonance: false,
};

export function createAcademyStageViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyStageView');

    suite.test('教官頭像框性別：查得到女將才標 female，沒給查詢一律男', () => {
        const input = { snapshot: snap(), cards: [card(false, 2)], selected: null, mode: 'idle' as const };
        const plain = stageModel(input, same).courses.find((c) => c.stat === 'int')!;
        assert.isTrue(plain.mentors.every((m) => !m.female));
        const withGender = stageModel({ ...input, isFemale: (id: string) => id === 'm1' }, same).courses.find((c) => c.stat === 'int')!;
        assert.equals(true, withGender.mentors.find((m) => m.id === 'm1')!.female);
        assert.equals(false, withGender.mentors.find((m) => m.id === 'm0')!.female);
    });

    suite.test('期中倒數與夏訓剩餘回合各自獨立：有夏訓才有夏訓行，無資料不產生行', () => {
        const input = { cards: [card(false, 2)], selected: null, mode: 'idle' as const };
        const noCamp = stageModel({ ...input, snapshot: snap({ currentTurn: 19 }) }, same);
        assert.equals(null, noCamp.summerLeft);
        assert.isTrue(noCamp.goal.left.indexOf('還剩') >= 0, noCamp.goal.left);
        const camp = stageModel({ ...input, snapshot: snap({ currentTurn: 20, summerCamp: { policy: 'WEN', turnsDone: 1, outingEventsLeft: 0 } } as Partial<AcademyStateSnapshot>) }, same);
        assert.equals('夏訓還剩 3 回合', camp.summerLeft);
        // 期中倒數與夏訓剩餘是兩筆獨立資料，不互相覆寫
        assert.isTrue(camp.goal.left !== camp.summerLeft, camp.goal.left);
        const done = stageModel({ ...input, snapshot: snap({ currentTurn: 23, summerCamp: { policy: 'WEN', turnsDone: 4, outingEventsLeft: 0 } } as Partial<AcademyStateSnapshot>) }, same);
        assert.equals(null, done.summerLeft);
    });

    suite.test('期中倒數歸零（已過節點）時 left 留空，不顯示「還剩 0 回合」', () => {
        const model = stageModel({ cards: [], selected: null, mode: 'idle', snapshot: snap({ currentTurn: 36 }) }, same);
        assert.equals('', model.goal.left);
        assert.equals(null, model.summerLeft);
    });

    suite.test('期中目標沿用引擎門檻：進度、剩餘回合與達標狀態', () => {
        const goal = ACADEMY_GROWTH_RULES.midtermGoal;
        const short = stageGoalOf(snap(), same);
        assert.equals('short', short.status);
        assert.isTrue(short.progress.indexOf(`100 / ${goal.fiveStatTotalAtLeast}`) >= 0, short.progress);
        assert.isTrue(short.left.indexOf(String(goal.turn - 3)) >= 0, short.left);
        assert.equals('met', stageGoalOf(snap({ stats: stats(goal.fiveStatTotalAtLeast) }), same).status);
    });

    suite.test('目標欄標籤與比較值一致：期中與弱冠期間為五維合計，結業為評級分', () => {
        const lookup = (k: string): string => k;
        assert.isTrue(stageGoalOf(snap(), lookup).progress.indexOf('五維合計') >= 0);
        assert.isTrue(stageGoalOf(snap({ currentTurn: 15 }), lookup).progress.indexOf('五維合計') >= 0);
        assert.isTrue(stageGoalOf(snap({ currentTurn: 30, stats: stats(120) }), lookup).progress.indexOf('評級分') >= 0);
    });

    suite.test('期中之後依序換成弱冠禮與結業目標，並保留期中結果', () => {
        const rite = stageGoalOf(snap({ currentTurn: 20, chronicles: [{ turn: 18, title: '期中達標', description: '', highlightScore: 2 }] }), same);
        assert.equals(null, rite.ratio);
        assert.isTrue(rite.history.length > 0);
        const grad = stageGoalOf(snap({ currentTurn: 30, stats: stats(120) }), same);
        assert.isTrue(grad.progress.indexOf('300 / 574') >= 0, grad.progress);
    });

    suite.test('課程卡：彩圈教官排前、超出格數顯示 +N、選取才有確認提示', () => {
        const model = stageModel({ snapshot: snap(), cards: [card(true, 5)], selected: 'int', mode: 'idle' }, same);
        const course = model.courses[2];
        assert.isTrue(course.rainbow);
        assert.isTrue(course.selected);
        assert.equals('m4', course.mentors[0].id);
        assert.equals(3, course.mentors.length);
        assert.equals('+2', course.moreText);
        assert.isTrue(model.hint.indexOf('+18') >= 0, model.hint);
        assert.equals(5, model.courses.length);
    });

    suite.test('結算中的師承共鳴顯示提示（承接 PR #3445）', () => {
        const effect = { generalId: 'm0', name: '教官', position: 'int' as const, bondGain: 5, bondAfter: 85, resonance: true, bonusPct: 165 };
        const model = stageModel({ snapshot: snap({ lastTrainMentorEffect: effect }), cards: [], selected: null, mode: 'settling' }, same);
        assert.isTrue(model.resonanceHint.indexOf('+65') >= 0 && model.resonanceHint.indexOf('165') < 0, model.resonanceHint);
        assert.equals('', model.hint);
    });

    suite.test('演出劇本：彩圈、一般、失手三種分級', () => {
        const rainbow = trainFxScript(FX, stats(20), { ...stats(20), int: 50 }, { m0: '荀彧' }, same);
        assert.equals('rainbow', rainbow.tier);
        assert.equals(20, rainbow.from);
        assert.equals(50, rainbow.to);
        assert.isTrue(rainbow.notes[0].indexOf('荀彧') >= 0);
        const normal = trainFxScript({ ...FX, rainbow: false }, stats(20), stats(20), {}, same);
        assert.equals('normal', normal.tier);
        const fail = trainFxScript({ ...FX, failed: true }, stats(20), stats(20), {}, same);
        assert.equals('fail', fail.tier);
        assert.equals('', normal.reward);
        assert.equals('學識點 +2', trainFxScript(FX, stats(20), stats(20), {}, same, '學識點 +2').reward);
        assert.isTrue(rainbow.durationSec > normal.durationSec && rainbow.sparks > normal.sparks);
    });

    suite.test('演出數字與結算／五維卡同源：增量取 before→after 實際差', () => {
        // 引擎 fx.gain 只是訓練基礎值；結算與卡片讀的是 after－before，演出必須一致
        const script = trainFxScript({ ...FX, gain: 27 }, stats(127), { ...stats(127), int: 156 }, {}, same);
        assert.equals(29, script.gain);
        assert.equals(127, script.from);
        assert.equals(156, script.to);
        assert.equals(script.to - script.from, script.gain);
    });

    suite.test('評級分段與特效像素尺寸', () => {
        assert.equals('F', statGradeOf(0));
        assert.equals('S', statGradeOf(500));
        for (const px of [glowPixels(), sparkPixels(), rayPixels(), rainbowRingPixels()]) {
            assert.equals(px.width * px.height * 4, px.data.length);
        }
        // 光束尖端（最上列）比根部窄
        const ray = rayPixels();
        const lit = (row: number): number => Array.from({ length: ray.width }, (_, x) => ray.data[(row * ray.width + x) * 4 + 3]).filter((a) => a > 8).length;
        assert.isTrue(lit(20) < lit(100), `${lit(20)} < ${lit(100)}`);
    });

    suite.test('舞台語系：四語系都有每個鍵且佔位符一致，不出現 AI／系統字樣', () => {
        const holders = (s: string): string => (s.match(/\{\d+\}/g) ?? []).sort().join('');
        const problems: string[] = [];
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            for (const [key, zh] of Object.entries(ACADEMY_STAGE_FALLBACK_ZH_TW)) {
                const value = bundle[key];
                if (typeof value !== 'string') problems.push(`${lang}缺${key}`);
                else if (holders(value) !== holders(zh) || /\bAI\b|系統|系统/.test(value)) problems.push(`${lang}:${key}`);
            }
        }
        assert.equals('', problems.join(';'));
    });

    return suite;
}
