/**
 * LobbyChronicleQueue1226.test.ts — 三國季報不蓋在俘虜頁上：自動開與稍後補開都走大廳開窗排隊
 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import { LobbyWindowQueue } from '../assets/scripts/core/systems/LobbyWindowQueue';
import type { SeasonChronicleState } from '../assets/scripts/core/systems/SeasonChronicle';
import { SeasonChroniclePopupController } from '../assets/scripts/ui/core/SeasonChroniclePopupController';
import { shouldOpenDailyChronicle } from '../assets/scripts/ui/scenes/lobby/LobbyChronicleCarry';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';

/** 接法同 LobbySeasonPopups 的 canOpen 與 LobbyScene 的 holdWindow */
async function fixture() {
    const open = new Set<string>();
    const flow = { busy: false, openingDone: true, manual: false };
    const queue = new LobbyWindowQueue(() => [...open, ...(host.node.active ? ['chronicle'] : [])]);
    const state: SeasonChronicleState = { season: 0, trend: '天下大勢', gossip: [], encounterId: null, encounterChoice: null, read: false };
    const host = { node: { active: false }, binder: null };
    const count = { reads: 0, opened: 0 };
    const popup: SeasonChroniclePopupController<typeof host> = new SeasonChroniclePopupController<typeof host>({
        mountHost: async () => host,
        apply: () => undefined, state: () => state, archive: () => [], seasonLabel: () => '第一季',
        markRead: () => { count.reads++; },
        resolve: async () => ({ ok: true as const, line: '' }),
        toast: () => undefined,
        canOpen: () => flow.openingDone
            && (popup.isOpen || !queue.hold('chronicle', () => { popup.refreshAvailability(); }, !flow.manual && flow.busy)),
        onOpened: () => { flow.manual = false; count.opened++; },
    });
    await popup.mount();
    return { popup, host, queue, open, flow, count };
}

export function createLobbyChronicleQueue1226Suite(): TestSuite {
    const suite = new TestSuite('LobbyChronicleQueue1226 (季報排在俘虜頁之後)');

    suite.test('俘虜頁開著：open 與 refresh 都不開、不標已讀；關閉後只補開一次', async () => {
        const f = await fixture();
        f.open.add('prisoner');
        assert.isFalse(f.popup.open());
        f.popup.refreshAvailability();
        f.queue.flush();
        assert.isFalse(f.host.node.active);
        assert.equals(0, f.count.reads);
        f.open.clear();
        f.queue.flush();
        f.queue.flush();
        f.popup.refreshAvailability();
        assert.isTrue(f.host.node.active);
        assert.equals(1, f.count.opened);
        assert.equals(1, f.count.reads);
    });

    suite.test('關俘虜頁同時有提親與季報：一次只出一個', async () => {
        const f = await fixture();
        f.open.add('prisoner');
        f.popup.open();
        const openMarriage = (): void => { if (!f.queue.hold('marriage', openMarriage)) f.open.add('marriage'); };
        f.open.clear();
        openMarriage(); // 俘虜頁關閉當下同步開提親
        f.queue.flush();
        assert.isTrue(f.open.has('marriage'));
        assert.isFalse(f.host.node.active);
        f.open.clear();
        f.queue.flush();
        assert.isTrue(f.host.node.active);
    });

    suite.test('季報已開著時後面排了領獎：refresh 不收掉季報', async () => {
        const f = await fixture();
        f.popup.open();
        f.open.add('modals');
        f.popup.refreshAvailability();
        assert.isTrue(f.host.node.active);
    });

    suite.test('換季流程中不開，流程結束後由佇列補開', async () => {
        const f = await fixture();
        f.flow.busy = true;
        const holdBusy = (): void => { f.popup.open(); f.queue.flush(); };
        holdBusy();
        assert.isFalse(f.host.node.active);
        f.flow.busy = false;
        f.queue.flush();
        assert.isTrue(f.host.node.active);
    });

    suite.test('信箱手動開：換季序列進行中也立刻開；自動開仍讓路', async () => {
        const f = await fixture();
        f.flow.busy = true;
        assert.isFalse(f.popup.open());
        f.flow.manual = true;
        assert.isTrue(f.popup.open());
        assert.isTrue(f.host.node.active);
        assert.isFalse(f.flow.manual, '開出後清掉手動記號');
    });

    suite.test('信箱手動開但有別的窗開著：仍一次一窗，那個窗關掉就補開', async () => {
        const f = await fixture();
        f.flow.busy = true;
        f.open.add('marriage');
        f.flow.manual = true;
        assert.isFalse(f.popup.open());
        f.open.clear();
        f.queue.flush();
        assert.isTrue(f.host.node.active, '序列還沒跑完也補開');
    });

    suite.test('紅顏展示、俘虜、季報：俘虜頁先處理，之後一次只出一個', async () => {
        const f = await fixture();
        const lobby = { ready: false };
        const redFace = (): void => { if (!f.queue.hold('redFace', redFace, !lobby.ready)) f.open.add('redFace'); };
        f.flow.busy = true; // 掛載中：大廳未就緒
        f.popup.open();
        redFace();
        f.open.add('prisoner');
        lobby.ready = true;
        f.flow.busy = false;
        f.queue.flush();
        f.queue.flush();
        assert.equals('prisoner', [...f.open].join());
        assert.isFalse(f.host.node.active);
        f.open.clear();
        for (let i = 0; i < 3; i++) f.queue.flush();
        assert.equals(1, f.open.size + (f.host.node.active ? 1 : 0));
        if (f.host.node.active) f.popup.close(); else f.open.clear();
        for (let i = 0; i < 3; i++) f.queue.flush();
        assert.equals(1, f.open.size + (f.host.node.active ? 1 : 0));
    });

    suite.test('轉手機重載：還沒打開的季報補開，已讀或沒排到的不重播', () => {
        assert.isTrue(shouldOpenDailyChronicle({ newDay: true, rotated: true, carried: true, unread: true }));
        assert.isFalse(shouldOpenDailyChronicle({ newDay: true, rotated: true, carried: false, unread: true }));
        assert.isFalse(shouldOpenDailyChronicle({ newDay: true, rotated: true, carried: true, unread: false }));
        assert.isTrue(shouldOpenDailyChronicle({ newDay: true, rotated: false, carried: false, unread: true }));
        assert.isFalse(shouldOpenDailyChronicle({ newDay: false, rotated: false, carried: true, unread: true }));
    });

    suite.test('大廳接線：讓路條件與紅顏「真的開出來才記已展示」', () => {
        const lobby = readLobbySceneSources().replace(/\r\n/g, '\n');
        for (const part of ['this._rolloverWaitsForPrisoner || this._windows.isWaiting(\'prisoner\')', 'isLobbyPanelOpen(this._overlayChildren())\n', 'chronicleCarry.pending = true;']) {
            assert.isTrue(lobby.includes(part), part);
        }
        const opener = lobby.slice(lobby.indexOf('public openRedFaceShowcase'), lobby.indexOf('private _closeRedFaceShowcase'));
        assert.isTrue(opener.includes('markOpeningRedFaceShown'));
    });

    suite.test('開場未完成仍不開，也不進佇列', async () => {
        const f = await fixture();
        f.flow.openingDone = false;
        assert.isFalse(f.popup.open());
        assert.isFalse(f.queue.isWaiting('chronicle'));
    });

    suite.test('大廳接線：季報 canOpen 走排隊、頓悟小卡算開著的窗、紅顏自動展示排隊', () => {
        const lobby = readLobbySceneSources().replace(/\r\n/g, '\n');
        assert.isTrue(lobby.includes(`(popup.isOpen || !ctx.holdWindow?.('chronicle', () => { popup.refreshAvailability(); }, chronicleManual.pending))`));
        assert.isTrue(lobby.includes('chronicleManual.pending = true;\n    popup.open();'), '只有信箱入口設手動記號');
        assert.isTrue(lobby.includes(`id === 'chronicle' && !manual && scene._entryPopupsBusy()`));
        assert.isTrue(lobby.includes(`if (this._epiphanyCard?.asking === true) ids.push('epiphany');`));
        assert.isTrue(lobby.includes(`else this._autoOpenRedFaceShowcase();`));
        assert.isTrue(lobby.includes(`this._windows.hold('redFace', () => this._autoOpenRedFaceShowcase(), busy)`));
        const card = fs.readFileSync('assets/scripts/ui/coreux/EpiphanyCardPage.ts', 'utf8');
        assert.isTrue(card.includes('get asking()'));
    });

    return suite;
}
