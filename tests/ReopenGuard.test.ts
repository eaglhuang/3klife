/**
 * ReopenGuard.test.ts — 開關 20 次，監聽／訂閱／畫面棵數不可比第 5 次多。
 * 新畫面要納入：在 CASES 加一筆（name＋setup 回傳「開一次再關一次」）。假節點，不等於真 Cocos。
 */
import { TestSuite, assert } from './TestRunner';
import { runReopenCase, type ReopenCase } from './helpers/reopenGuard';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

const ds3 = (file: string): any => {
    const { Button } = require('cc');
    Button.EventType ??= { CLICK: 'click' };
    return require(`../assets/scripts/ui/components/character-ds3/${file}`);
};

/** 依名字給同一個假節點 */
const byName = (make: () => any) => {
    const nodes = new Map<string, any>();
    return (name: string): any => nodes.get(name) ?? nodes.set(name, make()).get(name);
};

export const CASES: ReopenCase[] = [
    {
        name: '生活圈說明卡開關',
        setup: (probe) => {
            const kit = require('../assets/scripts/ui/life/cocos/LifeUiKit');
            const { openHowToCard } = require('../assets/scripts/ui/life/cocos/LifeHowToCard');
            let ok: () => void = () => undefined;
            const make = (name: string) => probe.node({ name, setPosition: () => undefined });
            probe.patch(kit, 'newUiNode', make);
            probe.patch(kit, 'makeBox', (_p: unknown, name: string) => make(name));
            probe.patch(kit, 'makeLabel', (_p: unknown, name: string) => ({ node: make(name), string: '' }));
            probe.patch(kit, 'placeBox', () => undefined);
            probe.patch(kit, 'fitLabel', () => undefined);
            probe.patch(kit, 'onTapButton', (node: any, tap: () => void) => { if (node.name === 'Ok') ok = tap; });
            const parent = probe.node();
            return () => {
                openHowToCard(parent, 800, 600, { lines: ['t', 'a'], okText: 'ok' });
                ok();
            };
        },
    },
    {
        name: '詳情寶分頁重進',
        setup: (probe) => {
            const { CharacterDs3EquipChild } = ds3('CharacterDs3EquipChild');
            const node = byName(() => probe.node());
            const child: any = Object.create(CharacterDs3EquipChild.prototype);
            child.binder = { getLabel: (name: string) => ({ node: node(name) }) };
            return () => child.onMount({});
        },
    },
    {
        name: '詳情兵分頁重進',
        setup: (probe) => {
            const { CharacterDs3AptitudeChild } = ds3('CharacterDs3AptitudeChild');
            const { services } = require('../assets/scripts/core/managers/ServiceLoader');
            probe.watchBus(services().event);
            const child: any = Object.create(CharacterDs3AptitudeChild.prototype);
            child._timers = [];
            child.binder = { getNode: byName(() => probe.node()) };
            child.hostNode = probe.node();
            return () => child.onMount({});
        },
    },
    {
        name: '武將詳情大畫面開關',
        setup: (probe) => {
            const screenModule = require('../assets/scripts/ui/general-detail/GeneralDetailScreen');
            const defs = require('../assets/scripts/ui/components/general-detail/SkillDefinitionCache');
            const { services } = require('../assets/scripts/core/managers/ServiceLoader');
            const wire = require('../assets/scripts/ui/general-detail/GeneralDetailPortraitWire');
            let alive = 0;
            class FakeScreen {
                node: any;
                constructor(parent: unknown) { alive++; this.node = { parent, isValid: true, active: false }; }
                detachEmbed() { /* 無 */ }
                show() { return true; }
                close() { this.node.active = false; }
                refresh() { return true; }
                destroy() { alive--; this.node.isValid = false; }
            }
            probe.patch(screenModule, 'GeneralDetailScreen', FakeScreen);
            probe.patch(defs, 'loadTacticDefinitionMap', async () => new Map());
            probe.patch(defs, 'loadUltimateDefinitionMap', async () => new Map());
            probe.patch(services(), 'historicalPairTable', () => ({}));
            probe.watchSubscribe(services().i18n, 'onLocaleChanged');
            probe.gauge('畫面棵數', () => alive);
            const parent = {};
            return async () => {
                await wire.openGeneralDetailPortraitScreen({ node: { parent }, onRequestCloseIntercept: null }, { id: 'g' });
                wire.closeGeneralDetailPortraitScreen();
            };
        },
    },
    {
        name: '大廳重建：入學頁語系訂閱',
        setup: (probe) => {
            const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
            const { AcademyEnrollPage } = require('../assets/scripts/ui/coreux/AcademyEnrollPage');
            const { services } = require('../assets/scripts/core/managers/ServiceLoader');
            probe.watchSubscribe(services().i18n, 'onLocaleChanged');
            return () => {
                const lobby: any = { _sessionEventUnsubscribers: [] };
                new AcademyEnrollPage({ lookup: (key: string) => key, onLocaleChanged: (h: () => void) => LobbyScene.prototype._subscribeLocaleForLobby.call(lobby, h) });
                // 大廳銷毀時做的事
                for (const off of lobby._sessionEventUnsubscribers) off();
            };
        },
    },
];

export function createReopenGuardSuite(): TestSuite {
    const suite = new TestSuite('開關 20 次守門');

    for (const item of CASES) {
        suite.test(item.name, async () => {
            const { fifth, twentieth } = await runReopenCase(item);
            assert.equals(fifth, twentieth);
        });
    }

    suite.test('守門本身抓得到每次多掛一個的畫面', async () => {
        const { fifth, twentieth } = await runReopenCase({
            name: '故意漏',
            setup: (probe) => { const node = probe.node(); return () => node.on('click', () => undefined); },
        });
        assert.equals('監聽 5', fifth);
        assert.equals('監聽 20', twentieth);
    });

    suite.test('LobbyScene 的入學頁走會退訂的訂閱', () => {
        const source: string = require('fs').readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isTrue(/new AcademyEnrollPage\(\{[^\n]*_subscribeLocaleForLobby/.test(source));
    });

    return suite;
}
