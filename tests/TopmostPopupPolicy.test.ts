/**
 * TopmostPopupPolicy.test.ts — 季報／日報彈窗必須壓在大廳動態加入的節點之上（PROG-2-11309）
 *
 * 重現：報表開窗時置頂一次，之後大廳 parent 進來的新宿主排在報表上方；守門每幀 bringNodeToFront 要把報表拉回最上層。
 */
import { bringNodeToFront, SiblingOrderNode } from '../assets/scripts/ui/core/NodeBringToFront';
import { isTopmostPopupNode } from '../assets/scripts/ui/core/TopmostPopupPolicy';
import { TestSuite, assert } from './TestRunner';

interface LobbyChild extends SiblingOrderNode {
    name: string;
}

/** 模擬大廳根節點的子節點陣列：parent 進來排在最後（最上層），setSiblingIndex 會搬移 */
function makeLobbyRoot(names: string[]) {
    const children: LobbyChild[] = [];
    const parent = { children };
    const add = (name: string): LobbyChild => {
        const node: LobbyChild = {
            name,
            parent,
            getSiblingIndex: () => children.indexOf(node),
            setSiblingIndex: (index: number) => {
                children.splice(children.indexOf(node), 1);
                children.splice(index, 0, node);
            },
        };
        children.push(node);
        return node;
    };
    names.forEach(add);
    return { children, add };
}

function topName(children: LobbyChild[]): string {
    return children[children.length - 1].name;
}

export function createTopmostPopupPolicySuite(): TestSuite {
    const suite = new TestSuite('TopmostPopupPolicy (報表彈窗置頂 PROG-2-11309)');

    suite.test('報表節點名單：季報、日報、季報面板為置頂彈窗，大廳節點不是', () => {
        assert.equals(true, isTopmostPopupNode('DailyReportHost'));
        assert.equals(true, isTopmostPopupNode('SeasonChronicleHost'));
        assert.equals(true, isTopmostPopupNode('SeasonReportComposite'));
        assert.equals(false, isTopmostPopupNode('LobbyMainHost'));
        assert.equals(false, isTopmostPopupNode('LobbyHallHost'));
    });

    suite.test('重現：日報開窗後大廳新增宿主，會壓在日報上方', () => {
        const lobby = makeLobbyRoot(['Background', 'LobbyHallHost', 'DailyReportHost']);
        lobby.add('LobbyMainHost');
        assert.equals('LobbyMainHost', topName(lobby.children));
    });

    suite.test('守門每幀 bringNodeToFront 後，日報回到最上層', () => {
        const lobby = makeLobbyRoot(['Background', 'LobbyHallHost', 'DailyReportHost']);
        const daily = lobby.children.find((child) => child.name === 'DailyReportHost')!;
        lobby.add('LobbyMainHost');
        assert.equals(true, bringNodeToFront(daily));
        assert.equals('DailyReportHost', topName(lobby.children));
    });

    suite.test('季報被後加的 OathRitual／LobbyLoadingHint 壓住時，每幀守門拉回', () => {
        const lobby = makeLobbyRoot(['Background', 'LobbyHallHost', 'SeasonChronicleHost']);
        const chronicle = lobby.children.find((child) => child.name === 'SeasonChronicleHost')!;
        lobby.add('OathRitual');
        lobby.add('LobbyLoadingHint');
        bringNodeToFront(chronicle);
        assert.equals('SeasonChronicleHost', topName(lobby.children));
        assert.equals(false, bringNodeToFront(chronicle));
    });

    suite.test('已在最上層時守門不搬動（每幀成本為零次搬移）', () => {
        const lobby = makeLobbyRoot(['Background', 'DailyReportHost']);
        const daily = lobby.children[1];
        assert.equals(false, bringNodeToFront(daily));
        assert.equals(1, daily.getSiblingIndex());
    });

    return suite;
}
