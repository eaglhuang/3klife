/**
 * 大廳延後掛載的面板（1227-b）：第一次點開仍正常。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
// 用 require：靜態匯入會改變 tsc 檢查順序，讓 UIScreenPreviewHost 冒出無關的型別錯誤
const { LobbyBagPanels } = require('../assets/scripts/ui/scenes/lobby/LobbyBagPanels');

const flush = () => new Promise((r) => setTimeout(r, 0));

export function createLobbyLazyPanels1227bSuite(): TestSuite {
    const suite = new TestSuite('LobbyLazyPanels 延後掛載面板第一次點開（1227-b）');

    suite.test('重複抽卡窗還沒掛就被問：掛一次、顯示後回答得到，不會直接取消', async () => {
        let mounts = 0;
        let release: () => void = () => undefined;
        const bag = new LobbyBagPanels({} as never) as any;
        const host = { node: { active: false }, binder: null };
        bag.mountDuplicatePullPopup = () => {
            mounts += 1;
            return new Promise<void>((r) => { release = () => { bag.duplicatePullHost = host; r(); }; });
        };
        const asked: number[] = [];
        bag._duplicatePull = { ask: () => { asked.push(1); return Promise.resolve(['ok']); }, cancel: () => asked.push(-1), isOpen: () => true };
        bag.refreshDuplicatePullPopup = () => undefined;
        bag.ctx = { bringNodeToFront: () => undefined };
        void bag.ensureDuplicatePullPopup();
        const answer = bag.askDuplicatePullRoutes([]);
        await flush();
        assert.equals(1, mounts);
        assert.equals(0, asked.length);
        release();
        assert.equals('ok', (await answer).join(','));
        assert.equals('1', asked.join(','));
        assert.isTrue(host.node.active);
    });

    suite.test('掛載失敗：照舊取消（不卡住），下次可再掛', async () => {
        const bag = new LobbyBagPanels({} as never) as any;
        let mounts = 0; let cancels = 0;
        bag.mountDuplicatePullPopup = () => { mounts += 1; return Promise.reject(new Error('x')); };
        bag._duplicatePull = { ask: () => Promise.resolve([]), cancel: () => { cancels += 1; }, isOpen: () => false };
        await bag.askDuplicatePullRoutes([]);
        await bag.askDuplicatePullRoutes([]);
        assert.equals(2, mounts);
        assert.equals(2, cancels);
    });

    suite.test('接線：紅顏展示只有要自動開時才擋載入；按鈕與轉蛋紅顏池會補建', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(src, '...(services().session.shouldShowOpeningRedFace ? [() => this._mountRedFaceShowcase()] : []),');
        assert.contains(src, "if (!services().session.shouldShowOpeningRedFace) this._deferredMounts.unshift({ id: 'RedFaceShowcase'");
        assert.contains(src, 'leave(() => this._openRedFaceOnDemand())');
        assert.equals(3, src.split("demand('RedFaceShowcase')").length);
    });

    return suite;
}
