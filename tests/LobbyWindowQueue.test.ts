/**
 * LobbyWindowQueue.test.ts — 大廳自動開窗排隊：不重疊、窗內按鈕不死鎖
 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import { LobbyWindowQueue } from '../assets/scripts/core/systems/LobbyWindowQueue';
import { EventModalCoordinator } from '../assets/scripts/core/systems/EventModalCoordinator';

export function createLobbyWindowQueueSuite(): TestSuite {
    const suite = new TestSuite('LobbyWindowQueue (大廳開窗排隊)');

    suite.test('女兒開著時俘虜、求親排隊，一次補開一個、照先後', () => {
        const open = new Set<string>(['daughter']);
        const queue = new LobbyWindowQueue(() => [...open]);
        const show = (id: string): void => { if (!queue.hold(id, () => show(id))) open.add(id); };
        show('prisoner');
        show('marriage');
        queue.flush();
        assert.equals('daughter', [...open].join());
        open.clear();
        queue.flush();
        queue.flush();
        assert.equals('prisoner', [...open].join());
        open.clear();
        queue.flush();
        assert.equals('marriage', [...open].join());
    });

    suite.test('自己開著不擋自己（窗內按鈕重畫同一個窗）', () => {
        const queue = new LobbyWindowQueue(() => ['lineage']);
        assert.isFalse(queue.hold('lineage', () => undefined));
    });

    suite.test('領獎出場中決定窗等著；窗內按鈕發的獎勵關窗後出得來，不死鎖', async () => {
        let windowOpen = false;
        let showing: (() => void) | null = null;
        const rewards: EventModalCoordinator<string> = new EventModalCoordinator<string>({
            jobFor: () => ({
                present: () => new Promise<void>((resolve) => { showing = resolve; }),
                isShowing: () => showing !== null,
                cancel: () => undefined,
            }),
            isBlocked: () => queue.blocked('modals'),
        });
        const queue: LobbyWindowQueue = new LobbyWindowQueue(() => [...(windowOpen ? ['prisoner'] : []), ...(rewards.isIdle() ? [] : ['modals'])]);
        const openPrisoner = (): void => { if (!queue.hold('prisoner', openPrisoner)) windowOpen = true; };
        const tick = async (): Promise<void> => { await Promise.resolve(); await Promise.resolve(); queue.flush(); rewards.tick(1); };
        const finish = async (): Promise<void> => { const done = showing!; showing = null; done(); await tick(); };

        void rewards.enqueue('reward', null, 'first');
        await tick();
        openPrisoner();
        assert.isFalse(windowOpen);
        await finish();
        await tick();
        assert.isTrue(windowOpen);

        void rewards.enqueue('reward', null, 'from-button');
        await tick();
        assert.isTrue(showing === null);
        windowOpen = false;
        await tick();
        assert.isTrue(showing !== null);
        await finish();
        assert.isTrue(rewards.isIdle());
    });

    suite.test('LobbyScene 的自動開窗都先經過排隊', () => {
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        for (const id of ['daily', 'daughter', 'marriage', 'prisoner', 'rankUnlock', 'lineage', 'factor', 'offer', 'ceremony', 'jealousy']) {
            assert.isTrue(lobby.includes(`this._windows.hold('${id}',`), id);
        }
    });

    return suite;
}
