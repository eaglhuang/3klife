// @spec-source → 1228-b 大廳小地圖：圖讀不到時仍有底色
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.join(__dirname, '..', 'assets/resources/ui-spec');
const read = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

function siblingsOf(node: any, name: string): any[] | null {
    const kids: any[] = node?.children ?? [];
    if (kids.some((c) => c.name === name)) return kids;
    for (const c of kids) {
        const hit = siblingsOf(c, name);
        if (hit) return hit;
    }
    return null;
}

export function createLobbyMapBaseFallbackSuite(): TestSuite {
    const suite = new TestSuite('LobbyMapBaseFallback（小地圖底色）');

    suite.test('三份版面：純色底墊在地圖圖片下面、同尺寸同位置', () => {
        for (const f of ['lobby-hall-screen.json', 'lobby-hall-screen.layout.json', 'lobby-hall-screen.layout.portrait.json']) {
            const layout = read(`layouts/${f}`);
            const kids = siblingsOf(layout.root ?? layout, 'LobbyHallScreen_div_53')!;
            const at = kids.findIndex((c) => c.name === 'LobbyHallScreen_div_53');
            const base = kids[at - 1];
            assert.equals('LobbyHallScreen_div_53_base', base.name, f);
            assert.equals(`${kids[at].width}x${kids[at].height}`, `${base.width}x${base.height}`, f);
            assert.equals(JSON.stringify(kids[at].widget ?? null), JSON.stringify(base.widget ?? null), f);
        }
        const slot = read('skins/lobby-hall-screen.skin.json').slots['auto.lobby-hall-screen.sandbox-base'];
        assert.equals('color-rect', slot.kind);
    });

    return suite;
}
