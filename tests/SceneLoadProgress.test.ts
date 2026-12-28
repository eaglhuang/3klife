// @spec-source → Issue #2074；PROG-2-2216
import { assert, TestSuite } from './TestRunner';
import { LoadProgressState, SCENE_LOAD_PROGRESS_CSS, sceneLoadState, SceneLoadProgress } from '../assets/scripts/shared/SceneLoadProgress';
import { readFileSync } from 'fs';
import { join } from 'path';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
export function createSceneLoadProgressSuite(): TestSuite {
    const suite = new TestSuite('SceneLoadProgress');
    suite.test('資源 callback 使用真實完成量，不靠計時器', () => {
        const p = new LoadProgressState(); p.begin('場景資源'); p.report(3, 8);
        assert.equals(3, p.completed); assert.equals(8, p.total); assert.contains(p.text, '37%');
    });
    suite.test('零總數、NaN callback 不造假百分比；未知總數保留完成計數', () => {
        const p = new LoadProgressState(); p.begin('大廳'); p.report(1, 0); p.report(NaN, 10); p.step();
        assert.equals(null, p.total); assert.equals(1, p.completed);
        assert.contains(p.text, '準備中：已完成 1 項'); assert.isFalse(p.text.includes('%'));
    });
    suite.test('已知階段的完成進度夾在0–100%，下一階段重新計數', () => {
        const p = new LoadProgressState(); p.begin('資源', 2); p.report(8, 2);
        assert.contains(p.text, '100%'); p.begin('戰鬥', 7); p.step();
        assert.contains(p.text, '14%'); assert.equals(1, p.completed);
    });
    suite.test('失敗保留明確錯誤、不再吃進度，重試才重設', () => {
        const p = new LoadProgressState(); p.begin('場景'); p.failed = true; p.step(); p.report(4, 4);
        assert.equals(0, p.completed); assert.contains(p.text, '載入失敗');
        p.begin('重試', 1); assert.isFalse(p.failed);
    });
    suite.test('沒有 document 的 native/headless 呼叫不拋錯且可以退場', () => {
        SceneLoadProgress.begin('測試', 7); SceneLoadProgress.step(); SceneLoadProgress.complete();
        assert.isFalse(sceneLoadState.active); SceneLoadProgress.step(); assert.equals(1, sceneLoadState.completed);
    });
    suite.test('DOM覆蓋層跨階段重用，未知總數為 indeterminate，ready 才移除', () => {
        const g = globalThis as any; const oldDocument = g.document;
        let attached = 0, removed = 0;
        const elements: any[] = [];
        g.document = { body: { appendChild() { attached++; } }, createElement(tag: string) {
            const el: any = { tag, style: {}, attrs: {}, append() {}, appendChild() {},
                setAttribute(k: string, v: string) { this.attrs[k] = v; },
                removeAttribute(k: string) { delete this[k]; }, remove() { removed++; } };
            elements.push(el); return el;
        } };
        try {
            SceneLoadProgress.begin('資源'); SceneLoadProgress.report(2, 4);
            const root = elements.find(e => e.id === 'scene-load-progress');
            const fill = elements.find(e => e.className === 'slp-fill');
            assert.equals('determinate', root.attrs['data-mode']); assert.equals('50%', fill.style.width);
            SceneLoadProgress.begin('大廳'); SceneLoadProgress.step();
            assert.equals(1, attached); assert.equals('indeterminate', root.attrs['data-mode']); assert.equals('', fill.style.width);
            SceneLoadProgress.complete(); assert.equals(1, removed);
        } finally { SceneLoadProgress.complete(); g.document = oldDocument; }
    });
    suite.test('精緻框＋漸層光棒：細框、6px 光棒、金色漸層與掃光，不用瀏覽器原生白底與 progress 元件 PROG-2-2230', () => {
        const css = SCENE_LOAD_PROGRESS_CSS;
        assert.contains(css, 'border:1px solid rgba(212,175,55');
        assert.contains(css, '.slp-track{position:relative;height:6px');
        assert.contains(css, 'linear-gradient(90deg,#7A5A12,#D4AF37');
        assert.contains(css, 'animation:slp-sweep');
        assert.contains(css, '[data-mode="indeterminate"] .slp-fill');
        const src = readFileSync(join(__dirname, '../assets/scripts/shared/SceneLoadProgress.ts'), 'utf8');
        assert.isFalse(src.includes("createElement('progress')"));
        assert.isFalse(src.includes("background: 'Canvas'"));
    });
    suite.test('場景接線覆蓋開始遊戲、真預載、大廳完成及戰鬥遮罩退場', () => {
        const read = (p: string) => readFileSync(join(__dirname, '../assets/scripts', p), 'utf8');
        assert.contains(read('core/managers/SceneManager.ts'), "SceneLoadProgress.begin('正在準備載入場景')");
        assert.contains(read('ui/scenes/LoadingScene.ts'), 'SceneLoadProgress.report(completedCount, totalCount)');
        assert.contains(readLobbySceneSources(), "SceneLoadProgress.begin(services().i18n.tr('ui.lobby.loading.preparing', '正在準備大廳'), 100)");
        assert.contains(readLobbySceneSources(), 'SceneLoadProgress.report(Math.floor(((index + 1) / mounts.length) * 80), 100)');
        const battle = read('battle/views/BattleScene.ts');
        assert.contains(battle, "SceneLoadProgress.begin(battleTr('battle.scene.preparing', '正在準備戰鬥'), 7)");
        assert.isTrue(battle.indexOf('SceneLoadProgress.complete()') < battle.indexOf('this._startupOpacity.opacity = 255'));
    });
    suite.test('背景載入從角落小條開始；正常 begin 重設為置中大條（PROG-2-9046）', () => {
        const p = new LoadProgressState(); p.compact = true; p.begin('大廳');
        assert.isFalse(p.compact);
        SceneLoadProgress.beginBackground('背景', 4); SceneLoadProgress.report(2, 4);
        assert.isTrue(sceneLoadState.compact); assert.contains(sceneLoadState.text, '50%');
        SceneLoadProgress.complete(); SceneLoadProgress.minimize();
        assert.isFalse(sceneLoadState.active);
    });
    suite.test('開場出現後縮小：保留同一階段計數、DOM 標記 data-compact', () => {
        const g = globalThis as any; const oldDocument = g.document;
        const elements: any[] = [];
        g.document = { body: { appendChild() {} }, createElement(tag: string) {
            const el: any = { tag, style: {}, attrs: {}, append() {}, appendChild() {},
                setAttribute(k: string, v: string) { this.attrs[k] = v; },
                removeAttribute(k: string) { delete this.attrs[k]; }, remove() {} };
            elements.push(el); return el;
        } };
        try {
            SceneLoadProgress.begin('正在準備大廳'); SceneLoadProgress.step();
            const root = elements.find(e => e.id === 'scene-load-progress');
            assert.equals(undefined, root.attrs['data-compact']);
            SceneLoadProgress.minimize(); SceneLoadProgress.step();
            assert.equals('1', root.attrs['data-compact']); assert.equals(2, sceneLoadState.completed);
            SceneLoadProgress.begin('下一場景');
            assert.equals(undefined, root.attrs['data-compact']);
        } finally { SceneLoadProgress.complete(); g.document = oldDocument; }
    });
    suite.test('小條樣式只靠 data-compact 切換，移到左下角細線，不佔右下角信箱', () => {
        assert.contains(SCENE_LOAD_PROGRESS_CSS, '[data-compact="1"]');
        assert.contains(SCENE_LOAD_PROGRESS_CSS, "left:8px");
        assert.notContains(SCENE_LOAD_PROGRESS_CSS, "right:12px");
    });
    return suite;
}
