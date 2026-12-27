/** 沒打開的畫面不先載背景大圖；關閉中的書院彈窗不掛宿主。假引擎。 */
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { UIPreviewBuilder } from '../assets/scripts/ui/core/UIPreviewBuilder';

export function createLazyPageArtSuite(): TestSuite {
    const suite = new TestSuite('開頁才載的圖');

    suite.test('畫面沒顯示時不載背景圖，第一次顯示才載、只載一次', async () => {
        const resource = services().resource as any;
        const oldJson = resource.loadJson, oldFrame = resource.loadSpriteFrame;
        const loaded: string[] = [];
        resource.loadJson = async () => ({ screens: { s: 'b' }, backdrops: { b: { sprite: 'sprites/bg', replaceFillCoverRatio: 1 } } });
        resource.loadSpriteFrame = async (path: string) => { loaded.push(path); return null; };
        try {
            const listeners = new Set<() => void>();
            const host: any = { activeInHierarchy: false, on: (_e: string, f: () => void) => listeners.add(f), off: (_e: string, f: () => void) => listeners.delete(f), getChildByName: () => null };
            const builder = Object.create(UIPreviewBuilder.prototype) as any;
            builder._pendingBackdrops = new Map();
            await builder._applyScreenBackdrop('s', host, { isValid: true }, 100, 100);
            await builder._applyScreenBackdrop('s', host, { isValid: true }, 100, 100);
            assert.equals(loaded.length, 0);
            assert.equals(listeners.size, 1, '重建畫面不重複掛監聽');
            host.activeInHierarchy = true;
            for (const f of Array.from(listeners)) f();
            await Promise.resolve();
            assert.equals(loaded.join(), 'sprites/bg');
            assert.equals(listeners.size, 0);
        } finally {
            resource.loadJson = oldJson;
            resource.loadSpriteFrame = oldFrame;
        }
    });

    suite.test('書院季事件彈窗旗標關閉時不掛宿主', () => {
        const src = require('fs').readFileSync('assets/scripts/ui/core/AcademyFlowController.ts', 'utf8') as string;
        assert.isTrue(src.includes('if (ACADEMY_EVENT_POPUP_ENABLED && this._deps.mountEventHost)'));
    });

    return suite;
}
