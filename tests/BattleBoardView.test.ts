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
    backgroundNeedsMirror,
    backgroundSideShadeAlpha,
    computeBackgroundMeshScale,
    computeBackgroundTilingOffset,
    computeBackgroundWideFactor,
    BG_DESIGN_ASPECT,
    type BoardViewTransform,
} from '../assets/scripts/core/systems/BattleBoardView';
import { coverFitSize } from '../assets/scripts/ui/core/LoadingBackgroundFit';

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

    suite.test('兩側暗漸層：原圖範圍內不變暗，鏡射補邊往外漸暗；16:9 整片不變暗', () => {
        for (const x of [0, 0.5, 1]) assert.equals(backgroundSideShadeAlpha(x, 1, 0), 0);
        const [tx, , ox] = computeBackgroundTilingOffset(null, 1.25); // 原圖佔畫面 0.1～0.9
        assert.equals(backgroundSideShadeAlpha(0.11, tx, ox), 0);
        assert.equals(backgroundSideShadeAlpha(0.89, tx, ox), 0);
        assert.isTrue(backgroundSideShadeAlpha(0.07, tx, ox) > 0);
        assert.isTrue(backgroundSideShadeAlpha(0, tx, ox) > backgroundSideShadeAlpha(0.07, tx, ox));
        assert.isTrue(Math.abs(backgroundSideShadeAlpha(0, tx, ox) - backgroundSideShadeAlpha(1, tx, ox)) < 1e-9);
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

    // ─── 寬視窗底圖對齊：底圖不放大、棋盤與底圖座標一致 ───

    /** 模型：世界座標（orthoHeight=1，可視高 2）→ 底圖貼圖座標；Quad 為單位方形（uv 0..1，中心在原點） */
    const texCoord = (quad: readonly number[], tiling: readonly number[], X: number, Y: number) => {
        const u = X / quad[0] + 0.5;
        const v = Y / quad[1] + 0.5;
        return { u: u * tiling[0] + tiling[2], v: v * tiling[1] + tiling[3] };
    };
    /** 舊做法：底圖隨寬度等比放大（cover），高度跟著放大；tiling 只用棋盤變換 */
    const oldQuad = (a: number): [number, number] => {
        const k = Math.max(1, a / BG_DESIGN_ASPECT);
        return [2 * BG_DESIGN_ASPECT * k, -2 * k];
    };
    const fakeBoard = (tiling: [number, number, number, number]): BoardViewTransform => ({
        identity: false,
        scale: 1 / tiling[0],
        offsetY: 0,
        viewport: { x: 0, y: 0, width: 1, height: 1 },
        tilingOffset: tiling,
    });
    /** 中央 16:9 區域（X∈[-16/9,16/9]、Y∈[-1,1]）內的取樣點 */
    const CENTER_SAMPLES: Array<[number, number]> = [];
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 6; j++) {
        CENTER_SAMPLES.push([-BG_DESIGN_ASPECT + (2 * BG_DESIGN_ASPECT * i) / 8, -1 + (2 * j) / 6]);
    }
    const WIDE_ASPECTS = [2.2222, 2.0, 21 / 9, 2.4];
    const BOARD_CASES: Array<{ label: string; t: BoardViewTransform | null }> = [
        { label: '無棋盤變換', t: null },
        { label: '有棋盤變換', t: computeBoardViewTransform(MEASURED, CFG) },
    ];

    suite.test('k=1（窄於或等於 16:9）：與原本 cover 縮放一致，tiling 與棋盤變換完全相同', () => {
        for (const a of [1.0, 1.2, 4 / 3, BG_DESIGN_ASPECT]) {
            assert.equals(1, computeBackgroundWideFactor(a));
            const cover = coverFitSize(16, 9, a, 1);
            const s = computeBackgroundMeshScale(1);
            assert.isTrue(Math.abs(s[0] - 2 * cover.width) < 1e-9, `a=${a} 寬`);
            assert.isTrue(Math.abs(s[1] + 2 * cover.height) < 1e-9, `a=${a} 高`);
            assert.isTrue(s[2] === 1);
            assert.equals(JSON.stringify([1, 1, 0, 0]), JSON.stringify(computeBackgroundTilingOffset(null, 1)));
            assert.isFalse(backgroundNeedsMirror(null, 1));
            const t = computeBoardViewTransform(MEASURED, CFG);
            assert.equals(JSON.stringify(t.tilingOffset), JSON.stringify(computeBackgroundTilingOffset(t, 1)));
            assert.isTrue(backgroundNeedsMirror(t, 1));
        }
        assert.equals(1, computeBackgroundWideFactor(NaN));
        assert.equals(1, computeBackgroundWideFactor(0));
    });

    suite.test('寬視窗 k：a=2.2222 時 tiling 換算為 [1.48585, 1.18868, -0.242926, -0.064508]（棋盤變換 [1.18868,1.18868,-0.094341,-0.064508]）', () => {
        const k = computeBackgroundWideFactor(2.2222);
        assert.isTrue(Math.abs(k - 1.25) < 1e-3, `k=${k}`);
        const board = fakeBoard([1.18868, 1.18868, -0.094341, -0.064508]);
        const got = computeBackgroundTilingOffset(board, k);
        const want = [1.48585, 1.18868, -0.242926, -0.064508];
        for (let i = 0; i < 4; i++) {
            assert.isTrue(Math.abs(got[i] - want[i]) < 1e-4, `[${i}] got=${got[i]} want=${want[i]}`);
        }
        // 底圖高度不放大：Quad 高度維持 2，寬度 = 2*16/9*k
        const s = computeBackgroundMeshScale(k);
        assert.isTrue(Math.abs(s[1] + 2) < 1e-12);
        assert.isTrue(Math.abs(s[0] - 2 * BG_DESIGN_ASPECT * k) < 1e-12);
        assert.isTrue(backgroundNeedsMirror(null, k));
    });

    suite.test('不變量（新做法）：寬視窗下，中央 16:9 區域同一螢幕位置的貼圖座標與 k=1 相同', () => {
        for (const a of WIDE_ASPECTS) {
            const k = computeBackgroundWideFactor(a);
            assert.isTrue(k > 1, `a=${a} 應為寬視窗`);
            for (const { label, t } of BOARD_CASES) {
                const ref = { q: computeBackgroundMeshScale(1), tl: computeBackgroundTilingOffset(t, 1) };
                const wide = { q: computeBackgroundMeshScale(k), tl: computeBackgroundTilingOffset(t, k) };
                for (const [X, Y] of CENTER_SAMPLES) {
                    const r = texCoord(ref.q, ref.tl, X, Y);
                    const w = texCoord(wide.q, wide.tl, X, Y);
                    assert.isTrue(Math.abs(r.u - w.u) < 1e-9 && Math.abs(r.v - w.v) < 1e-9,
                        `${label} a=${a} (${X},${Y}) ref=${r.u},${r.v} wide=${w.u},${w.v}`);
                }
            }
        }
    });

    suite.test('不變量在舊做法下不成立（確認測試確實能抓到錯位）', () => {
        for (const a of WIDE_ASPECTS) {
            let maxDiff = 0;
            for (const { t } of BOARD_CASES) {
                const ref = { q: computeBackgroundMeshScale(1), tl: computeBackgroundTilingOffset(t, 1) };
                const oldTl = t ? t.tilingOffset : [1, 1, 0, 0];
                for (const [X, Y] of CENTER_SAMPLES) {
                    const r = texCoord(ref.q, ref.tl, X, Y);
                    const o = texCoord(oldQuad(a), oldTl, X, Y);
                    maxDiff = Math.max(maxDiff, Math.abs(r.u - o.u), Math.abs(r.v - o.v));
                }
            }
            assert.isTrue(maxDiff > 0.01, `a=${a} 舊做法應錯位，maxDiff=${maxDiff}`);
        }
    });

    suite.test('視窗從寬變回窄：tiling 與 mesh 還原為 k=1 結果，不需鏡射', () => {
        const t = computeBoardViewTransform(MEASURED, CFG);
        const k = computeBackgroundWideFactor(2.2222);
        assert.isTrue(computeBackgroundTilingOffset(t, k)[0] !== t.tilingOffset[0]);
        const back = computeBackgroundWideFactor(1.5);
        assert.equals(1, back);
        assert.equals(JSON.stringify(t.tilingOffset), JSON.stringify(computeBackgroundTilingOffset(t, back)));
        assert.equals(JSON.stringify([1, 1, 0, 0]), JSON.stringify(computeBackgroundTilingOffset(null, back)));
        assert.isFalse(backgroundNeedsMirror(null, back));
        assert.isTrue(backgroundNeedsMirror(null, computeBackgroundWideFactor(2.2222)));
    });

    return suite;
}
