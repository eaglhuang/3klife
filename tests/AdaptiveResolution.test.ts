/**
 * AdaptiveResolution.test.ts — 依視窗比例選縮放策略（PROG-2-1626）
 *
 * Unity 對照：像 CanvasScaler 的 Match Width Or Height，窄螢幕對齊寬、寬螢幕對齊高。
 */
import { assert, TestSuite } from './TestRunner';
import { ResolutionPolicy, view } from 'cc';
import { installAdaptiveResolution, noteAppliedResolutionPolicy, pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';

export function createAdaptiveResolutionSuite(): TestSuite {
    const suite = new TestSuite('AdaptiveResolution (窄視窗不裁左右)');

    suite.test('比 16:9 窄（4:3）改固定寬度，左上返回鍵與姓名欄不被裁掉', () => {
        assert.equals(ResolutionPolicy.FIXED_WIDTH, pickResolutionPolicy(800, 600, 1920, 1080));
    });

    suite.test('剛好 16:9 或更寬維持固定高度', () => {
        assert.equals(ResolutionPolicy.FIXED_HEIGHT, pickResolutionPolicy(1920, 1080, 1920, 1080));
        assert.equals(ResolutionPolicy.FIXED_HEIGHT, pickResolutionPolicy(2560, 1080, 1920, 1080));
    });

    suite.test('尺寸未就緒（0）時退回固定高度', () => {
        assert.equals(ResolutionPolicy.FIXED_HEIGHT, pickResolutionPolicy(0, 0, 1920, 1080));
    });

    suite.test('別處改過策略後，視窗由 547 縮到 375 寬仍會改成固定寬度（不裁左右）', () => {
        const v = view as unknown as Record<string, unknown>;
        const keys = ['getFrameSize', 'getDesignResolutionSize', 'setResolutionPolicy', 'on'];
        const saved = keys.map((k) => [k, Object.getOwnPropertyDescriptor(v, k)] as const);
        let frame = { width: 547, height: 818 };
        let design = { width: 1920, height: 1080 };
        const applied: number[] = [];
        const resize: Array<() => void> = [];
        v.getFrameSize = () => frame;
        v.getDesignResolutionSize = () => design;
        v.setResolutionPolicy = (p: number) => { applied.push(p); };
        v.on = (_e: string, cb: () => void) => { resize.push(cb); };
        try {
            installAdaptiveResolution(); // 橫式設計稿 → 固定寬
            assert.equals(ResolutionPolicy.FIXED_WIDTH, applied[applied.length - 1]);
            // 方向管理器改成直式設計稿（547x818 → 固定高）
            design = { width: 1080, height: 1920 };
            noteAppliedResolutionPolicy(pickResolutionPolicy(547, 818, 1080, 1920));
            const before = applied.length;
            frame = { width: 375, height: 812 };
            resize.forEach((cb) => cb());
            assert.equals(before + 1, applied.length, '策略要重設一次');
            assert.equals(ResolutionPolicy.FIXED_WIDTH, applied[applied.length - 1]);
        } finally {
            for (const [k, d] of saved) { if (d) Object.defineProperty(v, k, d); else delete v[k]; }
        }
    });

    return suite;
}
