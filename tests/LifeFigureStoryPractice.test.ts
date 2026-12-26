/**
 * LifeFigureStoryPractice.test.ts — 店內小人劇情頁的店內動作鈕（鐵匠鋪第一顆開練習；無熱區的店兩顆；煮菜不開）
 * 按鈕排法是純函式 figureStoryPlan；熱區查找用原型＋假 this（不建 UxPage）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';
import { figureStoryPlan } from '../assets/scripts/ui/life/cocos/LifeFigureStoryPlan';

type Fake = Record<string, any>;

const HOTSPOTS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-practice-hotspots.json'), 'utf8')).hotspots as { id: string; sceneId: string }[];
const SRC = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');

/** 假 this：只放 figureStorySpot 會碰到的 practiceSpots（與 onPracticeSpot 同形：{ spot }） */
function fakeScene(): Fake {
    const self: Fake = Object.create(LifeProtoScene.prototype);
    self.practiceSpots = HOTSPOTS.map((spot) => ({ spot }));
    return self;
}

function spotFor(venueId: string): string | null {
    const s = (LifeProtoScene.prototype as unknown as Fake).figureStorySpot.call(fakeScene(), venueId);
    return s ? s.id : null;
}

export function createLifeFigureStoryPracticeSuite(): TestSuite {
    const suite = new TestSuite('LifeFigureStoryPractice (店內小人劇情頁店內動作鈕)');

    suite.test('鐵匠鋪：有練習熱區（smithing_anvil），找得到', () => {
        assert.equals('smithing_anvil', spotFor('mkt_smithy') ?? '');
    });

    suite.test('鐵匠鋪（無 canDo）：店內動作鈕放第一顆，加搭話，連同離開共三顆', () => {
        const plan = figureStoryPlan(false, '鍛造・點鐵砧', '做事', '搭話');
        assert.equals('practice,talk', plan.kinds.join(','));
        assert.equals('鍛造・點鐵砧,搭話', plan.labels.join(','));
        assert.equals(3, plan.labels.length + 1, '含離開鈕應為三顆');
    });

    suite.test('無熱區的店（無 canDo）：只剩搭話，連同離開兩顆', () => {
        assert.isTrue(spotFor('mkt_bank') === null, '應為 null');
        const plan = figureStoryPlan(false, null, '做事', '搭話');
        assert.equals('talk', plan.kinds.join(','));
        assert.equals(2, plan.labels.length + 1);
    });

    suite.test('原本有 canDo 的店：維持「做事」在第一顆，不加店內動作鈕', () => {
        const plan = figureStoryPlan(true, '鍛造・點鐵砧', '做事', '搭話');
        assert.equals('do,talk', plan.kinds.join(','));
        assert.equals('做事,搭話', plan.labels.join(','));
    });

    suite.test('煮菜入口不開：酒樓的釀酒烹飪熱區不列為店內動作；豆腐熱區也不列', () => {
        assert.isTrue(spotFor('mkt_tavern') !== 'skill_cooking_brew', '酒樓的釀酒烹飪熱區不列為店內動作');
        const grocery = HOTSPOTS.find((h) => h.id === 'tofu');
        if (grocery) assert.isTrue(spotFor(grocery.sceneId) === null, '應為 null');
        const plan = figureStoryPlan(false, null, '做事', '搭話');
        assert.isFalse(plan.kinds.includes('practice'));
    });

    suite.test('點第一顆（practice）會呼叫 onPracticeSpot（同鐵砧熱區），且只在有 spot 時', () => {
        const branch = /kind === 'practice' && spot\) this\.onPracticeSpot\(spot\);/;
        assert.isTrue(branch.test(SRC), 'openFigureStory 應以 kind 分派，practice 走 onPracticeSpot(spot)');
        assert.isTrue(/const plan = figureStoryPlan\(canDo,/.test(SRC), '按鈕排法應走 figureStoryPlan');
    });

    return suite;
}
