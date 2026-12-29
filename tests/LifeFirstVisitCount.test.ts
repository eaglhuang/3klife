/**
 * LifeFirstVisitCount.test.ts — 首訪找人：街上或店裡認出本人都算一次、同一人不重複；HUD 顯示還差幾人與可能地點（原型呼叫，假 this）
 * 鎖住：街上點到目標算找到；店內點到目標也算、且仍開狀態卡；非目標不算；重點不重複；全部找到才完成；地點拿不到顯示「大街上」。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';
import { StreetFirstVisit } from '../assets/scripts/ui/life/StreetFirstVisit';
import { resetStreetFirstVisitMemory } from '../assets/scripts/ui/life/StreetEntry';
import { Node } from 'cc';

type Fake = Record<string, any>;

const actor = (id: string) => ({ id, view: { root: { active: true } }, walker: { x: 0, y: 0 } });

const searchingVisit = (foundIds: string[] = []): StreetFirstVisit => new StreetFirstVisit(undefined, {
    phase: 'searching', guideId: 'g', targetIds: ['t1', 't2', 't3'], foundIds,
});

/** 假的場景 this：街上與店內的點人路徑都只記錄呼叫 */
function fakeScene(visit: StreetFirstVisit, shop: boolean): { self: Fake; calls: string[] } {
    const calls: string[] = [];
    const self: Fake = Object.create(LifeProtoScene.prototype);
    self.opts = { visit };
    self.cfg = { names: {}, venues: ['shop_a'] };
    self.t = (k: string) => k;
    self.tr = (k: string, fallback: string) => fallback;
    self.nameOf = (id: string) => id;
    self.candidateOf = () => null;
    self.hud = {
        showLine: (s: string) => { calls.push(`line:${s}`); },
        refresh: () => { calls.push('hud:refresh'); },
        showComplete: () => { calls.push('hud:complete'); },
    };
    self.actors = [actor('t1'), actor('t2'), actor('t3'), actor('x')];
    self.isShopInterior = () => shop;
    self.flashActor = () => { calls.push('flash'); };
    self.greetActor = (a: { id: string }) => { calls.push(`greet:${a.id}`); };
    self.openRing = (a: { id: string }) => { calls.push(`ring:${a.id}`); return false; };
    self.showStoryWhy = () => undefined;
    self.social = null;
    self.firstGuide = null;
    self.streetActs = { stopActor: () => undefined };
    self.onVisitCompleted = () => { calls.push('done'); };
    self.venueFigures = { hush: () => undefined };
    self.venueCardHost = () => ({ open: (id: string) => { calls.push(`card:${id}`); } });
    self.practiceSceneId = shop ? 'shop_a' : 'mkt_street';
    return { self, calls };
}

const proto = LifeProtoScene.prototype as unknown as Fake;
const streetTap = (self: Fake, id: string) => proto.onPersonTapped.call(self, self.actors.find((a: { id: string }) => a.id === id));
const shopTap = (self: Fake, id: string) => proto.onVenueFigureTap.call(self, id);
const count = (calls: string[], prefix: string) => calls.filter((c) => c.startsWith(prefix)).length;

export function createLifeFirstVisitCountSuite(): TestSuite {
    const suite = new TestSuite('LifeFirstVisitCount (首訪找人：街上或店裡認出都算一次；HUD 顯示還差幾人與地點)');

    suite.test('街上點到目標：算找到一次，同一人再點不重複', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit, false);
        streetTap(self, 't1');
        assert.equals(true, visit.state.foundIds.includes('t1'));
        assert.equals(1, count(calls, 'flash'), '街上找到要閃一下');
        assert.equals(0, count(calls, 'ring:'), '未找到的目標仍不開選單');
        streetTap(self, 't1');
        assert.equals(1, visit.state.foundIds.length, '同一人只算一次');
        assert.equals(1, count(calls, 'flash'), '已找到者不再閃');
    });

    suite.test('店內點到目標：算找到，且仍開狀態卡（不吞掉）、不閃街上的位置', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit, true);
        shopTap(self, 't2');
        assert.equals(true, visit.state.foundIds.includes('t2'), '店內點到目標要算找到');
        assert.equals(1, count(calls, 'card:t2'), '店內點人仍要開狀態卡');
        assert.equals(0, count(calls, 'flash'), '店內不閃街上位置');
    });

    suite.test('店內點到非目標：不算找到，照舊開狀態卡', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit, true);
        shopTap(self, 'x');
        assert.equals(0, visit.state.foundIds.length);
        assert.equals(1, count(calls, 'card:x'));
    });

    suite.test('街上找到後到店裡再點同一人：不重複計數', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self } = fakeScene(visit, true);
        streetTap(self, 't3');
        shopTap(self, 't3');
        assert.equals(1, visit.state.foundIds.filter((id) => id === 't3').length);
    });

    suite.test('三人都在街上與店裡各找到：完成一次，且會刷新 HUD', () => {
        resetStreetFirstVisitMemory();
        const visit = searchingVisit();
        const { self, calls } = fakeScene(visit, false);
        streetTap(self, 't1');
        shopTap(self, 't2');
        streetTap(self, 't3');
        assert.equals(3, visit.state.foundIds.length);
        assert.equals(1, count(calls, 'done'), '完成獎勵流程只跑一次');
        assert.equals(true, count(calls, 'hud:refresh') >= 3, '每次找到都要刷新 HUD');
    });

    suite.test('HUD 地點：在店裡取店名；在大街上或拿不到就顯示「大街上」翻譯鍵的後備字', () => {
        const visit = searchingVisit();
        const { self } = fakeScene(visit, false);
        self.venueChoiceOf = (id: string) => (id === 't1' ? 'shop_a' : id === 't2' ? 'mkt_street' : undefined);
        self.shopNameOf = (venue: string) => `店:${venue}`;
        self.actors = [actor('t1'), actor('t2'), actor('t3')];
        self.actors[2].sceneId = 'mkt_street';
        assert.equals('店:shop_a', proto.firstVisitPlaceOf.call(self, 't1'));
        assert.equals('大街上', proto.firstVisitPlaceOf.call(self, 't2'));
        assert.equals('大街上', proto.firstVisitPlaceOf.call(self, 't3'));
    });

    suite.test('HUD 地點：只給人名與地點，不出現內部場景代號', () => {
        const visit = searchingVisit();
        const { self } = fakeScene(visit, false);
        self.venueChoiceOf = () => 'mkt_street';
        const text: string = proto.firstVisitPlaceOf.call(self, 't1');
        assert.equals(false, /_|mkt|shop/.test(text), '不可顯示內部代號');
    });

    suite.test('HUD 刷新：有 hud 才刷新，傳入名字與地點函式', () => {
        const visit = searchingVisit();
        const { self } = fakeScene(visit, false);
        let arg: unknown[] = [];
        self.hud.refresh = (...a: unknown[]) => { arg = a; };
        self.venueChoiceOf = () => 'mkt_street';
        proto.refreshFirstVisitHud.call(self);
        assert.equals(2, arg.length, 'refresh 要收到名字與地點兩個函式');
        assert.equals('大街上', (arg[1] as (id: string) => string)('t1'));
    });

    suite.test('HUD 版面：直橫屏的進度小標都收在畫面上方 21% 之內（數字見測試輸出）', () => {
        const mod = require('../assets/scripts/ui/life/LifeStreetFigure') as typeof import('../assets/scripts/ui/life/LifeStreetFigure');
        const copy = mod.firstVisitChipCopy('已找到 0/3', ['甲子長名字（茶館）', '乙二字（大街上）', '丙字名字長（藥鋪）'], {
            targets: (j) => `要找：${j}`, remaining: (n) => `還差 ${n} 人`, more: (f, n) => `${f}…等 ${n} 人`,
        });
        for (const [w, h] of [[750, 1334], [1334, 750]]) {
            const L = mod.progressChipLayout(copy.lines, w, h);
            assert.equals(true, L.fits, `${w}x${h} 小標超出 21%`);
        }
    });

    suite.test('店內 HUD 刷新：onSwitched 與時段換算後會刷新', () => {
        const src = require('fs').readFileSync(require('path').resolve(__dirname, '../assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8') as string;
        const n = (src.match(/this\.refreshFirstVisitHud\(\)/g) ?? []).length;
        assert.equals(true, n >= 5, `刷新呼叫點太少：${n}`);
    });

    void Node;
    return suite;
}
