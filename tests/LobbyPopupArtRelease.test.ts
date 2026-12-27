// @spec-source → 大廳彈窗關掉只是隱藏：大立繪要歸還
import { assert, TestSuite } from './TestRunner';

export function createLobbyPopupArtReleaseSuite(): TestSuite {
    const suite = new TestSuite('大廳彈窗立繪歸還');
    const load = () => require('../assets/scripts/ui/core/AvatarBorrows');
    const fakeSprite = () => ({ isValid: true, spriteFrame: null as unknown, node: { isValid: true, on: () => undefined } as any });

    suite.test('關窗：歸還一次、畫面清掉；重開可再借', async () => {
        const { borrowInto, dropSpriteBorrow } = load();
        const sprite = fakeSprite();
        let released = 0;
        const borrow = async () => ({ frame: {} as any, release: () => { released++; } });
        sprite.spriteFrame = await borrowInto(sprite.node, borrow);
        dropSpriteBorrow(sprite as any);
        dropSpriteBorrow(sprite as any);
        assert.equals(1, released);
        assert.equals(null, sprite.spriteFrame);
        sprite.spriteFrame = await borrowInto(sprite.node, borrow);
        assert.isTrue(sprite.spriteFrame !== null);
    });

    suite.test('還在載就關窗：晚到的圖當場歸還、不套上去', async () => {
        const { borrowInto, dropSpriteBorrow } = load();
        const sprite = fakeSprite();
        let released = 0, resolve!: (v: unknown) => void, applied = false;
        void borrowInto(sprite.node, () => new Promise((r) => { resolve = r; })).then(() => { applied = true; });
        dropSpriteBorrow(sprite as any);
        resolve({ frame: {}, release: () => { released++; } });
        await new Promise((r) => setImmediate(r));
        assert.equals(1, released);
        assert.isFalse(applied);
    });

    suite.test('指定路徑的圖：節點銷毀時歸還同一份', async () => {
        const { borrowFrameInto } = load();
        const handlers: Array<() => void> = [];
        const node = { isValid: true, on: (_e: string, fn: () => void) => handlers.push(fn) } as any;
        const released: string[] = [];
        const res = { loadSpriteFrame: async (p: string) => ({ p }), releaseSpriteFrame: (p: string) => { released.push(p); } };
        assert.isTrue(!!(await borrowFrameInto(node, res, 'a/b')));
        handlers.forEach((fn) => fn());
        assert.equals('a/b', released.join());
    });

    suite.test('各彈窗的關閉路徑都有歸還', () => {
        const fs = require('fs');
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8') as string;
        const bag = fs.readFileSync('assets/scripts/ui/scenes/lobby/LobbyBagPanels.ts', 'utf8') as string;
        const after = (src: string, head: string) => src.slice(src.indexOf(head), src.indexOf(head) + 700);
        assert.isTrue(after(lobby, 'private _closeRedFaceShowcase').includes("_dropFramePortraits('redFace'"));
        assert.isTrue(after(lobby, 'private _closePrisonerPopup').includes("_dropFramePortraits('prisoner'"));
        assert.isTrue(after(lobby, "buttonId: 'btnCloseDestiny'").includes('releaseDestinyShopArt'));
        assert.isTrue(after(bag, 'private closeDuplicatePullPopup').includes("getSprite('dupHeroPortrait')"));
    });

    return suite;
}
