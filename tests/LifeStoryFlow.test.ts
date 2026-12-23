/**
 * LifeStoryFlow.test.ts — 武將自己過日子：演出流程純邏輯（看著才計時、取消不結算、只結算一次、宿敵不扣好感）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    buildStoryActors, commitStory, emoteOfWhyIcon, isStoryWatching, personalityFrom, StoryClock, StoryPerformance, STORY_TIMING, whyVariant,
} from '../assets/scripts/ui/life/LifeStoryFlow';
import type { StoryCue } from '../assets/scripts/ui/life/LifeStoryFlow';
import { LifeHappeningLog } from '../assets/scripts/core/life/LifeHappening';
import { LifeStoryDirector } from '../assets/scripts/core/life/LifeStoryDirector';
import { normalizeLifeStoryRules, planLifeStory } from '../assets/scripts/core/life/LifeStoryPlanner';
import type { StoryActor, StoryPlan } from '../assets/scripts/core/life/LifeStoryPlanner';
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

    return suite;
}
