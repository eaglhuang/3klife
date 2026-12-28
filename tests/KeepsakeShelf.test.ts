/** KeepsakeShelf.test.ts — 信物收藏第一版 7 件（?keepsake=1）。 */
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { keepsakeShelfEnabled, keepsakeShelfText, mountKeepsakeEntry, openKeepsakeShelf, SHELF, type KeepsakeFacts } from '../assets/scripts/ui/coreux/KeepsakeShelf';

const none: KeepsakeFacts = { anyWin: false, sworn: false, grade: null, outing: false, worked: false, traded: false };
const owned = (f: Partial<KeepsakeFacts>): string => SHELF.filter((i) => i.owned({ ...none, ...f })).map((i) => i.id).join();
const find = (root: Node, name: string): Node | null => {
    if (root.name === name) return root;
    for (const c of root.children) { const hit = find(c, name); if (hit) return hit; }
    return null;
};

export function createKeepsakeShelfSuite(): TestSuite {
    const suite = new TestSuite('KeepsakeShelf (信物收藏 7 件)');

    suite.test('開關只在預覽版；7 件各自的取得條件', () => {
        assert.isTrue(keepsakeShelfEnabled(true, '?keepsake=1'));
        assert.isFalse(keepsakeShelfEnabled(false, '?keepsake=1'));
        assert.isFalse(keepsakeShelfEnabled(true, '?keepsake=10'));
        assert.equals(7, SHELF.length);
        assert.equals('', owned({}));
        assert.equals('sworn_book', owned({ sworn: true }));
        assert.equals('first_win', owned({ anyWin: true }));
        assert.equals('graduate_cap', owned({ grade: 'B' }));
        assert.equals('graduate_cap,top_list', owned({ grade: 'S' }));
        assert.equals('village_tag', owned({ outing: true }));
        assert.equals('apron', owned({ worked: true }));
        assert.equals('first_coin', owned({ traded: true }));
        assert.equals('信物收藏（1／7）', keepsakeShelfText({ ...none, anyWin: true }).title);
    });

    suite.test('直橫向：內文不超框', () => withNodes(() => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const host = new Node('Host');
            host.addComponent(UITransform).setContentSize(w, h);
            openKeepsakeShelf(host, none);
            const popup = host.children[host.children.length - 1];
            const content = find(popup, 'Content')!.getComponent(UITransform)!;
            const text = find(popup, 'Text')!.getComponent(UITransform)!;
            assert.isTrue(text.width <= content.width && text.height <= content.height, `${w} 超框`);
            popup.destroy();
        }
    }));

    suite.test('大廳入口鈕：顯示件數、按了打開當下的清單', () => withNodes(() => {
        const hall = new Node('Hall');
        hall.addComponent(UITransform).setContentSize(390, 844);
        const parent = new Node('Parent');
        parent.addComponent(UITransform).setContentSize(390, 844);
        let facts = none;
        mountKeepsakeEntry(hall, parent, () => facts);
        mountKeepsakeEntry(hall, parent, () => facts);
        assert.equals(1, hall.children.length);
        facts = { ...none, anyWin: true };
        const button = find(hall, 'UiButton:lobby.keepsake')!;
        button.emit(Node.EventType.TOUCH_START);
        button.emit(Node.EventType.TOUCH_END);
        assert.equals(1, parent.children.length);
        parent.children[0].destroy();
    }));

    return suite;
}
