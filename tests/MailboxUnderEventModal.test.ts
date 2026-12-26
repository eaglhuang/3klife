/**
 * 季報信箱入口不可畫在事件窗上面（事件窗 SeasonEventHost 是 Canvas 直接子節點，入口可能比它晚掛）。
 * 走真的 LobbyScene._raisePopupsAboveHall，只有父節點是替身。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

/* eslint-disable @typescript-eslint/no-var-requires, @typescript-eslint/no-explicit-any */
function raise(names: string[], inactive: string[] = []): string {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const parent: any = {
        children: [] as any[],
        getChildByName: (n: string) => parent.children.find((c: any) => c.name === n) ?? null,
    };
    for (const name of names) {
        const node = {
            name,
            active: !inactive.includes(name),
            setSiblingIndex: (at: number) => {
                parent.children.splice(parent.children.indexOf(node), 1);
                parent.children.splice(at, 0, node);
            },
        };
        parent.children.push(node);
    }
    const self = { node: parent, _lobbyLayerChildren: () => parent.children.map((c: any) => ({ name: c.name, active: c.active })) };
    LobbyScene.prototype._raisePopupsAboveHall.call(self);
    return parent.children.map((c: any) => c.name).join();
}

export function createMailboxUnderEventModalSuite(): TestSuite {
    const suite = new TestSuite('MailboxUnderEventModal (季報信箱不蓋事件窗)');

    suite.test('入口比事件窗晚掛：事件窗抬到入口之上，提示條仍在最上層', () => {
        assert.equals('LobbyMainHost,LobbyHallHost,BtnMindMailbox,SeasonEventHost,ToastContainer',
            raise(['LobbyMainHost', 'LobbyHallHost', 'SeasonEventHost', 'BtnMindMailbox', 'ToastContainer']));
    });

    suite.test('沒有事件窗（或已關）：入口維持在大廳之上、最上層，看得到按得到', () => {
        assert.equals('LobbyMainHost,LobbyHallHost,BtnMindMailbox,ToastContainer',
            raise(['BtnMindMailbox', 'LobbyMainHost', 'LobbyHallHost', 'ToastContainer']));
        assert.equals('LobbyHallHost,SeasonEventHost,BtnMindMailbox',
            raise(['LobbyHallHost', 'SeasonEventHost', 'BtnMindMailbox'], ['SeasonEventHost']));
    });

    suite.test('和俘虜窗一起開著：兩窗都在入口之上，彼此先後不變', () => {
        assert.equals('LobbyHallHost,BtnMindMailbox,SeasonEventHost,PrisonerPopupHost',
            raise(['LobbyHallHost', 'SeasonEventHost', 'PrisonerPopupHost', 'BtnMindMailbox']));
        assert.equals('LobbyHallHost,BtnMindMailbox,PrisonerPopupHost,SeasonEventHost',
            raise(['LobbyHallHost', 'PrisonerPopupHost', 'SeasonEventHost', 'BtnMindMailbox']));
    });

    suite.test('首年小卡被拉到最上層時，事件窗仍壓在小卡之上', () => {
        assert.equals('LobbyHallHost,TodayThreeHost,SeasonEventHost',
            raise(['LobbyHallHost', 'SeasonEventHost', 'TodayThreeHost']));
    });

    suite.test('接線：信箱入口掛好就抬一次彈窗', () => {
        const source = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const body = source.slice(source.indexOf('private _mountMindMailbox()'), source.indexOf('private _mountMindMailbox()') + 2500);
        const end = body.indexOf('\n    }');
        assert.isTrue(body.slice(0, end).includes('this._raisePopupsAboveHall();'));
    });

    return suite;
}
