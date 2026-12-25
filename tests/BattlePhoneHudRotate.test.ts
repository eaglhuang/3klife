/**
 * BattlePhoneHudRotate.test.ts — 手機戰場直橫轉向：舊介面先離開畫布再重建，轉向後不蓋轉橫提醒
 */
import { assert, TestSuite } from './TestRunner';
import { resetBattlePhoneFrame } from '../assets/scripts/ui/core/BattlePhoneFrame';
import { PHONE_PORTRAIT_SWITCH, phoneBattlePlayable } from '../assets/scripts/core/systems/BattlePhoneLayout';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Module = require('module');
const originalLoad = Module._load;
Module._load = function (request: string, parent: unknown, isMain: boolean) {
    if (request === 'cc/env') return { EDITOR: false, PREVIEW: false };
    return originalLoad.call(this, request, parent, isMain);
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { BattlePhoneHud } = require('../assets/scripts/ui/components/BattlePhoneHud');

/** 照引擎行為：destroy() 到影格結束才生效，當下仍掛在父節點、isValid 仍是 true */
class FakeNode {
    children: FakeNode[] = [];
    parent: FakeNode | null = null;
    isValid = true;
    destroyRequested = false;
    constructor(public name: string) {}
    add(name: string): FakeNode { const n = new FakeNode(name); n.parent = this; this.children.push(n); return n; }
    getChildByName(name: string): FakeNode | null { return this.children.find((c) => c.name === name) ?? null; }
    getComponentInChildren(): null { return null; }
    removeFromParent(): void {
        if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
        this.parent = null;
    }
    destroy(): void { this.destroyRequested = true; }
    destroyAllChildren(): void { this.children.forEach((c) => c.destroy()); }
    removeAllChildren(): void { this.children = []; }
}

export function createBattlePhoneHudRotateSuite(): TestSuite {
    const suite = new TestSuite('BattlePhoneHudRotate');

    suite.test('轉向重建時，舊的介面層已經不在畫布上', () => {
        const canvas = new FakeNode('Canvas');
        const old = ['BattlePhoneBase', 'BattlePhoneOverlay', 'BattlePhonePlates'].map((n) => canvas.add(n));
        const hud = new BattlePhoneHud() as any;
        hud._canvas = canvas;
        [hud._base, hud._overlay, hud._plates] = old;
        let leftAtBuild: string[] | null = null;
        hud._build = () => { leftAtBuild = canvas.children.map((c) => c.name); };
        try {
            hud._switch({ key: 'landscape' });
            assert.equals(JSON.stringify(leftAtBuild), "[]");
            assert.isTrue(old.every((n) => n.destroyRequested));
        } finally { resetBattlePhoneFrame(); }
    });

    suite.test('舊的常駐層已被銷毀時關面板不出錯', () => {
        const hud = new BattlePhoneHud() as any;
        hud._canvas = new FakeNode('Canvas');
        // 銷毀後的節點取子節點會丟 null.length
        hud._base = { isValid: false, getChildByName: () => { throw new TypeError('destroyed'); } };
        hud._openPanel('none');
    });

    suite.test('手機直拿、橫拿都能打（不蓋轉橫提醒）；平板不在此列', () => {
        assert.isTrue(phoneBattlePlayable(412, 799));
        assert.isTrue(phoneBattlePlayable(892, 319));
        assert.isTrue(!phoneBattlePlayable(820, 1180));
        PHONE_PORTRAIT_SWITCH.enabled = false;
        try {
            assert.isTrue(!phoneBattlePlayable(412, 799));
            assert.isTrue(phoneBattlePlayable(892, 319));
        } finally { PHONE_PORTRAIT_SWITCH.enabled = true; }
    });

    return suite;
}
