/**
 * LifeGiftHiddenWhileSearching.test.ts — 大街找人階段（phase==='searching'）不顯示送禮入口
 * 鎖住：店內頭像環（LifeRadialMenuHost）與人物檔案（LifeProfilePage）在找人中沒有送禮；非找人時照常有。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeRadialMenuHost } from '../assets/scripts/ui/life/cocos/LifeRadialMenuHost';
import { LifeVenueCardHost } from '../assets/scripts/ui/life/cocos/LifeVenueCardHost';
import { LifeProfilePage } from '../assets/scripts/ui/life/cocos/LifeProfilePage';
import { LifeCityMapPanel } from '../assets/scripts/ui/life/cocos/LifeCityMapPanel';
import { Node, UITransform } from 'cc';

type Fake = Record<string, any>;

/** 把 openGift 換成記錄器；跑完還原 */
function withOpenGiftSpy(run: (calls: string[]) => void): void {
    const proto = LifeRadialMenuHost.prototype as unknown as Fake;
    const original = proto.openGift;
    const calls: string[] = [];
    proto.openGift = () => { calls.push('gift'); };
    try { run(calls); } finally { proto.openGift = original; }
}

function radialHost(giftHidden?: () => boolean): LifeRadialMenuHost {
    return new LifeRadialMenuHost({
        parent: new Node('Parent'),
        t: (key: string) => key,
        realIdOf: (id: string) => id,
        onChat: () => undefined,
        perform: () => undefined,
        say: () => undefined,
        giftHidden,
    } as unknown as ConstructorParameters<typeof LifeRadialMenuHost>[0]);
}

/**
 * 假的人物檔案 this：把所有繪圖相關方法換成空函式（只留 render 本身），pill 記下每顆按鈕的名字與位置。
 * render 真的跑，所以送禮鈕有沒有出現是真的過 render 的判斷。
 */
function renderProfile(giftHidden: boolean): Array<{ name: string; x: number; w: number }> {
    const proto = LifeProfilePage.prototype as unknown as Fake;
    const self: Fake = Object.create(proto);
    const seen = new Set<string>(['render', 'constructor']);
    for (let p: Fake | null = proto; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
        for (const k of Object.getOwnPropertyNames(p)) {
            if (seen.has(k)) continue;
            seen.add(k);
            const d = Object.getOwnPropertyDescriptor(p, k)!;
            if (typeof d.value === 'function') self[k] = () => undefined;
        }
    }
    const pills: Array<{ name: string; x: number; w: number }> = [];
    self.pill = (name: string, _title: string, x: number, _y: number, w: number) => { pills.push({ name, x, w }); };
    Object.defineProperty(self, 'colW', { value: 600, configurable: true });
    self.w = 750;
    self.h = 1334;
    self.root = new Node('Page');
    Object.defineProperty(self.root, 'isValid', { value: true, configurable: true });
    (self.root as unknown as Fake).addChild = () => undefined; // newUiNode 掛子節點用
    self.picked = -1;
    self.whyOpen = false;
    self.allEvents = false;
    self.said = '';
    self.me = '';
    self.host = {
        t: (key: string) => key,
        data: () => ({
            realId: 'x', name: 'X', moodKey: null, moodZh: '', place: null, awayText: '', figure: null,
            daily: null, timeline: [], timelineNeed: null, events: [], eventsNeed: null,
            best: null, bestNeed: null, worst: null, worstNeed: null,
        }),
        thought: () => undefined,
        find: () => undefined,
        giftHidden: () => giftHidden,
        openOther: () => undefined,
        onClose: () => undefined,
    };
    // 測試樁的 UITransform 沒有 setAnchorPoint；只在這個案例內補上，跑完還原
    const uiProto = UITransform.prototype as unknown as Fake;
    const hadAnchor = typeof uiProto.setAnchorPoint === 'function';
    if (!hadAnchor) uiProto.setAnchorPoint = function setAnchorPoint(): void { /* 測試樁：不需要錨點 */ };
    try {
        (proto.render as (this: Fake) => void).call(self);
    } finally {
        if (!hadAnchor) delete uiProto.setAnchorPoint;
    }
    return pills;
}

export function createLifeGiftHiddenWhileSearchingSuite(): TestSuite {
    const suite = new TestSuite('LifeGiftHiddenWhileSearching (找人階段不顯示送禮入口)');

    suite.test('店內頭像環：找人中點送禮不開送禮窗', () => {
        withOpenGiftSpy((calls) => {
            const h = radialHost(() => true);
            h.targetId = 'x';
            h.pick('gift');
            assert.equals(0, calls.length, '找人中不開送禮窗');
        });
    });

    suite.test('店內頭像環：非找人時點送禮照常開送禮窗', () => {
        withOpenGiftSpy((calls) => {
            const h = radialHost(() => false);
            h.targetId = 'x';
            h.pick('gift');
            assert.equals(1, calls.length, '非找人照常開');
        });
    });

    suite.test('店內頭像環：giftHidden 原樣轉給圓形選單的相依', () => {
        const card = new LifeVenueCardHost({
            parent: new Node('Parent'),
            tr: (key: string) => key,
            realIdOf: (id: string) => id,
            perform: () => undefined,
            say: () => undefined,
            openStory: () => undefined,
            storyOpen: () => false,
            giftHidden: () => true,
        } as unknown as ConstructorParameters<typeof LifeVenueCardHost>[0]);
        const radial = (card as unknown as Fake).radial as Fake;
        assert.isTrue(typeof radial.o.giftHidden === 'function' && radial.o.giftHidden() === true, '店內頭像環要收到找人旗標');
    });

    suite.test('城市地圖環形選單：找人中不放送禮（layer.giftHidden 轉給選單）', () => {
        const map = new Node('Map') as unknown as Fake;
        map.addChild = () => undefined; // newUiNode 掛子節點用（同人物檔案案例）
        const fake: Fake = { node: map, w: 750, h: 1334 };
        const layer: Fake = { t: (key: string) => key, realIdOf: (id: string) => id, chat: () => false, giftHidden: () => true };
        // 測試樁的 UITransform 沒有 setAnchorPoint；只在這個案例內補上，跑完還原（同人物檔案案例）
        // 同上：測試樁的 Node 沒有 setPosition；只在這個案例內補上，跑完還原
        const uiProto = UITransform.prototype as unknown as Fake;
        const nodeProto = Node.prototype as unknown as Fake;
        const hadAnchor = typeof uiProto.setAnchorPoint === 'function';
        const hadPos = typeof nodeProto.setPosition === 'function';
        if (!hadAnchor) uiProto.setAnchorPoint = function setAnchorPoint(): void { /* 測試樁：不需要錨點 */ };
        if (!hadPos) nodeProto.setPosition = function setPosition(): void { /* 測試樁：不需要座標 */ };
        try {
            const radial = (LifeCityMapPanel.prototype as unknown as Fake).buildRadial.call(fake, layer) as Fake;
            assert.isTrue(typeof radial.o.giftHidden === 'function' && radial.o.giftHidden() === true, '城市地圖環要收到找人旗標');
        } finally {
            if (!hadAnchor) delete uiProto.setAnchorPoint;
            if (!hadPos) delete nodeProto.setPosition;
        }
    });

    suite.test('人物檔案：找人中沒有送禮鈕，找人鈕佔滿整列', () => {
        const pills = renderProfile(true);
        assert.isFalse(pills.some((p) => p.name === 'Gift'), '找人中不顯示送禮');
        const find = pills.find((p) => p.name === 'Find');
        assert.isTrue(!!find, '找人鈕還在');
        assert.equals(-300, find!.x, '找人鈕從左緣開始');
        assert.equals(600, find!.w, '找人鈕佔滿整列');
    });

    suite.test('人物檔案：非找人時送禮鈕照常在左、找人鈕在右', () => {
        const pills = renderProfile(false);
        const gift = pills.find((p) => p.name === 'Gift');
        const find = pills.find((p) => p.name === 'Find');
        assert.isTrue(!!gift, '非找人有送禮鈕');
        assert.isTrue(!!find, '非找人有找人鈕');
        assert.isTrue(find!.x > gift!.x, '找人鈕在送禮鈕右邊');
    });

    return suite;
}
