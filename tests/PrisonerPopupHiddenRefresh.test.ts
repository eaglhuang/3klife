/**
 * 大廳「監獄處置」窗關掉後，不可再借底圖（gov_prison）：關窗後的回呼（finally／頓悟回答後）不能把大圖重新借出來。
 * 開窗時仍要借（非回歸）。
 */
import { TestSuite, assert } from './TestRunner';

export function createPrisonerPopupHiddenRefreshSuite(): TestSuite {
    const suite = new TestSuite('PrisonerPopupHiddenRefresh (關窗後不再借底圖)');

    function harness(): { scene: any; acquired: () => number; restore: () => void } {
        const cache = require('../assets/scripts/core/bigimage/BigImageLoaderCc').getBigImageCache();
        const realAcquire = cache.acquire;
        let n = 0;
        cache.acquire = () => { n += 1; return { released: false, asset: null, displayAsset: null, release: () => undefined }; };
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype);
        const sprite = { isValid: true, spriteFrame: null, sizeMode: 0, node: { parent: null, getComponent: () => null, setPosition: () => undefined } };
        // 假 binder：只實作底圖需要的 getSprite；其餘呼叫給空操作
        const binder = new Proxy({}, {
            get: (_t, name: string) => {
                if (name === 'getSprite') return (id: string) => (id === 'dispBackdrop' ? sprite : null);
                if (name.startsWith('get')) return () => null;
                return () => undefined;
            },
        });
        const view = { texts: {}, actives: {}, enabled: {}, targetUid: null, fills: {}, heads: {} };
        scene._prisonerHost = { node: { active: true, name: 'PrisonerPopupHost' }, binder };
        scene._prisoner = { getView: () => view };
        scene._prisonerArt = null;
        scene._dropFramePortraits = () => undefined;
        scene._afterPrisonerClosed = () => undefined;
        return { scene, acquired: () => n, restore: () => { cache.acquire = realAcquire; } };
    }

    suite.test('開窗時借底圖；關窗後的刷新不再借（回呼不可把大圖借回來）', () => {
        const h = harness();
        try {
            const s = h.scene;
            s._refreshPrisonerPopup();
            assert.equals(1, h.acquired(), '開著時借一張底圖');
            s._closePrisonerPopup();
            assert.isTrue(s._prisonerArt === null, '關窗後歸還');
            const before = h.acquired();
            s._refreshPrisonerPopup();
            assert.equals(before, h.acquired(), '關窗後的刷新不再借');
            assert.isTrue(s._prisonerArt === null, '關窗後不持有底圖');
        } finally { h.restore(); }
    });

    return suite;
}
