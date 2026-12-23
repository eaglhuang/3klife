/**
 * WebBuildGuard.test.ts — 打包後防呆（tools_node/web-build-guard.js）：樣板、responsive-frame.js、寫死寬高。
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const guard = require('../tools_node/web-build-guard.js') as {
    checkWebBuildIndexHtml(html: string): { ok: boolean; problems: string[] };
};

const GOOD_HTML = `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0}#GameDiv{width:100%;height:100%}</style>
</head><body>
<div id="web-boot-backdrop" aria-hidden="true"></div>
<div id="web-boot-progress" style="position:fixed;left:10%;right:10%;bottom:12%;font:16px/1.6 sans-serif">正在啟動</div>
<div id="GameDiv" cc_exact_fit_screen="false"><canvas id="GameCanvas" tabindex="0"></canvas></div>
<script src="cocos.js"></script>
<script src="responsive-frame.js"></script>
</body></html>`;

export function createWebBuildGuardSuite(): TestSuite {
    const suite = new TestSuite('WebBuildGuard (打包後防呆：樣板／responsive-frame／寫死寬高)');

    suite.test('合格：有樣板、有 responsive-frame.js、無寫死寬高', () => {
        const r = guard.checkWebBuildIndexHtml(GOOD_HTML);
        assert.isTrue(r.ok);
        assert.equals(0, r.problems.length);
    });

    suite.test('缺 web-boot-backdrop 就失敗，原因提到樣板', () => {
        const r = guard.checkWebBuildIndexHtml(GOOD_HTML.replace('<div id="web-boot-backdrop" aria-hidden="true"></div>', ''));
        assert.isFalse(r.ok);
        assert.equals(1, r.problems.length);
        assert.isTrue(r.problems[0].includes('web-boot-backdrop'));
    });

    suite.test('缺 responsive-frame.js 引用就失敗，原因提到引用', () => {
        const r = guard.checkWebBuildIndexHtml(GOOD_HTML.replace('<script src="responsive-frame.js"></script>', ''));
        assert.isFalse(r.ok);
        assert.equals(1, r.problems.length);
        assert.isTrue(r.problems[0].includes('responsive-frame.js'));
    });

    suite.test('canvas 寫死 width／height 屬性（Cocos 1280x960）就失敗', () => {
        const r = guard.checkWebBuildIndexHtml(GOOD_HTML.replace('<canvas id="GameCanvas" tabindex="0">', '<canvas id="GameCanvas" width="1280" height="960">'));
        assert.isFalse(r.ok);
        assert.equals(1, r.problems.length);
        assert.isTrue(r.problems[0].includes('寫死'));
    });

    suite.test('style 屬性或 <style> 內寫死 px 寬高就失敗；max-width 與百分比不算', () => {
        const inline = guard.checkWebBuildIndexHtml(GOOD_HTML.replace('font:16px/1.6 sans-serif"', 'width:1280px;font:16px/1.6 sans-serif"'));
        assert.isFalse(inline.ok);
        const block = guard.checkWebBuildIndexHtml(GOOD_HTML.replace('#GameDiv{width:100%;height:100%}', '#GameDiv{width:1280px;height:960px}'));
        assert.isFalse(block.ok);
        const allowed = guard.checkWebBuildIndexHtml(GOOD_HTML.replace('body{margin:0}', 'body{max-width:1280px;margin:0}'));
        assert.isTrue(allowed.ok);
    });

    suite.test('viewport meta 寫死數字寬度就失敗', () => {
        const r = guard.checkWebBuildIndexHtml(GOOD_HTML.replace('content="width=device-width,initial-scale=1"', 'content="width=1280"'));
        assert.isFalse(r.ok);
        assert.equals(1, r.problems.length);
    });

    return suite;
}
