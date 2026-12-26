/**
 * DestinyShopConfirmGate.test.ts — 天命商店兌換的二次確認：停手滿 800ms 才算
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { DestinyShopController } from '../assets/scripts/ui/core/DestinyShopController';

const SSR = [{ id: 'lu-bu', name: '呂布' }, { id: 'zhao-yun', name: '趙雲' }];

function rig() {
    const state = { now: 1000 };
    const calls: string[] = [];
    const ctrl = new DestinyShopController({
        now: () => state.now,
        credits: () => 3,
        pullsToNext: () => 120,
        exchange: (_pool, id) => { calls.push(id); return { reason: null }; },
    });
    ctrl.open('GENERAL_STANDARD_01', '名將池', SSR);
    const press = (afterMs: number) => { state.now += afterMs; return ctrl.exchange(); };
    return { ctrl, press, calls };
}

export function createDestinyShopConfirmGateSuite(): TestSuite {
    const suite = new TestSuite('天命商店確認防穿過');

    suite.test('連點 10 下（每 150ms）不兌換；停手 900ms 再按才 1 次', () => {
        const r = rig();
        for (let i = 0; i < 10; i++) r.press(150);
        assert.equals(0, r.calls.length);
        r.press(900);
        assert.equals('lu-bu', r.calls.join());
    });

    suite.test('每 400ms 連點也不兌換', () => {
        const r = rig();
        for (let i = 0; i < 10; i++) r.press(400);
        assert.equals(0, r.calls.length);
    });

    suite.test('換對象、重開商店都要重新確認', () => {
        const r = rig();
        r.press(0);
        r.ctrl.cycle(1);
        r.press(900);
        assert.equals(0, r.calls.length);
        r.ctrl.open('GENERAL_STANDARD_01', '名將池', SSR);
        r.press(900);
        assert.equals(0, r.calls.length);
    });

    suite.test('畫面接線不再另外用 createTapGuard 丟掉按壓（否則確認閘看不到太快的那下）', () => {
        const lobby = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'scenes', 'LobbyScene.ts'), 'utf8');
        assert.equals(false, lobby.includes('createTapGuard'));
    });

    return suite;
}
