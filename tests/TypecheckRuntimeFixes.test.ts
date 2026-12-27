/**
 * TypecheckRuntimeFixes.test.ts — 全專案型別檢查抓到的執行期問題，加上回大廳後季報信箱入口被蓋住。
 */
import { assert, TestSuite } from './TestRunner';
import { planEntryAboveBase, type LobbyLayerChild } from '../assets/scripts/ui/scenes/LobbyPopupLayer';

const fs = require('fs');
const path = require('path');
const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '../assets/scripts', rel), 'utf8').replace(/\r\n/g, '\n');

const on = (name: string): LobbyLayerChild => ({ name, active: true });
const off = (name: string): LobbyLayerChild => ({ name, active: false });

/** 照 Cocos setSiblingIndex：先移出再插入 */
function moveEntry(children: LobbyLayerChild[]): string {
    const to = planEntryAboveBase(children, 'BtnMindMailbox');
    const list = children.slice();
    if (to >= 0) {
        const [entry] = list.splice(list.findIndex((c) => c.name === 'BtnMindMailbox'), 1);
        list.splice(to, 0, entry);
    }
    return list.map((c) => c.name).join(',');
}

/** 假父節點：只有 children 與兄弟順序 */
function fakeParent(names: string[]): { children: any[]; getChildByName(n: string): any; order(): string } {
    const parent = {
        children: [] as any[],
        getChildByName: (n: string) => parent.children.find((c) => c.name === n) ?? null,
        order: () => parent.children.map((c) => c.name).join(','),
    };
    for (const name of names) {
        const node: any = {
            name, active: true, parent,
            getSiblingIndex: () => parent.children.indexOf(node),
            setSiblingIndex: (i: number) => { parent.children.splice(parent.children.indexOf(node), 1); parent.children.splice(i, 0, node); },
        };
        parent.children.push(node);
    }
    return parent;
}

export function createTypecheckRuntimeFixesSuite(): TestSuite {
    const suite = new TestSuite('TypecheckRuntimeFixes');

    suite.test('回大廳後信箱入口在殿內之下 → 移到殿內正上方，彈窗仍在入口之上', () => {
        const children = [on('Background'), on('BtnMindMailbox'), on('LobbyMainHost'), on('LobbyHallHost'), on('DailyReportHost'), on('ToastContainer')];
        assert.equals('Background,LobbyMainHost,LobbyHallHost,BtnMindMailbox,DailyReportHost,ToastContainer', moveEntry(children));
    });

    suite.test('信箱入口已在底層宿主之上、或底層沒開、或沒有入口：不動', () => {
        for (const children of [
            [on('LobbyHallHost'), on('BtnMindMailbox'), on('DailyReportHost')],
            [on('LobbyHallHost')],
            [on('BtnMindMailbox'), off('LobbyHallHost')],
        ]) assert.equals(-1, planEntryAboveBase(children, 'BtnMindMailbox'));
    });

    suite.test('整頁剛關掉、入口還沒恢復顯示時也要先排到殿內之上', () => {
        assert.equals('LobbyHallHost,BtnMindMailbox', moveEntry([off('BtnMindMailbox'), on('LobbyHallHost')]));
    });

    suite.test('大廳抬彈窗時一併把信箱入口抬回底層之上', () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const parent = fakeParent(['BtnMindMailbox', 'LobbyMainHost', 'LobbyHallHost', 'ToastContainer']);
        const self = { node: parent, _lobbyLayerChildren: () => parent.children.map((c) => ({ name: c.name, active: c.active })) };
        LobbyScene.prototype._raisePopupsAboveHall.call(self);
        assert.equals('LobbyMainHost,LobbyHallHost,BtnMindMailbox,ToastContainer', parent.order());
    });

    suite.test('整頁關掉後，被收起的大廳浮層真的還原（Node 沒有 setActive）', () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const overlay = { active: false };
        const self = { node: { getChildByName: () => overlay }, _suppressedOverlayNames: new Set(['SomeOverlayHost']) };
        LobbyScene.prototype._suppressLobbyOverlays.call(self, false);
        assert.isTrue(overlay.active);
    });

    suite.test('大地圖抬到最上層：蓋過彈窗、提示條仍在最上，重複呼叫不再變動', () => {
        const { WorldMapPanel } = require('../assets/scripts/ui/world/WorldMapPanel');
        for (const start of [['Map', 'Popup', 'ToastContainer'], ['Map', 'ToastContainer', 'Popup']]) {
            const parent = fakeParent(start);
            const self = { node: parent.getChildByName('Map') };
            WorldMapPanel.prototype._keepOnTop.call(self);
            assert.equals('Popup,Map,ToastContainer', parent.order());
            WorldMapPanel.prototype._keepOnTop.call(self);
            assert.equals('Popup,Map,ToastContainer', parent.order());
        }
    });

    suite.test('CompositePanel 子類不與基底共用語系訂閱欄位，軍師面板銷毀時兩筆都退', () => {
        assert.isFalse(/private _unsubLocale\b/.test(read('ui/core/CompositePanel.ts')), '基底欄位要和子類不同名');
        const strategist = read('ui/components/StrategistHudComposite.ts');
        const onDestroy = strategist.slice(strategist.indexOf('onDestroy()'), strategist.indexOf('_onAfterBuildReady(binder'));
        assert.isTrue(onDestroy.includes('this.unmount()'));
    });

    suite.test('大廳寫死的動作名都在動作表裡', () => {
        const scene = read('ui/scenes/LobbyScene.ts');
        const table = scene.slice(scene.indexOf('private _runCityHubAction('), scene.indexOf('run[action]();'));
        const used = [...scene.matchAll(/_runCityHubAction\('([A-Za-z]+)'\)/g)].map((m) => m[1]);
        assert.isTrue(used.length > 0);
        for (const action of used) assert.isTrue(new RegExp(`\\n\\s+${action}:`).test(table), `動作表沒有 ${action}`);
    });

    suite.test('GeneralArtView 不佔用引擎元件的 _name', () => {
        assert.isFalse(/\b_name\b/.test(read('ui/components/GeneralArtView.ts')));
    });

    return suite;
}
