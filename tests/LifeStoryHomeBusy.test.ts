/**
 * LifeStoryHomeBusy.test.ts — 收工回家（home_general）的人不可被劇情事件挑去演（原型呼叫，假 this）
 * 沒擋時：人已站定就算有空，事件會把他走到街上，找人頁卻仍當他在家。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';
import { PILOT_HOME_SCENE } from '../assets/scripts/core/life/LifeRoutinePilot';

type Fake = Record<string, any>;

const actor = (id: string, sceneId: string) => ({ id, sceneId, figure: 'x', arrived: true, view: { root: { active: sceneId !== PILOT_HOME_SCENE, isValid: true } } });

/** 遊戲接給劇情主機的 actors() */
function storyActors(list: ReturnType<typeof actor>[]): { lifeId: string; busy: boolean }[] {
    const self: Fake = Object.create(LifeProtoScene.prototype);
    Object.assign(self, {
        story: null, actors: list, states: [], streetOverflow: new Set<string>(), grabbedActor: null, escortActor: null, insideId: null, social: null,
        realIdOfActor: (id: string) => id, rosterPersonalityOf: () => undefined,
    });
    (LifeProtoScene.prototype as unknown as Fake).buildStoryHost.call(self);
    return self.story.o.actors();
}

export function createLifeStoryHomeBusySuite(): TestSuite {
    const suite = new TestSuite('LifeStoryHomeBusy (回家的人不上劇情)');

    suite.test('收工回家的人是 busy', () => {
        const [home] = storyActors([actor('a', PILOT_HOME_SCENE)]);
        assert.isTrue(home.busy);
    });

    suite.test('大街與店裡的人仍可上劇情', () => {
        const [street, shop] = storyActors([actor('a', 'mkt_street'), actor('b', 'mkt_inn')]);
        assert.isFalse(street.busy);
        assert.isFalse(shop.busy);
    });

    return suite;
}
