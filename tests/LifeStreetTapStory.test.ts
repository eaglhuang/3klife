/**
 * LifeStreetTapStory.test.ts — 首訪找人階段點小人只記找到；其他時候開環形選單（原型呼叫，假 this）
 * 鎖住：舊劇情頁已刪：searching 不開任何頁；目標會存檔；非 searching 開環形選單。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';
import { StreetFirstVisit } from '../assets/scripts/ui/life/StreetFirstVisit';
import { openStreetFirstVisit, resetStreetFirstVisitMemory } from '../assets/scripts/ui/life/StreetEntry';

type Fake = Record<string, any>;

/** 假的場景 this：只放 onPersonTapped 會碰到的欄位，其餘方法記錄呼叫 */
function fakeScene(visit: StreetFirstVisit): { self: Fake; calls: string[] } {
    const calls: string[] = [];
    const self: Fake = Object.create(LifeProtoScene.prototype);
    self.opts = { visit };
    self.cfg = { names: {} };
    self.greeting = Object.create(null); // 打招呼狀態（點人停步轉身），這裡只驗流程
    self.anim = { setFacing: () => undefined, play: () => undefined };
    self.t = (k: string) => k;
    self.hud = { showLine: () => undefined, refresh: () => undefined, showComplete: () => undefined };
    self.flashActor = () => { calls.push('flash'); };
    self.openRing = (a: { id: string }) => { calls.push(`ring:${a.id}`); return false; };
    self.showStoryWhy = () => undefined;
    self.social = null;
    // 打招呼（greetActor）另有自己的測試；這裡只要它不出錯、不影響開劇情頁的斷言
    self.greetActor = () => undefined;
    self.streetActs = { stopActor: () => undefined }; // 互動播放器另有自己的測試
    self.onVisitCompleted = () => { calls.push('done'); };
    return { self, calls };
}

const actor = (id: string) => ({ id, view: { root: { active: true } }, walker: { x: 0, y: 0 } });

const searchingVisit = (): StreetFirstVisit => new StreetFirstVisit(undefined, {
    phase: 'searching', guideId: 'g', targetIds: ['t1', 't2', 't3'], foundIds: [],
});

export function createLifeStreetTapStorySuite(): TestSuite {
    const suite = new TestSuite('LifeStreetTapStory (首訪找人點小人開劇情)');
    const tap = (self: Fake, a: { id: string }) => (LifeProtoScene.prototype as unknown as Fake).onPersonTapped.call(self, a);

    suite.test('searching：點非目標的人不算找到、不閃，照常開環形選單', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit);
        tap(self, actor('x'));
        assert.equals('ring:x', calls.join(','), '非目標照常開環形選單（見 LifeRingWhileSearching）');
        assert.equals(0, visit.state.foundIds.length);
    });

    suite.test('searching：點目標會找到、閃、存檔', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit);
        tap(self, actor('t1'));
        assert.equals('flash', calls.join(','));
        assert.isTrue(visit.state.foundIds.includes('t1'));
        const saved = openStreetFirstVisit();
        assert.isTrue(saved.state.foundIds.includes('t1'), '目標應已存檔');
    });

    suite.test('searching：點已找過的目標不重複閃', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit);
        tap(self, actor('t1'));
        calls.length = 0;
        tap(self, actor('t1'));
        assert.isFalse(calls.includes('flash'), '已找過的目標不重閃');
    });

    suite.test('searching：找齊最後一位時呼叫完成處理', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit);
        tap(self, actor('t1'));
        tap(self, actor('t2'));
        calls.length = 0;
        tap(self, actor('t3'));
        assert.isTrue(calls.includes('done'), '找齊應呼叫完成處理');
        assert.equals('done', visit.phase);
    });

    suite.test('非 searching（已完成）：開環形選單，不閃、不找', () => {
        resetStreetFirstVisitMemory();
        const visit = new StreetFirstVisit(undefined, { phase: 'done', guideId: 'g', targetIds: ['t1'], foundIds: ['t1'] });
        const { self, calls } = fakeScene(visit);
        self.firstGuide = null;
        tap(self, actor('t1'));
        assert.equals('ring:t1', calls.join(','));
    });

    suite.test('點人打招呼不搬動他（實拍：點在右緣，人跳走、選單留在原處）', () => {
        const self: Fake = Object.create(LifeProtoScene.prototype);
        self.greeting = Object.create(null);
        self.anim = { setFacing: () => undefined, play: () => undefined };
        self.sayGreet = () => undefined;
        self.settleActor = (x: { walker: { x: number } }) => { x.walker.x = 524; }; // 太擠時舊流程會挪人
        const a = { id: 'a', walker: { x: 754, y: 0 }, dir: 1, clip: 'idle' };
        (LifeProtoScene.prototype as unknown as Fake).greetActor.call(self, a, 700);
        assert.equals(754, a.walker.x);
    });

    return suite;
}
