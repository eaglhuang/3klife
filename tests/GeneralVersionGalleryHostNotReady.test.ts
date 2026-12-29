/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
/**
 * GeneralVersionGalleryHostNotReady.test.ts — 版本圖鑑按鈕在畫面還沒掛好時，要說原因，不無聲返回。
 * 寫法與榮譽牆 openHonorWall 相同：host 為 null 時呼叫 ctx.showNotOpenYet() 一次。
 */
import { assert, TestSuite } from './TestRunner';
// 用 require（同 DeadButtons.test.ts）：靜態匯入會把 UIScreenPreviewHost 拉進 tsconfig.test 的型別檢查，產生既有的 TS2367
const { LobbyRecordsPanels } = require('../assets/scripts/ui/scenes/lobby/LobbyRecordsPanels');

function makeCtx(counter: { said: number; front: number }): any {
    return {
        showNotOpenYet: () => { counter.said++; },
        bringNodeToFront: () => { counter.front++; },
        mountPreviewScreenHost: async () => null,
        generals: () => [],
    };
}

function fakeHost(): any {
    return { node: { active: false }, binder: null };
}

export function createGeneralVersionGalleryHostNotReadySuite(): TestSuite {
    const suite = new TestSuite('GeneralVersionGalleryHostNotReady (版本圖鑑按了要有反應)');

    suite.test('galleryHost 為 null：說原因一次，不無聲返回', () => {
        const counter = { said: 0, front: 0 };
        const panels = new LobbyRecordsPanels(makeCtx(counter));
        assert.equals(null, panels.galleryHost);
        panels.openGeneralVersionGallery([], new Set<string>());
        assert.equals(1, counter.said, '應呼叫 showNotOpenYet 一次');
        assert.equals(0, counter.front, '沒有畫面就不該提到最前');
    });

    suite.test('提示與榮譽牆同一條路：同樣呼叫 showNotOpenYet 一次', () => {
        const gallery = { said: 0, front: 0 };
        const honor = { said: 0, front: 0 };
        new LobbyRecordsPanels(makeCtx(gallery)).openGeneralVersionGallery([], new Set<string>());
        new LobbyRecordsPanels(makeCtx(honor)).openHonorWall();
        assert.equals(honor.said, gallery.said, '版本圖鑑與榮譽牆提示次數一致');
    });

    suite.test('galleryHost 有值：照舊開頁，不提示', () => {
        const counter = { said: 0, front: 0 };
        const panels = new LobbyRecordsPanels(makeCtx(counter));
        const host = fakeHost();
        panels.galleryHost = host;
        panels.openGeneralVersionGallery([], new Set<string>());
        assert.equals(0, counter.said, '有畫面時不提示');
        assert.isTrue(host.node.active, '開頁：節點設為顯示');
        assert.equals(1, counter.front, '開頁：提到最前一次');
    });

    return suite;
}
