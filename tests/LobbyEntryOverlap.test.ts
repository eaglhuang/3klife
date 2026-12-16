import assert from 'node:assert/strict';
import { lobbyEntryRects, type LobbyRect, type EntryOrientation } from '../assets/scripts/ui/core/LobbyEntryLayout';
import { TestSuite } from './TestRunner';

function overlap(a: LobbyRect, b: LobbyRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function createLobbyEntryOverlapSuite(): TestSuite {
    const suite = new TestSuite('LobbyEntryOverlap');
    const cases: Array<{ name: string; o: EntryOrientation; w: number; h: number }> = [
        { name: '橫式 1920x1080', o: 'landscape', w: 1920, h: 1080 },
        { name: '橫式 1280x720（同比例）', o: 'landscape', w: 1280, h: 720 },
    // 直式：榮譽牆入口收進 ☰（#4622），不在大廳浮動，所以不列入
    ];
    // 預告字：第一年有（剛解鎖逛逛鈕時還在）；有紀錄後沒有（關掉紅顏池後回到大廳多半是這個狀態）
    for (const c of cases) {
        for (const hintVisible of [true, false]) {
            suite.test(`${c.name}｜預告${hintVisible ? '顯示' : '隱藏'}：榮譽牆鈕與預告不壓「出去逛逛」`, () => {
                const r = lobbyEntryRects(c.w, c.h, c.o, hintVisible);
                assert.equal(overlap(r.honor, r.street), false, '榮譽牆鈕壓到出去逛逛');
                if (r.hint) assert.equal(overlap(r.hint, r.street), false, '榮譽牆預告壓到出去逛逛');
                if (r.hint) assert.equal(overlap(r.hint, r.honor), false, '預告壓到自己的按鈕');
            });
        }
    }
    suite.test('橫式榮譽牆入口與預告完整留在畫面內', () => {
        const r = lobbyEntryRects(1920, 1080, 'landscape', true);
        assert.ok(r.honor.x >= 0 && r.honor.x + r.honor.w <= 1920);
        assert.ok(r.hint && r.hint.x >= 0 && r.hint.y + r.hint.h <= 1080);
    });
    return suite;
}
