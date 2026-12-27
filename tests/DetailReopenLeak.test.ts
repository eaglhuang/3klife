// 武將詳情反覆開關：畫面、點擊監聽、事件訂閱不可越開越多（假節點，不等於真 Cocos）
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

/** 測試用 cc 樁沒有 Button.EventType */
function stubButtonEvents(): void {
    const { Button } = require('cc');
    Button.EventType ??= { CLICK: 'click' };
}

/** 不去重的假節點事件（與引擎相同） */
function fakeNode() {
    const list: Array<{ type: string; fn: () => void; target: unknown }> = [];
    const node = {
        list,
        getComponent: (): unknown => ({ node }),
        addComponent: () => ({}),
        on: (type: string, fn: () => void, target?: unknown) => { list.push({ type, fn, target }); },
        off: (type: string, fn: () => void, target?: unknown) => {
            for (let i = list.length - 1; i >= 0; i--) if (list[i].type === type && list[i].fn === fn && list[i].target === target) list.splice(i, 1);
        },
    };
    return node;
}

async function openCloseScreens(parents: any[]): Promise<{ built: number; alive: number }> {
    const screenModule = require('../assets/scripts/ui/general-detail/GeneralDetailScreen');
    const defs = require('../assets/scripts/ui/components/general-detail/SkillDefinitionCache');
    const { services } = require('../assets/scripts/core/managers/ServiceLoader');
    const wire = require('../assets/scripts/ui/general-detail/GeneralDetailPortraitWire');
    let built = 0;
    let destroyed = 0;
    class FakeScreen {
        node: any;
        constructor(parent: unknown) { built++; this.node = { parent, isValid: true, active: false }; }
        detachEmbed() { /* 無 */ }
        show() { this.node.active = true; return true; }
        close() { this.node.active = false; }
        refresh() { return true; }
        destroy() { destroyed++; this.node.isValid = false; }
    }
    const saved = { screen: screenModule.GeneralDetailScreen };
    Object.defineProperty(screenModule, 'GeneralDetailScreen', { configurable: true, writable: true, value: FakeScreen });
    const patched: Array<[any, string, PropertyDescriptor | undefined]> = [];
    const patch = (target: any, key: string, value: unknown) => {
        patched.push([target, key, Object.getOwnPropertyDescriptor(target, key)]);
        Object.defineProperty(target, key, { configurable: true, value });
    };
    patch(defs, 'loadTacticDefinitionMap', async () => new Map());
    patch(defs, 'loadUltimateDefinitionMap', async () => new Map());
    patch(services(), 'historicalPairTable', () => ({}));
    patch(services().i18n, 'onLocaleChanged', () => () => undefined);
    try {
        for (const parent of parents) {
            await wire.openGeneralDetailPortraitScreen({ node: { parent }, onRequestCloseIntercept: null }, { id: 'g' });
            wire.closeGeneralDetailPortraitScreen();
        }
    } finally {
        Object.defineProperty(screenModule, 'GeneralDetailScreen', { configurable: true, writable: true, value: saved.screen });
        for (const [target, key, own] of patched) { if (own) Object.defineProperty(target, key, own); else delete target[key]; }
    }
    return { built, alive: built - destroyed };
}

export function createDetailReopenLeakSuite(): TestSuite {
    const suite = new TestSuite('詳情反覆開關不累積');

    suite.test('同一個畫布開關 20 次只建一棵；換畫布後舊的銷毀', async () => {
        const a = {}, b = {};
        // 前 20 次同一畫布，最後 2 次換畫布
        const all = await openCloseScreens([...Array(20).fill(a), b, b]);
        assert.equals(2, all.built, '每個畫布各建一棵');
        assert.equals(1, all.alive, '舊畫布那棵要銷毀');
    });

    suite.test('重用前關閉要清乾淨：停留可再計、虎符選卡與關係頁不殘留', () => {
        const { GeneralDetailScreen } = require('../assets/scripts/ui/general-detail/GeneralDetailScreen');
        let relationGone = false;
        const screen: any = Object.create(GeneralDetailScreen.prototype);
        Object.assign(screen, {
            node: { active: true, getChildByName: (name: string) => (name === 'GeneralRelation' ? { destroy: () => { relationGone = true; } } : null) },
            _dwell: { stop: () => undefined }, _watchFocus: () => undefined, detachEmbed: () => undefined,
            _faces: [], _popFaces: [], _icons: [], _releaseFigure: () => undefined, _embedScroll: {}, _hide: () => undefined,
            _panelShown: false, _spiritPick: { generalId: 'g' },
        });
        screen.close();
        assert.equals(true, screen._panelShown);
        assert.equals(null, screen._spiritPick);
        assert.isTrue(relationGone);
    });

    suite.test('寶分頁進 20 次，點一格只開一次', async () => {
        stubButtonEvents();
        const { CharacterDs3EquipChild } = require('../assets/scripts/ui/components/character-ds3/CharacterDs3EquipChild');
        const nodes = new Map<string, ReturnType<typeof fakeNode>>();
        const child: any = Object.create(CharacterDs3EquipChild.prototype);
        child.binder = { getLabel: (name: string) => ({ node: nodes.get(name) ?? nodes.set(name, fakeNode()).get(name) }) };
        for (let i = 0; i < 20; i++) await child.onMount({});
        assert.equals(6, nodes.size);
        for (const node of nodes.values()) assert.equals(1, node.list.length);
    });

    suite.test('兵分頁進 20 次：虎符事件與三顆鈕各只留一份', async () => {
        stubButtonEvents();
        const { CharacterDs3AptitudeChild } = require('../assets/scripts/ui/components/character-ds3/CharacterDs3AptitudeChild');
        const { services } = require('../assets/scripts/core/managers/ServiceLoader');
        const nodes = new Map<string, ReturnType<typeof fakeNode>>();
        let subs = 0;
        Object.defineProperty(services().event, 'on', { configurable: true, value: () => { subs++; return () => { subs--; }; } });
        try {
            const child: any = Object.create(CharacterDs3AptitudeChild.prototype);
            child._timers = [];
            child.binder = { getNode: (name: string) => nodes.get(name) ?? nodes.set(name, fakeNode()).get(name) };
            child.hostNode = { getChildByName: () => null };
            for (let i = 0; i < 20; i++) await child.onMount({});
            assert.equals(1, subs);
            assert.equals(3, nodes.size);
            for (const node of nodes.values()) assert.equals(1, node.list.length);
            child.onUnmount();
            assert.equals(0, subs);
        } finally {
            delete (services().event as any).on;
        }
    });

    return suite;
}
