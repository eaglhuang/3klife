/**
 * 俘虜處置橫版版面守門（手機橫拿 892x412）：左人物右內容、四選項 2×2、按得到的大小至少 44 css px。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const file = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'layouts', 'prisoner-disposal-main.json');
const layout = JSON.parse(fs.readFileSync(file, 'utf8'));
const find = (n: any, id: string): any => {
    if (n.id === id) return n;
    for (const child of n.children ?? []) { const hit = find(child, id); if (hit) return hit; }
    return null;
};
const node = (id: string): any => { const hit = find(layout.root, id); assert.isTrue(!!hit, `缺節點 ${id}`); return hit; };

export function createPrisonerDisposalLandscapeLayoutSuite(): TestSuite {
    const suite = new TestSuite('PrisonerDisposalLandscapeLayout');

    suite.test('左邊人物、右邊內容，兩欄不重疊', () => {
        const portrait = node('dispPortraitFrame');
        assert.isTrue(portrait.widget.left + portrait.width <= node('dispRight').widget.left);
    });

    suite.test('四個選項排成 2×2', () => {
        const [a, b, c, d] = ['btnOptPersuade', 'btnOptRecruit', 'btnOptImprison', 'btnOptRelease'].map(node);
        assert.equals(a.widget.top, b.widget.top);
        assert.equals(c.widget.top, d.widget.top);
        assert.isTrue(c.widget.top >= a.widget.top + a.height);
        assert.equals(a.widget.left, c.widget.left);
        assert.equals(b.widget.left, d.widget.left);
    });

    suite.test('892x412 下每顆按鈕高度至少 44 css px', () => {
        const scale = Math.min(892 / layout.canvas.designWidth, 412 / layout.canvas.designHeight);
        for (const id of ['btnDispBack', 'btnOptPersuade', 'btnOptRecruit', 'btnOptImprison', 'btnOptRelease', 'btnDispGift', 'btnDispSecondary', 'btnDispPrimary']) {
            assert.isTrue(node(id).height * scale >= 44, `${id} 只有 ${(node(id).height * scale).toFixed(1)}px`);
        }
    });

    return suite;
}
