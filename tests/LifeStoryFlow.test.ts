/**
 * LifeStoryFlow.test.ts — 武將自己過日子：演出流程純邏輯（看著才計時、取消不結算、只結算一次、宿敵不扣好感）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    buildStoryActors, carriedMemoriesOf, commitStory, emoteOfWhyIcon, isStoryWatching, personalityFrom, StoryClock, StoryPerformance, storyRealId,
    STORY_TIMING, whyVariant,
} from '../assets/scripts/ui/life/LifeStoryFlow';
import type { StoryCue } from '../assets/scripts/ui/life/LifeStoryFlow';
import { LifeHappeningLog } from '../assets/scripts/core/life/LifeHappening';
import type { LifeHappening } from '../assets/scripts/core/life/LifeHappening';
import { LifeStoryDirector } from '../assets/scripts/core/life/LifeStoryDirector';
import {
    CARRIED_GRUDGE_RULE_ID, CARRIED_REASON, normalizeLifeStoryRules, planCarriedStory, planLifeStory, planLifeStoryWithCarried,
} from '../assets/scripts/core/life/LifeStoryPlanner';
import type { StoryActor, StoryContext, StoryPlan } from '../assets/scripts/core/life/LifeStoryPlanner';
import { emptyLifeStory, lastPairEvents, normalizeLifeStory, recordLifeStory } from '../assets/scripts/core/life/LifeStorySave';
import { LIFE_WHY_CODES, whyOf } from '../assets/scripts/core/life/LifeWhy';

const plan = (over: Partial<StoryPlan> = {}, moveTo: string | null = null): StoryPlan => ({
    ruleId: 'r', moveTo, targetMoveTo: null, affinityActionId: 'life_auto_quarrel', moodDelta: { actor: 2, target: -1 },
    lineKeys: { actor: 'a', target: 't' },
    input: { kind: 'quarrel', weight: 'small', actorId: 'a-1', targetId: 'b-2', outcome: 'fail', sceneId: 'mkt_tavern', season: 1, slotSeq: 3, atSec: 10, reason: 'relation.rival' },
    ...over,
});

function run(p: StoryPerformance, secs: number, arrived: boolean, dt = 0.25): StoryCue[] {
    const all: StoryCue[] = [];
    for (let t = 0; t < secs; t += dt) for (const c of p.tick(dt, arrived)) all.push(c);
    return all;
}

const rulesJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-story-rules.json'), 'utf8'));

export function createLifeStoryFlowSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryFlow (武將自己過日子 流程)');

    suite.test('看著才計時：不看凍結、單次最多 1 秒', () => {
        const c = new StoryClock();
        c.advance(0.5, false);
        assert.equals(0, c.atSec);
        c.advance(0.5, true);
        c.advance(5, true);
        assert.equals(1.5, c.atSec);
        assert.isTrue(isStoryWatching({ inScene: true, clear: true }));
        assert.isFalse(isStoryWatching({ inScene: true, clear: false }), '有疊層不演');
        assert.isFalse(isStoryWatching({ inScene: false, clear: true }));
    });

    suite.test('排程器：不看時不回傳 weight', () => {
        const d = new LifeStoryDirector(null, () => 0);
        for (let i = 0; i < 100; i++) assert.equals(null, d.tick(1, false));
    });

    suite.test('個性讀不到用 Loyal；組 StoryActor', () => {
        assert.equals('Loyal', personalityFrom(undefined));
        assert.equals('Loyal', personalityFrom('x'));
        assert.equals('Brave', personalityFrom('Brave'));
        const a = buildStoryActors([{ realId: 'a-1', rawPersonality: 'Wise', mood: 99, needs: { hunger: 1, sleep: 2, fun: 3, social: 4 }, sceneId: 'mkt_tavern', busy: true }]);
        assert.equals('Wise', a[0].personality);
        assert.equals(50, a[0].mood);
        assert.isTrue(a[0].busy);
    });

    suite.test('演出步驟：圖示 → 走 → 台詞 → 回話 → 結算 → 收尾，結算只一次', () => {
        const p = new StoryPerformance('small', plan({}, 'mkt_tavern'), 3);
        const cues = run(p, 30, true);
        assert.equals('start,walk,say,reply,commit,end', cues.join(','));
        assert.equals('done', p.phase);
        assert.equals(1, p.commitCount);
        assert.equals(0, run(p, 10, true).length, '演完後不再有動作');
    });

    suite.test('不用走的事：跳過 walk；沒有對象不回話', () => {
        const p = new StoryPerformance('small', plan({ lineKeys: { actor: 'a', target: null } }), 3);
        assert.equals('start,say,commit,end', run(p, 30, false).join(','));
    });

    suite.test('目標走不到：超過 12 秒照常往下演，不卡住；演完排程器能再發', () => {
        const d = new LifeStoryDirector(null, () => 0);
        const p = new StoryPerformance('small', plan({}, 'mkt_tavern'), 3);
        const early = run(p, STORY_TIMING.iconSec + 10, false);
        assert.isFalse(early.indexOf('say') >= 0, '12 秒內不到就繼續等');
        const late = run(p, 5, false);
        assert.isTrue(late.indexOf('say') >= 0 && late.indexOf('commit') < 0 || late.indexOf('commit') >= 0, '超時後開始台詞');
        run(p, 20, false);
        assert.equals('done', p.phase);
        d.done('small', { actorId: 'a-1', targetId: 'b-2' }, 50);
        let weight = null;
        for (let i = 0; i < 100 && !weight; i++) weight = d.tick(1, true);
        assert.isTrue(weight !== null, '排程器沒有卡住');
    });

    suite.test('取消：不 commit、不再有動作；取消後排程器可再發', () => {
        const p = new StoryPerformance('small', plan(), 3);
        p.tick(0.1, true);
        assert.isTrue(p.cancel());
        assert.isFalse(p.cancel());
        assert.equals(0, run(p, 30, true).length);
        assert.equals(0, p.commitCount);
        const d = new LifeStoryDirector(null, () => 0);
        let w = null;
        for (let i = 0; i < 20 && !w; i++) w = d.tick(1, true);
        assert.isTrue(w !== null);
        d.done(w!, null, 20);
        let again = null;
        for (let i = 0; i < 20 && !again; i++) again = d.tick(1, true);
        assert.isTrue(again !== null, '回報沒演成後 retrySec 內再試');
    });

    suite.test('結算：順序 emit → 好感 → 心情；有動作代號才套好感', () => {
        const log = new LifeHappeningLog();
        const calls: string[] = [];
        const deps = {
            emit: (i: Parameters<LifeHappeningLog['emit']>[0]) => { calls.push('emit'); return log.emit(i); },
            applyFriendship: (id: string, a: string, b: string) => { calls.push(`aff:${id}:${a}:${b}`); },
            addMood: (id: string, d: number) => { calls.push(`mood:${id}:${d}`); },
        };
        const r = commitStory(plan(), deps);
        assert.equals('emit,aff:life_auto_quarrel:a-1:b-2,mood:a-1:2,mood:b-2:-1', calls.join(','));
        assert.isTrue(r.friendshipApplied);
        calls.length = 0;
        const r2 = commitStory(plan({ affinityActionId: null }), deps);
        assert.equals('emit,mood:a-1:2,mood:b-2:-1', calls.join(','));
        assert.isFalse(r2.friendshipApplied);
    });

    suite.test('宿敵吵架：規則引擎給的好感動作是 null，結算不扣', () => {
        const rules = normalizeLifeStoryRules(rulesJson);
        const actors: StoryActor[] = ['a-1', 'b-2'].map((id) => ({ id, personality: 'Brave', mood: -40, needs: { hunger: 90, sleep: 90, fun: 90, social: 5 }, sceneId: 'mkt_tavern', busy: false }));
        const ctx = { actors, affinityOf: () => -60, openScenes: ['mkt_tavern', 'mkt_street', 'mkt_teahouse', 'mkt_grocery', 'mkt_inn', 'mkt_bath'], season: 1, slotSeq: 1, atSec: 100, pairBlocked: () => false, actorBlocked: () => false };
        let seed = 1;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        let fights = 0;
        for (let i = 0; i < 400; i++) {
            const pl = planLifeStory(i % 2 ? 'big' : 'small', ctx, new LifeHappeningLog(), rules, rnd);
            if (pl && (pl.input.kind === 'quarrel' || pl.input.kind === 'brawl')) {
                fights++;
                assert.equals(null, pl.affinityActionId, '宿敵不扣好感');
            }
        }
        assert.isTrue(fights > 0, '測試要真的遇到吵架');
    });

    suite.test('店沒開不去：規則引擎只在開著的場景挑地點', () => {
        const rules = normalizeLifeStoryRules(rulesJson);
        const actors: StoryActor[] = ['a-1', 'b-2'].map((id) => ({ id, personality: 'Loyal', mood: 0, needs: { hunger: 5, sleep: 5, fun: 5, social: 5 }, sceneId: 'mkt_street', busy: false }));
        let seed = 7;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (let i = 0; i < 300; i++) {
            const pl = planLifeStory('small', { actors, affinityOf: () => 0, openScenes: ['mkt_street'], season: 1, slotSeq: 1, atSec: 100, pairBlocked: () => false, actorBlocked: () => false }, new LifeHappeningLog(), rules, rnd);
            if (pl) assert.equals(null, pl.moveTo, '只有街道開著時不會有人要去別家店');
        }
    });

    suite.test('圖示與「為什麼」尾碼', () => {
        for (const code of LIFE_WHY_CODES) assert.isTrue(!!emoteOfWhyIcon(whyOf(code)!.icon), code);
        assert.equals(0, whyVariant(2));
        assert.equals(1, whyVariant(3));
    });

    // ─── 存檔接續（上次吵架→和好／記仇；只用最近 2 季；不重放存檔的好感） ───

    const rulesFile = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/data/life-story-rules.json'), 'utf8'));
    const RULES = normalizeLifeStoryRules(rulesFile);
    const seeded = (seed: number): (() => number) => {
        let x = seed >>> 0;
        return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
    };
    const sa = (id: string): StoryActor => ({
        id, personality: 'Loyal', mood: 0, needs: { hunger: 90, sleep: 90, fun: 90, social: 90 }, sceneId: 'mkt_street', busy: false,
    });
    const ctxOf = (actors: StoryActor[], season: number): StoryContext => ({
        actors, affinityOf: () => 0, openScenes: ['mkt_street', 'mkt_teahouse'], season, slotSeq: 1, atSec: 100,
        pairBlocked: () => false, actorBlocked: () => false,
    });
    const hp = (over: Partial<LifeHappening> & { actorId: string; targetId: string | null }): LifeHappening => ({
        id: 'h1', kind: 'quarrel', weight: 'small', outcome: 'fail', sceneId: 'mkt_street', season: 5, slotSeq: 1, atSec: 10,
        causeId: null, reason: 'relation.rival', effects: {}, extra: {}, ...over,
    });

    suite.test('存檔接續：上次吵架後，這次能接「和好」；plan 沒有前因、「為什麼」是上次…', () => {
        const mem = { actorId: 'zhang-fei', targetId: 'guan-yu', kind: 'quarrel' as const, outcome: 'fail' as const, season: 5 };
        const plan = planCarriedStory(ctxOf([sa('zhang-fei'), sa('guan-yu')], 6), new LifeHappeningLog(), [mem], RULES, () => 0.1);
        assert.isTrue(plan !== null);
        assert.equals('reconcile_after_quarrel', plan!.ruleId);
        assert.equals(null, plan!.input.causeId);
        assert.equals(CARRIED_REASON, plan!.input.reason);
        assert.equals('guan-yu', plan!.input.actorId);
        assert.equals('zhang-fei', plan!.input.targetId);
        assert.equals('life_auto_reconcile', plan!.affinityActionId);
    });

    suite.test('存檔接續：和好不成就記仇；記仇不套好感', () => {
        const noRecon = { ...RULES, rules: RULES.rules.map((r) => (r.id === 'reconcile_after_quarrel' ? { ...r, chance: 0 } : r)) };
        const mem = { actorId: 'zhang-fei', targetId: 'guan-yu', kind: 'quarrel' as const, outcome: 'fail' as const, season: 5 };
        const plan = planCarriedStory(ctxOf([sa('zhang-fei'), sa('guan-yu')], 6), new LifeHappeningLog(), [mem], noRecon, () => 0.1);
        assert.isTrue(plan !== null);
        assert.equals(CARRIED_GRUDGE_RULE_ID, plan!.ruleId);
        assert.equals(null, plan!.affinityActionId);
        assert.equals(CARRIED_REASON, plan!.input.reason);
        assert.equals(0, commitTimesFor(plan!));
    });

    suite.test('存檔接續：只用最近 2 季內的事；超過或未來的季不接', () => {
        const mem = { actorId: 'zhang-fei', targetId: 'guan-yu', kind: 'quarrel' as const, outcome: 'fail' as const, season: 5 };
        const log = new LifeHappeningLog();
        const actors = [sa('zhang-fei'), sa('guan-yu')];
        assert.isTrue(planCarriedStory(ctxOf(actors, 7), log, [mem], RULES, () => 0.1) !== null, '相差 2 季：邊界內，要接');
        assert.isTrue(planCarriedStory(ctxOf(actors, 8), log, [mem], RULES, () => 0.1) === null, '相差 3 季：超過 2 季，不接');
        assert.isTrue(planCarriedStory(ctxOf(actors, 4), log, [mem], RULES, () => 0.1) === null, '未來季不接');
    });

    suite.test('存檔接續：最近一件已是和好就不再接吵架；雙方忙碌不接', () => {
        const log = new LifeHappeningLog();
        const events = [
            { kind: 'reconcile' as const, outcome: 'success' as const, season: 6, actorIsFirst: true, ruleId: 'r' },
            { kind: 'quarrel' as const, outcome: 'fail' as const, season: 5, actorIsFirst: true, ruleId: 'r' },
        ];
        const mems = carriedMemoriesOf(() => events, ['zhang-fei', 'guan-yu']);
        assert.equals('reconcile', mems[0].kind);
        assert.isTrue(planCarriedStory(ctxOf([sa('zhang-fei'), sa('guan-yu')], 6), log, mems, RULES, () => 0.1) === null);
        const busy = { ...sa('guan-yu'), busy: true };
        const mem = { actorId: 'zhang-fei', targetId: 'guan-yu', kind: 'quarrel' as const, outcome: 'fail' as const, season: 5 };
        assert.isTrue(planCarriedStory(ctxOf([sa('zhang-fei'), busy], 6), log, [mem], RULES, () => 0.1) === null);
    });

    suite.test('存檔接續：沒有存檔事件時與原本規則引擎結果完全相同（舊存檔）', () => {
        const log = new LifeHappeningLog();
        const ctx = ctxOf([sa('zhang-fei'), sa('guan-yu'), sa('liu-bei')], 6);
        for (let seed = 1; seed <= 20; seed++) {
            const a = planLifeStoryWithCarried('small', ctx, log, RULES, seeded(seed), []);
            const b = planLifeStory('small', ctx, log, RULES, seeded(seed));
            assert.equals(JSON.stringify(b), JSON.stringify(a));
        }
    });

    suite.test('重進場後接續：存讀來回後，上次吵架仍能接續', () => {
        const rec = recordLifeStory(emptyLifeStory(), hp({ actorId: 'zhang-fei', targetId: 'guan-yu', season: 5 }));
        const back = normalizeLifeStory(JSON.parse(JSON.stringify(rec)));
        const mems = carriedMemoriesOf((a, b) => lastPairEvents(back, a, b), ['guan-yu', 'zhang-fei', 'liu-bei']);
        assert.equals(1, mems.length);
        assert.equals('zhang-fei', mems[0].actorId);
        const plan = planLifeStoryWithCarried('small', ctxOf([sa('zhang-fei'), sa('guan-yu')], 6), new LifeHappeningLog(), RULES, () => 0.1, mems);
        assert.isTrue(plan !== null && plan.input.reason === CARRIED_REASON);
    });

    suite.test('生活層 id 與正式 id：寫入與讀取經同一對照，存進去再讀回是同一對', () => {
        const map = { 'zhang_life': 'zhang-fei', 'guan_life': 'guan-yu' };
        const h = hp({ actorId: 'zhang_life', targetId: 'guan_life', season: 3 });
        const real = { ...h, actorId: storyRealId(map, h.actorId), targetId: storyRealId(map, h.targetId!) };
        const st = recordLifeStory(emptyLifeStory(), real);
        assert.equals('zhang-fei', real.actorId);
        const byReal = lastPairEvents(st, 'zhang-fei', 'guan-yu');
        const byLife = lastPairEvents(st, storyRealId(map, 'zhang_life'), storyRealId(map, 'guan_life'));
        assert.equals(1, byReal.length);
        assert.equals(JSON.stringify(byReal), JSON.stringify(byLife));
        assert.isFalse(byReal[0].actorIsFirst, 'guan-yu 排在前，張飛（actor）不是第一位');
        assert.equals('zhang-fei', storyRealId(map, 'zhang-fei'), '正式 id 原樣');
    });

    suite.test('不重複加好感：存檔的吵架不會被重放；接續的和好只在它自己結算時套一次', () => {
        const mem = { actorId: 'zhang-fei', targetId: 'guan-yu', kind: 'quarrel' as const, outcome: 'fail' as const, season: 5 };
        const plan = planCarriedStory(ctxOf([sa('zhang-fei'), sa('guan-yu')], 6), new LifeHappeningLog(), [mem], RULES, () => 0.1);
        assert.isTrue(plan !== null);
        assert.equals(1, commitTimesFor(plan!));
        assert.equals(undefined, plan!.input.effects, '計畫裡不帶存檔事件的效果');
    });

    suite.test('大事走 planLifeStoryWithCarried 時不接存檔（只接小事）', () => {
        const mem = { actorId: 'zhang-fei', targetId: 'guan-yu', kind: 'quarrel' as const, outcome: 'fail' as const, season: 5 };
        const log = new LifeHappeningLog();
        const ctx = ctxOf([sa('zhang-fei'), sa('guan-yu')], 6);
        const big = planLifeStoryWithCarried('big', ctx, log, RULES, seeded(3), [mem]);
        const bigPlain = planLifeStory('big', ctx, log, RULES, seeded(3));
        assert.equals(JSON.stringify(bigPlain), JSON.stringify(big));
    });

    return suite;
}

/** 結算一次，回傳好感被套的次數（不含 emit）：用來確認存檔的吵架不會再套一次 */
function commitTimesFor(plan: StoryPlan): number {
    let n = 0;
    commitStory(plan, {
        emit: (input) => ({ ...input, id: 'x', causeId: null, effects: {}, extra: {} }) as LifeHappening,
        applyFriendship: () => { n++; },
        addMood: () => undefined,
    });
    return n;
}
