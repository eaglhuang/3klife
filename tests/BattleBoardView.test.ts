// @spec-source → docs/主戰場UI規格書.md §2.6 底部：輔助將領排；PROG-2-10567
/**
 * BattleBoardView.test.ts
 *
 * 鎖住戰場棋盤上移讓位的純邏輯：
 *  1. 資料檔與程式預設一致、壞欄位逐欄退回預設。
 *  2. 實測基準（1920x1080：棋盤由 y=0.25 到 1.02）會被縮進比例帶，最下排格下角不低於 bottomRatio、頂點不高於 topRatio。
 *  3. 棋盤與底圖是同一個相似變換：棋盤上任一點的新位置，對應到的底圖 uv 與舊位置的 uv 完全相同（格線貼底圖磚線）。
 *  4. 已在比例帶內、功能關閉、範圍無效時為恆等；縮放不放大、不低於下限。
 *  5. 視口寬高同比（長寬比不變），置中；接線（BattleScene 在背景載入後呼叫、SceneBackground 鏡射重複）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_BATTLE_BOARD_VIEW,
    boardViewTextureUv,
    computeBoardViewTransform,
    mapBoardViewPoint,
    parseBattleBoardViewConfig,
} from '../assets/scripts/core/systems/BattleBoardView';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CFG = DEFAULT_BATTLE_BOARD_VIEW;
/** 2026-12-02 實測：1920x1080 下棋盤最遠頂點 y=270px、最下排格下角 y=1102px */
const MEASURED = { top: 270 / 1080, bottom: 1102 / 1080 };
/** 常見畫面比例（寬x高）；Main Camera 為垂直 FOV，歸一化範圍與解析度無關，像素換算只為驗證落點 */
const RESOLUTIONS: Array<[number, number]> = [
    [812, 375], [667, 375], [844, 390], [932, 430],
    [1024, 768], [1280, 720], [1920, 1080], [2560, 1080],
];

export function createBattleBoardViewSuite(): TestSuite {
    const suite = new TestSuite('BattleBoardView (棋盤上移讓位 PROG-2-10567)');

    suite.test('資料檔與程式內預設一致；壞欄位逐欄退回預設', () => {
        const parsed = parseBattleBoardViewConfig(JSON.parse(read('assets/resources/data/battle-board-view.json')));
        assert.equals(JSON.stringify(CFG), JSON.stringify(parsed));
        const bad = parseBattleBoardViewConfig({ enabled: 'x', topRatio: 'a', bottomRatio: NaN, minScale: 5 });
        assert.equals(bad.enabled, CFG.enabled);
        assert.equals(bad.topRatio, CFG.topRatio);
        assert.equals(bad.bottomRatio, CFG.bottomRatio);
        assert.equals(bad.minScale, 1);
        const inverted = parseBattleBoardViewConfig({ topRatio: 0.8, bottomRatio: 0.3 });
        assert.equals(inverted.topRatio, CFG.topRatio);
        assert.equals(inverted.bottomRatio, CFG.bottomRatio);
        assert.equals(parseBattleBoardViewConfig(null).topRatio, CFG.topRatio);
    });

    suite.test('實測基準被縮進比例帶：最下排格下角不低於 bottomRatio、頂點不高於 topRatio', () => {
        const t = computeBoardViewTransform(MEASURED, CFG);
        assert.isFalse(t.identity);
        const top = mapBoardViewPoint(t, 0.5, MEASURED.top).y;
        const bottom = mapBoardViewPoint(t, 0.5, MEASURED.bottom).y;
        assert.isTrue(top >= CFG.topRatio - 1e-6, `top=${top}`);
        assert.isTrue(bottom <= CFG.bottomRatio + 1e-6, `bottom=${bottom}`);
        assert.isTrue(t.scale < 1 && t.scale >= CFG.minScale);
        // 底排頂緣約 y=970px：最下排格下角要落在其上
        assert.isTrue(bottom * 1080 <= 970, `bottomPx=${bottom * 1080}`);
    });

    suite.test('棋盤與底圖同一個相似變換：新位置對應的 uv 等於舊位置的 uv', () => {
        const t = computeBoardViewTransform(MEASURED, CFG);
        for (const [x, y] of [[0.1, 0.3], [0.5, 0.5], [0.9, 0.95], [0.33, 1.02], [0.5, 0.25]]) {
            const p = mapBoardViewPoint(t, x, y);
            const uv = boardViewTextureUv(t, p.x, p.y);
            assert.isTrue(Math.abs(uv.u - x) < 1e-9, `u ${uv.u} vs ${x}`);
            assert.isTrue(Math.abs(uv.v - y) < 1e-9, `v ${uv.v} vs ${y}`);
        }
    });

    suite.test('視口寬高同比（長寬比不變）、水平置中，且與變換一致', () => {
        const t = computeBoardViewTransform(MEASURED, CFG);
        assert.equals(t.viewport.width, t.viewport.height);
        assert.isTrue(Math.abs(t.viewport.x + t.viewport.width / 2 - 0.5) < 1e-9);
        // 視口上緣（Cocos y 由下算）對應原畫面 y=0 的新位置
        const topNew = mapBoardViewPoint(t, 0.5, 0).y;
        assert.isTrue(Math.abs(1 - (t.viewport.y + t.viewport.height) - topNew) < 1e-9);
        const bottomNew = mapBoardViewPoint(t, 0.5, 1).y;
        assert.isTrue(Math.abs(1 - t.viewport.y - bottomNew) < 1e-9);
    });

    suite.test('已在比例帶內、功能關閉、範圍無效時為恆等', () => {
        const inside = computeBoardViewTransform({ top: 0.3, bottom: 0.85 }, CFG);
        assert.isTrue(inside.identity);
        assert.equals(inside.scale, 1);
        assert.equals(inside.tilingOffset.join(','), '1,1,0,0');
        assert.equals(`${inside.viewport.x},${inside.viewport.y},${inside.viewport.width},${inside.viewport.height}`, '0,0,1,1');
        assert.isTrue(computeBoardViewTransform(MEASURED, { ...CFG, enabled: false }).identity);
        assert.isTrue(computeBoardViewTransform({ top: 0.5, bottom: 0.5 }, CFG).identity);
        assert.isTrue(computeBoardViewTransform({ top: NaN, bottom: 1 }, CFG).identity);
    });

    suite.test('縮放不放大、不低於下限；過窄的棋盤範圍夾在下限', () => {
        const huge = computeBoardViewTransform({ top: 0, bottom: 3 }, CFG);
        assert.equals(huge.scale, CFG.minScale);
        const slightlyOver = computeBoardViewTransform({ top: 0.3, bottom: 1.0 }, CFG);
        // 期望值由設定算：比例帶高度 ÷ 棋盤範圍高度（0.9 只是舊設定下的「略小」示意，不是字體或點擊範圍的下限；真正的下限是 minScale）
        const expected = (CFG.bottomRatio - CFG.topRatio) / (1.0 - 0.3);
        assert.isTrue(slightlyOver.scale < 1 && slightlyOver.scale >= CFG.minScale);
        assert.isTrue(Math.abs(slightlyOver.scale - expected) < 1e-9, `scale ${slightlyOver.scale} 應為 ${expected}`);
        // 比例帶比棋盤寬時不放大：只在上緣超出時平移
        const above = computeBoardViewTransform({ top: 0.1, bottom: 0.5 }, CFG);
        assert.equals(above.scale, 1);
        assert.isTrue(Math.abs(mapBoardViewPoint(above, 0.5, 0.1).y - CFG.topRatio) < 1e-9);
        const below = computeBoardViewTransform({ top: 0.4, bottom: 0.95 }, CFG);
        assert.equals(below.scale, 1);
        assert.isTrue(Math.abs(mapBoardViewPoint(below, 0.5, 0.95).y - CFG.bottomRatio) < 1e-9);
    });

    suite.test('接線：背景載入後套用、底圖鏡射重複、參數不寫死像素', () => {
        const scene = read('assets/scripts/battle/views/BattleScene.ts');
        assert.contains(scene, 'applyBoardViewLayout(this.node.scene!, this.boardRenderer, this.sceneBackground)');
        const bg = read('assets/scripts/battle/views/SceneBackground.ts');
        assert.contains(bg, 'MIRRORED_REPEAT');
        assert.contains(bg, 'tilingOffset');
        const setup = read('assets/scripts/battle/views/BattleSceneSetup.ts');
        assert.contains(setup, 'BATTLE_BOARD_VIEW_PATH');
        assert.contains(setup, 'bg?.applyBoardView(t)');
    });

    suite.test('常見畫面比例：實測基準的縮放與落點都落在無 HUD 帶內（像素換算）、視口不變形', () => {
        const t = computeBoardViewTransform(MEASURED, CFG);
        for (const [w, h] of RESOLUTIONS) {
            const label = `${w}x${h}`;
            const topPx = mapBoardViewPoint(t, 0.5, MEASURED.top).y * h;
            const bottomPx = mapBoardViewPoint(t, 0.5, MEASURED.bottom).y * h;
            assert.isTrue(topPx >= CFG.topRatio * h - 1e-6, `${label} top=${topPx}`);
            assert.isTrue(bottomPx <= CFG.bottomRatio * h + 1e-6, `${label} bottom=${bottomPx}`);
            assert.isTrue(topPx >= 0 && bottomPx <= h, `${label} 超出畫面`);
            assert.isTrue(t.scale > CFG.minScale, `${label} 未觸及 minScale 下限`);
            const pxW = t.viewport.width * w;
            const pxH = t.viewport.height * h;
            assert.isTrue(Math.abs(pxW / pxH - w / h) < 1e-9, `${label} 視口長寬比變形`);
        }
    });

    suite.test('minScale 下限邊界：棋盤範圍不超過 band/minScale 時仍完整落在無 HUD 帶內', () => {
        const band = CFG.bottomRatio - CFG.topRatio;
        const span = (band / CFG.minScale) * 0.999;
        const bottom = 0.25 + span;
        const t = computeBoardViewTransform({ top: 0.25, bottom }, CFG);
        assert.isFalse(t.identity);
        assert.isTrue(t.scale > CFG.minScale);
        assert.isTrue(mapBoardViewPoint(t, 0.5, 0.25).y >= CFG.topRatio - 1e-6);
        assert.isTrue(mapBoardViewPoint(t, 0.5, bottom).y <= CFG.bottomRatio + 1e-6);
    });

    return suite;
}
