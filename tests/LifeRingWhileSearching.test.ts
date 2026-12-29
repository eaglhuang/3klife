/**
 * LifeRingWhileSearching.test.ts — 首訪找人階段：非目標與已找到的人也能打招呼、開環形選單（原型呼叫，假 this）
 * 鎖住：未找到的目標仍只走找人分支（閃、不開選單）；非目標先出 not_target 提示再打招呼＋開選單；已找到者打招呼＋開選單、不重閃。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';
import { StreetFirstVisit } from '../assets/scripts/ui/life/StreetFirstVisit';
import { resetStreetFirstVisitMemory } from '../assets/scripts/ui/life/StreetEntry';
import { createLocalRingDialogue } from '../assets/scripts/ui/life/cocos/LifeRingData';
import { Node } from 'cc';

type Fake = Record<string, any>;

/** 假的場景 this：只放 onPersonTapped 會碰到的欄位；提示、打招呼、開選單都記錄呼叫 */
function fakeScene(visit: StreetFirstVisit): { self: Fake; calls: string[] } {
    const calls: string[] = [];
    const self: Fake = Object.create(LifeProtoScene.prototype);
    self.opts = { visit };
    self.cfg = { names: {} };
    self.t = (k: string) => k;
    self.hud = {
        showLine: (s: string) => { calls.push(`line:${s}`); },
        refresh: () => undefined,
        showComplete: () => undefined,
    };
    self.flashActor = () => { calls.push('flash'); };
    self.greetActor = (a: { id: string }) => { calls.push(`greet:${a.id}`); };
    self.openRing = (a: { id: string }) => { calls.push(`ring:${a.id}`); return false; };
    self.showStoryWhy = () => undefined;
    self.social = null;
    self.firstGuide = null;
    self.streetActs = { stopActor: () => undefined };
    self.onVisitCompleted = () => { calls.push('done'); };
    return { self, calls };
}

const actor = (id: string) => ({ id, view: { root: { active: true } }, walker: { x: 0, y: 0 } });

const searchingVisit = (foundIds: string[] = []): StreetFirstVisit => new StreetFirstVisit(undefined, {
    phase: 'searching', guideId: 'g', targetIds: ['t1', 't2', 't3'], foundIds,
});

/**
 * 真的跑 openRing（不 stub openRing、不 stub 送禮過濾）：
 * 只把畫面／服務相依的私有小工具換成空殼；選單渲染（cc 節點）以 LifeRingMenu 匯出的 openLifeRingMenu 替身接住，
 * 替身記下真正送進來的 actions。過濾在 openRing 裡、餵給選單之前，所以測的是真的過濾程式。
 */
type MenuCall = { actions: readonly string[] };

function realRingScene(visit: StreetFirstVisit | undefined): Fake {
    const self: Fake = Object.create(LifeProtoScene.prototype);
    self.opts = visit ? { visit } : {};
    self.node = new Node('StreetRoot');
    self.w = 750;
    self.h = 1334;
    self.ring = null;
    self.ringZoom = { t: 0, x: 0, y: 0 };
    self.ringTalk = createLocalRingDialogue(() => '');
    self.actors = [];
    self.storyHold = {};
    self.practiceSceneId = 'mkt_street'; // 與 LifeProtoScene 的 STREET_SCENE_ID 相同：在街上才開得了選單
    self.panX = 0;
    self.camY = 0;
    self.built = false;
    self.layoutSlotSkip = () => undefined;
    self.realIdOfActor = (id: string) => id;
    self.courtship = () => ({ status: 'none' });
    self.camK = () => 1;
    self.hideRingBubbles = () => undefined;
    self.restoreRingBubbles = () => undefined;
    self.resetRingZoom = () => undefined;
    self.ringKeepOut = () => [];
    self.ringKeepOutHeads = () => [];
    self.ringFigure = (a: { id: string }) => ({ id: a.id, node: { position: { x: 0, y: 0 }, parent: null }, headY: 0, headR: 10 });
    return self;
}

/** 替換選單渲染器，記下送進來的 actions；回傳記錄與還原函式 */
function spyRingMenu(): { calls: MenuCall[]; restore: () => void } {
    const mod = require('../assets/scripts/ui/life/cocos/LifeRingMenu') as Fake;
    const original = mod.openLifeRingMenu;
    const calls: MenuCall[] = [];
    mod.openLifeRingMenu = (o: { actions: readonly string[] }) => {
        calls.push({ actions: [...o.actions] });
        return { root: new Node('LifeRingMenu'), close: () => undefined };
    };
    return { calls, restore: () => { mod.openLifeRingMenu = original; } };
}

const bareActor = (id: string) => ({ id, view: { root: { active: true, setPosition: () => undefined } }, walker: { x: 0, y: 0 } });

export function createLifeRingWhileSearchingSuite(): TestSuite {
    const suite = new TestSuite('LifeRingWhileSearching (首訪找人階段非目標與已找到者也開選單)');
    const tap = (self: Fake, a: { id: string }) => (LifeProtoScene.prototype as unknown as Fake).onPersonTapped.call(self, a);

    suite.test('searching：非目標先出 not_target 提示，再打招呼、開選單，且不算找到、不閃', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit);
        tap(self, actor('x'));
        assert.equals(
            'line:life.street_first.not_target,greet:x,ring:x',
            calls.join(','),
            '非目標：提示、打招呼、開選單依序',
        );
        assert.equals(0, visit.state.foundIds.length, '非目標不記為找到');
    });

    suite.test('searching：未找到的目標仍走找人分支（閃、記找到），不打招呼、不開選單', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit);
        tap(self, actor('t1'));
        assert.isTrue(calls.includes('flash'), '找到要閃');
        assert.isTrue(visit.state.foundIds.includes('t1'), '目標記為找到');
        assert.isFalse(calls.some((c) => c.startsWith('greet:') || c.startsWith('ring:')), '找人分支不開選單');
    });

    suite.test('searching：已找到的目標打招呼、開選單，不重閃、不再出提示', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit(['t1']);
        const { self, calls } = fakeScene(visit);
        tap(self, actor('t1'));
        assert.equals('greet:t1,ring:t1', calls.join(','), '已找到者：打招呼＋開選單');
        assert.isFalse(calls.includes('flash'), '不重閃');
    });

    suite.test('真實 openRing：找人中的選單沒有送禮，其他動作照常', () => {
        resetStreetFirstVisitMemory();
        const spy = spyRingMenu();
        try {
            const self = realRingScene(searchingVisit());
            const opened = (LifeProtoScene.prototype as unknown as Fake).openRing.call(self, bareActor('x'));
            assert.isTrue(opened, '選單要真的開出來');
            assert.equals(1, spy.calls.length, '選單只開一次');
            const actions = spy.calls[0].actions;
            assert.isFalse(actions.includes('gift'), '找人中不放送禮');
            assert.isTrue(actions.includes('talk') && actions.includes('greet'), '其他格照常');
        } finally { spy.restore(); }
    });

    suite.test('真實 openRing：完成後（done）與非首訪的選單有送禮', () => {
        resetStreetFirstVisitMemory();
        const spy = spyRingMenu();
        try {
            const done = new StreetFirstVisit(undefined, { phase: 'done', guideId: 'g', targetIds: ['t1'], foundIds: ['t1'] });
            const open = (LifeProtoScene.prototype as unknown as Fake).openRing;
            assert.isTrue(open.call(realRingScene(done), bareActor('x')), 'done 要開選單');
            assert.isTrue(open.call(realRingScene(undefined), bareActor('x')), '非首訪要開選單');
            assert.equals(2, spy.calls.length, '兩次都開');
            assert.isTrue(spy.calls[0].actions.includes('gift'), 'done 有送禮');
            assert.isTrue(spy.calls[1].actions.includes('gift'), '非首訪有送禮');
        } finally { spy.restore(); }
    });

    return suite;
}
