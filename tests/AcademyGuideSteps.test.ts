/**
 * AcademyGuideSteps 單元測試：阿米導覽的步驟資料驗證、依回合與狀態挑步、看過不重複、
 * 略過、結業與打斷時不插話、舊存檔相容的進度讀取。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_GUIDE_LAST_TURN,
    ACADEMY_GUIDE_STEPS,
    createAcademyGuideProgress,
    isAcademyGuideFinished,
    markAcademyGuideStepSeen,
    parseAcademyGuideSteps,
    pickAcademyGuideStep,
    readAcademyGuideProgress,
    skipAcademyGuide,
    type AcademyGuideContext,
    type AcademyGuideStep,
} from '../assets/scripts/core/systems/nurture/AcademyGuideSteps';

function ctx(turn: number, extra: Partial<AcademyGuideContext> = {}): AcademyGuideContext {
    return { turn, interruptPending: false, graduated: false, ...extra };
}

function sampleRaw(): Record<string, unknown> {
    return {
        speaker: '阿米',
        steps: [
            { id: 'b', turn: 3, titleKey: 'k.b.t', bodyKey: 'k.b.b', zhTW: { title: '乙', body: '內容乙' } },
            { id: 'a', turn: 1, titleKey: 'k.a.t', bodyKey: 'k.a.b', zhTW: { title: '甲', body: '內容甲' } },
        ],
    };
}

export function createAcademyGuideStepsSuite(): TestSuite {
    const suite = new TestSuite('AcademyGuideSteps');

    suite.test('內建步驟資料可載入，回合落在第一年範圍內且依回合排序', () => {
        assert.greaterOrEqual(1, ACADEMY_GUIDE_STEPS.length, '至少一步');
        let last = 0;
        for (const step of ACADEMY_GUIDE_STEPS) {
            assert.inRange(step.turn, 1, ACADEMY_GUIDE_LAST_TURN, `${step.id} 回合範圍`);
            assert.greaterOrEqual(last, step.turn, `${step.id} 應依回合排序`);
            last = step.turn;
        }
    });

    suite.test('內建玩家文字不含禁用字「AI」「系統」，且全部是阿米的導覽', () => {
        for (const step of ACADEMY_GUIDE_STEPS) {
            assert.equals('阿米', step.speaker, `${step.id} 引導官`);
            assert.isFalse(step.zhTW.title.includes('AI') || step.zhTW.title.includes('系統'), `${step.id} 標題`);
            assert.isFalse(step.zhTW.body.includes('AI') || step.zhTW.body.includes('系統'), `${step.id} 內文`);
        }
    });

    suite.test('parse 依回合排序，同回合保留資料順序', () => {
        const parsed = parseAcademyGuideSteps(sampleRaw());
        assert.equals('a', parsed[0].id, '第一步應為回合 1');
        assert.equals('b', parsed[1].id, '第二步應為回合 3');
    });

    suite.test('parse 對壞資料 fail-fast：非物件、無 steps、id 重複、回合越界、缺文字、禁用字', () => {
        assert.throws(() => parseAcademyGuideSteps(null), '非物件');
        assert.throws(() => parseAcademyGuideSteps({}), '缺 steps');

        const dup = sampleRaw();
        (dup.steps as Array<Record<string, unknown>>)[1].id = 'b';
        assert.throws(() => parseAcademyGuideSteps(dup), 'id 重複');

        const outOfRange = sampleRaw();
        (outOfRange.steps as Array<Record<string, unknown>>)[0].turn = ACADEMY_GUIDE_LAST_TURN + 1;
        assert.throws(() => parseAcademyGuideSteps(outOfRange), '回合超過 12');

        const fraction = sampleRaw();
        (fraction.steps as Array<Record<string, unknown>>)[0].turn = 1.5;
        assert.throws(() => parseAcademyGuideSteps(fraction), '回合非整數');

        const emptyBody = sampleRaw();
        (emptyBody.steps as Array<Record<string, unknown>>)[0].zhTW = { title: '甲', body: '  ' };
        assert.throws(() => parseAcademyGuideSteps(emptyBody), '內文空白');

        const forbidden = sampleRaw();
        (forbidden.steps as Array<Record<string, unknown>>)[0].zhTW = { title: '系統提示', body: '內容' };
        assert.throws(() => parseAcademyGuideSteps(forbidden), '標題含禁用字');
    });

    suite.test('第 1 回合只會挑到第一步，回合未到的步驟不顯示', () => {
        const steps = parseAcademyGuideSteps(sampleRaw());
        const picked = pickAcademyGuideStep(steps, createAcademyGuideProgress(), ctx(1));
        assert.equals('a', picked?.id ?? '', '第 1 回合應為步驟 a');
        const none = pickAcademyGuideStep([steps[1]], createAcademyGuideProgress(), ctx(2));
        assert.isTrue(none === null, '回合 2 時回合 3 的步驟還不該出現');
    });

    suite.test('看過的步驟不再重複，一次只回一步', () => {
        const steps = parseAcademyGuideSteps(sampleRaw());
        let progress = createAcademyGuideProgress();
        const first = pickAcademyGuideStep(steps, progress, ctx(5));
        assert.equals('a', first?.id ?? '', '先回最早一步');
        progress = markAcademyGuideStepSeen(progress, 'a');
        const second = pickAcademyGuideStep(steps, progress, ctx(5));
        assert.equals('b', second?.id ?? '', '看完 a 後回 b');
        progress = markAcademyGuideStepSeen(progress, 'b');
        assert.isTrue(pickAcademyGuideStep(steps, progress, ctx(5)) === null, '全看完後不再顯示');
        assert.isTrue(isAcademyGuideFinished(steps, progress), '全看完應為完成');
    });

    suite.test('markAcademyGuideStepSeen 不改傳入物件，重複標記不會多一筆', () => {
        const before = createAcademyGuideProgress();
        const once = markAcademyGuideStepSeen(before, 'a');
        const twice = markAcademyGuideStepSeen(once, 'a');
        assert.lengthEquals(0, before.seenStepIds, '原物件不變');
        assert.lengthEquals(1, twice.seenStepIds, '重複標記只記一次');
    });

    suite.test('略過導覽後不再顯示任何步驟', () => {
        const steps = parseAcademyGuideSteps(sampleRaw());
        const skipped = skipAcademyGuide(createAcademyGuideProgress());
        assert.isTrue(skipped.skipped, '應標記略過');
        assert.isTrue(pickAcademyGuideStep(steps, skipped, ctx(12)) === null, '略過後不顯示');
        assert.isTrue(isAcademyGuideFinished(steps, skipped), '略過視同完成');
    });

    suite.test('修業中有其他打斷彈窗、或已結業時，導覽不插話', () => {
        const steps = parseAcademyGuideSteps(sampleRaw());
        const progress = createAcademyGuideProgress();
        assert.isTrue(pickAcademyGuideStep(steps, progress, ctx(5, { interruptPending: true })) === null, '打斷中不插話');
        assert.isTrue(pickAcademyGuideStep(steps, progress, ctx(5, { graduated: true })) === null, '結業後不插話');
        assert.isTrue(pickAcademyGuideStep(steps, progress, ctx(5)) !== null, '沒有打斷時應顯示');
    });

    suite.test('舊存檔（無欄位、非物件）讀回乾淨的初始進度', () => {
        for (const raw of [undefined, null, 0, 'x', [], {}]) {
            const p = readAcademyGuideProgress(raw);
            assert.equals(1, p.version, '版本');
            assert.lengthEquals(0, p.seenStepIds, '已看為空');
            assert.isFalse(p.skipped, '未略過');
        }
    });

    suite.test('讀回時過濾髒資料：非字串、空字串、重複 id 去掉；skipped 只認 true', () => {
        const p = readAcademyGuideProgress({
            seenStepIds: ['a', 'a', 3, '', null, 'b'],
            skipped: 'yes',
        });
        assert.lengthEquals(2, p.seenStepIds, '只留 a、b');
        assert.isFalse(p.skipped, '非 true 的 skipped 視為未略過');
        const q = readAcademyGuideProgress({ seenStepIds: 'a', skipped: true });
        assert.lengthEquals(0, q.seenStepIds, 'seenStepIds 非陣列');
        assert.isTrue(q.skipped, 'skipped 為 true 保留');
    });

    suite.test('讀回的進度可直接用於挑步（存檔往返一致）', () => {
        const steps: AcademyGuideStep[] = parseAcademyGuideSteps(sampleRaw());
        const saved = JSON.parse(JSON.stringify(markAcademyGuideStepSeen(createAcademyGuideProgress(), 'a')));
        const loaded = readAcademyGuideProgress(saved);
        const next = pickAcademyGuideStep(steps, loaded, ctx(5));
        assert.equals('b', next?.id ?? '', '讀回後不重複顯示 a');
    });

    suite.test('同一回合按過「知道了」後不連彈下一步；下個回合才接著出', () => {
        const p = markAcademyGuideStepSeen(createAcademyGuideProgress(), 'welcome');
        assert.isTrue(pickAcademyGuideStep(ACADEMY_GUIDE_STEPS, p, ctx(9)) !== null, '有逾期未看的步驟');
        assert.isTrue(pickAcademyGuideStep(ACADEMY_GUIDE_STEPS, p, ctx(9, { lastDismissTurn: 9 })) === null, '同回合不連彈');
        assert.isTrue(pickAcademyGuideStep(ACADEMY_GUIDE_STEPS, p, ctx(10, { lastDismissTurn: 9 })) !== null, '下回合再出');
    });

    suite.test('「精力不夠了」看實際精力：精力夠不顯示、偏低才顯示；沒帶精力資訊時照回合', () => {
        const energy = ACADEMY_GUIDE_STEPS.find((s) => s.id === 'energy')!;
        assert.isTrue(energy.requireLowEnergy, '資料檔標了要低精力');
        const seen = createAcademyGuideProgress();
        const ids = (c: AcademyGuideContext): string[] => {
            let p = seen; const out: string[] = [];
            for (;;) { const s = pickAcademyGuideStep(ACADEMY_GUIDE_STEPS, p, c); if (!s) break; out.push(s.id); p = markAcademyGuideStepSeen(p, s.id); }
            return out;
        };
        assert.isFalse(ids(ctx(10, { lowEnergy: false })).includes('energy'), '精力夠不提醒');
        assert.isTrue(ids(ctx(10, { lowEnergy: true })).includes('energy'), '精力低才提醒');
        assert.isTrue(ids(ctx(10)).includes('energy'), '沒帶精力資訊時照回合');
    });

    suite.test('第二學年與結業前三步（T20、T27、T30）存在，且四語系（en 除外）都有標題與內文', () => {
        const fs2 = require('fs') as typeof import('fs');
        const path2 = require('path') as typeof import('path');
        const root = path2.resolve(__dirname, '..');
        const ids: Record<string, number> = { secondYear: 20, adult: 27, gradPrep: 30 };
        for (const id of Object.keys(ids)) {
            const step = ACADEMY_GUIDE_STEPS.find((x) => x.id === id);
            assert.isTrue(!!step, id + ' 步驟存在');
            assert.equals(ids[id], step?.turn ?? -1, id + ' 回合');
        }
        for (const lang of ['zh-TW', 'zh-CN', 'ja']) {
            const dict = JSON.parse(fs2.readFileSync(path2.join(root, 'assets', 'resources', 'i18n', lang + '.json'), 'utf8')) as Record<string, string>;
            for (const id of Object.keys(ids)) {
                for (const part of ['title', 'body']) {
                    const v = dict['academy.guide.' + id + '.' + part];
                    assert.isTrue(typeof v === 'string' && v.length > 0, lang + ' 缺 ' + id + '.' + part);
                    assert.isTrue(v.indexOf('AI') < 0 && v.indexOf('系統') < 0, lang + ' ' + id + ' 不得含 AI／系統');
                }
            }
        }
    });

    return suite;
}
