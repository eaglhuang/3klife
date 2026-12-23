/**
 * LifeStoryPairSocial.test.ts — 大街／店內武將相遇的三種小互動（打招呼、鬥嘴、一起吃飯）依好感分選；
 * 好感代號在權重表、每季每對上限 2 次；台詞沿用既有句庫（lineRule）；店內也能演。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { LifeHappeningLog } from '../assets/scripts/core/life/LifeHappening';
import { normalizeLifeStoryRules, planLifeStory } from '../assets/scripts/core/life/LifeStoryPlanner';
import type { LifeStoryRules, StoryActor, StoryContext } from '../assets/scripts/core/life/LifeStoryPlanner';
import { LIFE_STORY_LINES_ZH } from '../assets/scripts/ui/life/cocos/LifeStoryLinesZh';

const ROOT = path.resolve(__dirname, '..');
const RULES_FILE = path.join(ROOT, 'assets/resources/data/life-story-rules.json');
const WEIGHTS_FILE = path.join(ROOT, 'assets/resources/data/friendship-action-weights.json');

function allRules(): LifeStoryRules {
    return normalizeLifeStoryRules(JSON.parse(fs.readFileSync(RULES_FILE, 'utf8')));
}

function onlyRule(id: string): LifeStoryRules {
    const r = allRules();
    return { rules: r.rules.filter((x) => x.id === id) };
}

function actor(id: string, sceneId: string): StoryActor {
    return {
        id,
        personality: 'Loyal',
        mood: 0,
        needs: { hunger: 100, sleep: 100, fun: 100, social: 100 },
        sceneId,
        busy: false,
    };
}

function ctxOf(actors: StoryActor[], aff: number, open: string[]): StoryContext {
    return {
        actors,
        affinityOf: () => aff,
        openScenes: open,
        season: 3,
        slotSeq: 0,
        atSec: 100,
        pairBlocked: () => false,
        actorBlocked: () => false,
    };
}

/** 固定亂數：每次都取 0 → 第一個候選、第一種結果、第一句台詞 */
const ZERO = (): number => 0;

export function createLifeStoryPairSocialSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryPairSocial (大街店內相遇三種小互動)');

    suite.test('權重表：三個好感代號存在，每季每對最多 2 次，分數為 +1／+2／-1', () => {
        const raw = JSON.parse(fs.readFileSync(WEIGHTS_FILE, 'utf8')) as { actions: Array<{ actionId: string; delta: number; perSeasonCap: number; tag: string }> };
        const by: Record<string, { delta: number; perSeasonCap: number; tag: string }> = {};
        raw.actions.forEach((a) => { by[a.actionId] = a; });
        assert.equals(1, by['life_auto_greet'].delta);
        assert.equals(2, by['life_auto_eat_together'].delta);
        assert.equals(-1, by['life_auto_bicker'].delta);
        assert.equals(2, by['life_auto_greet'].perSeasonCap);
        assert.equals(2, by['life_auto_eat_together'].perSeasonCap);
        assert.equals(2, by['life_auto_bicker'].perSeasonCap);
        assert.equals('life-pair', by['life_auto_greet'].tag);
    });

    suite.test('規則讀取：greet／eat_together 有 lineRule 與好感代號；banter_rival 掛鬥嘴代號', () => {
        const r = allRules();
        const greet = r.rules.find((x) => x.id === 'greet_street')!;
        const eat = r.rules.find((x) => x.id === 'eat_together')!;
        const banter = r.rules.find((x) => x.id === 'banter_rival')!;
        assert.equals('chat_teahouse', greet.lineRule);
        assert.equals('life_auto_greet', greet.affinityAction);
        assert.equals('normal', greet.targetRel);
        assert.equals('eat_tavern', eat.lineRule);
        assert.equals('life_auto_eat_together', eat.affinityAction);
        assert.equals('confidant', eat.targetRel);
        assert.equals('banter', banter.kind);
        assert.equals('life_auto_bicker', banter.affinityAction);
        assert.equals('banter_rival', banter.lineRule);
    });

    suite.test('好感分檔：中間好感只會打招呼；高好感只會一起吃飯；宿敵只會鬥嘴', () => {
        const pair = [actor('a', 'mkt_street'), actor('b', 'mkt_street')];
        const greet = planLifeStory('small', ctxOf(pair, 0, ['mkt_street']), new LifeHappeningLog(), onlyRule('greet_street'), ZERO);
        assert.isTrue(greet !== null);
        assert.equals('life_auto_greet', greet!.affinityActionId);
        assert.equals('b', greet!.input.targetId);
        const eat = planLifeStory('small', ctxOf(pair, 80, ['mkt_tavern']), new LifeHappeningLog(), onlyRule('eat_together'), ZERO);
        assert.isTrue(eat !== null);
        assert.equals('life_auto_eat_together', eat!.affinityActionId);
        assert.equals('mkt_tavern', eat!.input.sceneId);
        const eatNo = planLifeStory('small', ctxOf(pair, 0, ['mkt_tavern']), new LifeHappeningLog(), onlyRule('eat_together'), ZERO);
        assert.equals(null, eatNo, '好感 0 不是高好感，不該一起吃飯');
        const bicker = planLifeStory('small', ctxOf(pair, -30, ['mkt_street']), new LifeHappeningLog(), onlyRule('banter_rival'), ZERO);
        assert.isTrue(bicker !== null);
        assert.equals('life_auto_bicker', bicker!.affinityActionId);
        const greetRival = planLifeStory('small', ctxOf(pair, -30, ['mkt_street']), new LifeHappeningLog(), onlyRule('greet_street'), ZERO);
        assert.equals(null, greetRival, '宿敵不打招呼');
    });

    suite.test('店內也能演：兩人同在開著的店，不需要移動，台詞沿用句庫', () => {
        const pair = [actor('a', 'mkt_tavern'), actor('b', 'mkt_tavern')];
        const eat = planLifeStory('small', ctxOf(pair, 80, ['mkt_tavern']), new LifeHappeningLog(), onlyRule('eat_together'), ZERO);
        assert.isTrue(eat !== null);
        assert.equals('mkt_tavern', eat!.input.sceneId);
        assert.equals(null, eat!.moveTo);
        assert.equals(null, eat!.targetMoveTo);
        assert.equals('eat', eat!.input.kind);
        assert.isTrue(eat!.lineKeys.actor.indexOf('life.story.chat_teahouse.') === -1 && eat!.lineKeys.actor.indexOf('life.story.eat_tavern.actor.') === 0);
        assert.isTrue(LIFE_STORY_LINES_ZH[eat!.lineKeys.actor] !== undefined, '行動者台詞要在句庫');
        const greet = planLifeStory('small', ctxOf(pair, 0, ['mkt_tavern']), new LifeHappeningLog(), onlyRule('greet_street'), ZERO);
        assert.isTrue(greet !== null);
        assert.isTrue(LIFE_STORY_LINES_ZH[greet!.lineKeys.target!] !== undefined, '打招呼的回話要在句庫');
    });

    suite.test('店打烊：兩人都在街上、店關著，一起吃飯不會開店', () => {
        const pair = [actor('a', 'mkt_street'), actor('b', 'mkt_street')];
        const eat = planLifeStory('small', ctxOf(pair, 80, []), new LifeHappeningLog(), onlyRule('eat_together'), ZERO);
        assert.equals(null, eat);
    });

    return suite;
}
