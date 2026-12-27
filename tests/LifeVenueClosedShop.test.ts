/**
 * LifeVenueClosedShop.test.ts — 打烊的店：進不去、有提示、不補人、店內跨時段回大街、大街不空（原型呼叫，假 this）
 * 時段編號：openSlots 與 slotOfSeq 同為 1～7（1 晨、6 夜、7 深夜）；場景 switchTo 不看時段。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';
import { isShopOpenAt } from '../assets/scripts/ui/life/LifeVenueFill';
import { STREET_FILL_LANDSCAPE_TARGET, streetFillIds } from '../assets/scripts/ui/life/StreetVisitorPool';

type Fake = Record<string, any>;

const ROOT = path.join(__dirname, '..');
const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', rel), 'utf8'));
const scenesData = read('life-scenes.json');
const lifeData = { scenes: scenesData } as never;
const venues: string[] = read('life-proto-street.json').venues;
const CLOSED_KEY = 'life.pickplace.closed';

/** slotSeq：時段 1～7 對應的序號 */
const seqOf = (slot: number) => slot - 1;

function fakeScene(slotSeq: number): { self: Fake; calls: Record<string, unknown[]> } {
    const calls: Record<string, unknown[]> = {};
    const spy = (name: string, ret?: unknown) => (...args: unknown[]) => { (calls[name] = calls[name] ?? []).push(args); return ret; };
    const self: Fake = Object.create(LifeProtoScene.prototype);
    self.lifeData = lifeData;
    self.cfg = { venues };
    self.slotSeq = slotSeq;
    self.t = (k: string) => k;
    self.sceneLineLabel = { string: '', node: { active: false } };
    self.sceneLineBg = { active: false };
    self.sceneLineLeft = 0;
    self.grab = { phase: 'idle' };
    self.panMoved = 0;
    self.rosterBypass = false;
    self.node = { getChildByName: () => null };
    self.talk = null;
    self.marriagePage = null;
    self.streetChat = null;
    self.weddingGuest = null;
    self.streetEncounter = null;
    self.social = null;
    self.practiceSceneId = 'mkt_street';
    self.closedPending = false;
    self.closedLeaveLeft = 0;
    self.service = { switchTo: spy('switchTo', { ok: true, sceneId: '', areaId: '', transitionSec: 0 }) };
    self.onSwitched = spy('onSwitched');
    self.greetShopkeeper = spy('greetShopkeeper');
    self.openShopRoster = spy('openShopRoster');
    self.enterScene = spy('enterScene');
    self.applySnapshot = spy('applySnapshot');
    self.isShopInterior = () => true;
    return { self, calls };
}

const P = LifeProtoScene.prototype as unknown as Fake;

export function createLifeVenueClosedShopSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueClosedShop (打烊的店)');

    suite.test('時段表：鐵匠鋪、茶館、酒樓、藥鋪在 1～6 的開門時段與資料一致', () => {
        const open = (shop: string) => [1, 2, 3, 4, 5, 6].filter((s) => isShopOpenAt(lifeData, shop, s));
        assert.equals('2,3,4', open('mkt_smithy').join(','));
        assert.equals('1,2,3,4,5', open('mkt_teahouse').join(','));
        assert.equals('3,4,5,6', open('mkt_tavern').join(','));
        assert.equals('2,3', open('mkt_pharmacy').join(','));
        // 大街（mkt_street）六個時段與深夜都開
        assert.equals('1,2,3,4,5,6,7', [1, 2, 3, 4, 5, 6, 7].filter((s) => isShopOpenAt(lifeData, 'mkt_street', s)).join(','));
    });

    suite.test('打烊不能進：找店（onVenueTap）與大街點店門（onBuildingTap）都擋下並顯示既有鍵', () => {
        const { self, calls } = fakeScene(seqOf(6));
        P.onVenueTap.call(self, 'mkt_smithy');
        assert.isFalse(!!calls.switchTo, '打烊的店不切場景');
        assert.equals(CLOSED_KEY, self.sceneLineLabel.string);
        assert.isTrue(self.sceneLineLabel.node.active && self.sceneLineBg.active);

        const b = fakeScene(seqOf(6));
        P.onBuildingTap.call(b.self, 'mkt_teahouse');
        assert.isFalse(!!b.calls.openShopRoster, '店門確認頁之前就擋下');
        assert.equals(CLOSED_KEY, b.self.sceneLineLabel.string);
    });

    suite.test('開店可進：開門時 onVenueTap 會切場景、onBuildingTap 會開店門確認頁', () => {
        const a = fakeScene(seqOf(2));
        P.onVenueTap.call(a.self, 'mkt_smithy');
        assert.isTrue(!!a.calls.switchTo, '開門的店要切過去');
        assert.isTrue(!!a.calls.onSwitched);
        assert.equals('', a.self.sceneLineLabel.string, '開門的店不顯示打烊提示');

        const b = fakeScene(seqOf(5));
        P.onBuildingTap.call(b.self, 'mkt_teahouse');
        assert.isTrue(!!b.calls.openShopRoster, '開門時要進店門確認頁');
        assert.isFalse(!!b.calls.switchTo, '確認頁前不直接切場景');
    });

    suite.test('打烊不補人：fillVenueOnEnter 開頭就返回，不呼叫 applySnapshot、不指派', () => {
        const { self, calls } = fakeScene(seqOf(6));
        self.practiceSceneId = 'mkt_teahouse';
        self.actors = [{ id: 'x1', figure: 'some/figure' }];
        P.fillVenueOnEnter.call(self);
        assert.isFalse(!!calls.applySnapshot, '打烊時不補、不回寫');
    });

    suite.test('店內跨到打烊：記下待回大街；先等面板關完，顯示提示、倒數後回大街', () => {
        const { self, calls } = fakeScene(seqOf(6));
        self.practiceSceneId = 'mkt_teahouse';
        P.checkClosedAfterSlot.call(self);
        assert.isTrue(self.closedPending, '夜間在打烊的店內要記下');

        // 開著送禮列：不回大街
        self.streetGift = {};
        P.tickClosedLeave.call(self, 5);
        assert.isFalse(!!calls.enterScene, '面板開著不中斷');
        assert.isTrue(self.closedPending, '仍待回');

        // 面板關了：先顯示打烊提示，倒數 1.5 秒後回大街
        self.streetGift = null;
        P.tickClosedLeave.call(self, 0.1);
        assert.equals(CLOSED_KEY, self.sceneLineLabel.string, '先提示打烊');
        assert.isFalse(!!calls.enterScene, '倒數中還不回');
        for (let i = 0; i < 20; i++) P.tickClosedLeave.call(self, 0.1);
        assert.isTrue(!!calls.enterScene, '倒數完回大街');
        assert.equals('mkt_street', (calls.enterScene as unknown[][])[0][0]);
    });

    suite.test('店內沒跨到打烊：不記下、不回大街', () => {
        const { self, calls } = fakeScene(seqOf(5));
        self.practiceSceneId = 'mkt_teahouse';
        P.checkClosedAfterSlot.call(self);
        assert.isFalse(self.closedPending);
        P.tickClosedLeave.call(self, 5);
        assert.isFalse(!!calls.enterScene);
    });

    suite.test('大街不空：所有店都打烊時，大街仍補到 6 位（有圖的人從店裡抓回來）', () => {
        for (let slot = 1; slot <= 7; slot++) assert.isTrue(isShopOpenAt(lifeData, 'mkt_street', slot), `大街時段 ${slot} 要開`);
        const ids = Array.from({ length: 10 }, (_, i) => `h${i}`);
        // 全部人都在「打烊的店」或沒有去向：大街補位只看去了店且有圖的人
        const add = streetFillIds(ids, () => 'mkt_grocery', () => true, 'mkt_street', STREET_FILL_LANDSCAPE_TARGET);
        assert.equals(STREET_FILL_LANDSCAPE_TARGET, add.length);
    });

    return suite;
}
