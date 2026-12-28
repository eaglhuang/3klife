/**
 * BattleButtonOriginRestore.test.ts — 按鈕說明字搬進 Body 後，原位（父節點、座標、縮放）可還原（卡片修法 件1）
 */
import * as fs from 'fs';
import * as path from 'path';
import { Node, Vec3 } from 'cc';
import { TestSuite, assert } from './TestRunner';
import { captureNodeOrigin, restoreNodeOrigin } from '../assets/scripts/ui/components/NodeOriginSnapshot';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

/**
 * 鴨子型別假節點：只實作 NodeOriginSnapshot 與本測試會碰到的方法。
 * 行為貼近 cc：setParent 預設不改本地 position／scale，只改父子關係與兄弟序。
 */
interface FakeNode {
    name: string;
    isValid: boolean;
    parent: FakeNode | null;
    children: FakeNode[];
    position: Vec3;
    scale: Vec3;
    setParent(p: FakeNode | null): void;
    getSiblingIndex(): number;
    setSiblingIndex(i: number): void;
}

function makeFakeNode(name: string): FakeNode {
    const node: FakeNode = {
        name,
        isValid: true,
        parent: null,
        children: [],
        position: new Vec3(0, 0, 0),
        scale: new Vec3(1, 1, 1),
        setParent(p: FakeNode | null): void {
            if (node.parent) {
                node.parent.children = node.parent.children.filter((c) => c !== node);
            }
            node.parent = p;
            if (p) p.children.push(node);
        },
        getSiblingIndex(): number {
            return node.parent ? node.parent.children.indexOf(node) : 0;
        },
        setSiblingIndex(i: number): void {
            if (!node.parent) return;
            const list = node.parent.children.filter((c) => c !== node);
            list.splice(i, 0, node);
            node.parent.children = list;
        },
    };
    return node;
}

const asNode = (n: FakeNode): Node => n as unknown as Node;

export function createBattleButtonOriginRestoreSuite(): TestSuite {
    const suite = new TestSuite('BattleButtonOriginRestore (按鈕說明字原位還原)');

    suite.test('搬動 20 次後座標與縮放與原值相同', () => {
        const layout = makeFakeNode('Layout');
        const sibling = makeFakeNode('Sibling');
        const label = makeFakeNode('Caption');
        sibling.setParent(layout);
        label.setParent(layout);
        label.position = new Vec3(12, -7, 0);
        label.scale = new Vec3(1.5, 0.8, 1);
        const body = makeFakeNode('BtnBody');
        for (let i = 0; i < 20; i++) {
            const origin = captureNodeOrigin(asNode(label));
            label.setParent(body);
            label.position = new Vec3(i * 3, i * -2, 0);
            label.scale = new Vec3(0.3, 2, 1);
            restoreNodeOrigin(asNode(label), origin);
            assert.equals(12, label.position.x, `第 ${i + 1} 次 x`);
            assert.equals(-7, label.position.y, `第 ${i + 1} 次 y`);
            assert.equals(1.5, label.scale.x, `第 ${i + 1} 次 scale.x`);
            assert.equals(0.8, label.scale.y, `第 ${i + 1} 次 scale.y`);
            assert.equals(layout, label.parent, `第 ${i + 1} 次 父節點`);
            assert.equals(1, label.getSiblingIndex(), `第 ${i + 1} 次 兄弟序`);
        }
    });

    suite.test('BattleButtonStyle 搬移前記原位、提供 releaseLabel 還原', () => {
        const src = read('assets/scripts/ui/components/BattleButtonStyle.ts');
        assert.isTrue(src.includes('captureNodeOrigin(adopt.node)'), '搬移前需記原位');
        assert.isTrue(src.includes('public releaseLabel()'), '需提供 releaseLabel');
        assert.isTrue(src.includes('restoreNodeOrigin(adopted.node, adopted.origin)'), '釋放時需還原原位');
    });

    return suite;
}
