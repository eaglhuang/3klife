// @spec-source → 開場六立繪離開亮相頁就還（1228-b 第一年貼圖報告）
import { assert, TestSuite } from './TestRunner';
import { PortraitBorrows } from '../assets/scripts/ui/core/PortraitBorrows';

export function createOpeningPortraitReleaseSuite(): TestSuite {
    const suite = new TestSuite('開場立繪借還');
    const log: string[] = [];
    let settle: Array<() => void> = [];
    const borrow = (id: string) => new Promise<{ frame: never; release: () => void }>((resolve) => {
        settle.push(() => resolve({ frame: id as never, release: () => { log.push(id); } }));
    });

    suite.test('同一位只借一次；離開時各還一次，重複還無效', async () => {
        log.length = 0; settle = [];
        const art = new PortraitBorrows(borrow);
        const a = art.load('a'), again = art.load('a'), b = art.load('b');
        assert.equals(2, settle.length);
        settle.forEach((go) => go());
        assert.equals('a,a,b', (await Promise.all([a, again, b])).join());
        art.releaseAll();
        art.releaseAll();
        assert.equals('a,b', log.join());
    });

    suite.test('還掉之後才載到的：當場還、回 null；之後可以再借', async () => {
        log.length = 0; settle = [];
        const art = new PortraitBorrows(borrow);
        const late = art.load('a');
        art.releaseAll();
        settle[0]();
        assert.equals(null, await late);
        assert.equals('a', log.join());
        void art.load('a');
        assert.equals(2, settle.length);
    });

    suite.test('大廳接線：亮相頁用同一份借用，離開與銷毀都還', () => {
        const lobby = require('fs').readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8') as string;
        for (const piece of ['this._showcaseArt.load(entry.generalId)', 'this._releaseShowcaseArt();', '(key) => this._showcaseArt.load(key)', 'this._showcaseArt.releaseAll();']) {
            assert.isTrue(lobby.includes(piece), piece);
        }
    });

    return suite;
}
