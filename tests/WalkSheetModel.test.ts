/** WalkSheetModel — 走路格圖純函式：設定查找、動作退回、循環、格矩形、排版、貼圖估算（設定皆為測試內字面量，不讀圖檔） */
import { assert, TestSuite } from './TestRunner';
import {
    findWalkSheet, isValidWalkSheet, resolveWalkClip, walkFrameIndex, walkFrameRect, walkSheetLayout, walkSheetTextureMB,
    type WalkSheetConfig, type WalkSheetManifest,
} from '../assets/scripts/shared/presentation/anim/WalkSheetModel';

/** 關羽：5 欄，idle 0～5、walk 6～13 */
const GUAN: WalkSheetConfig = {
    image: 'life/walk/guan_yu_walk_sheet/texture',
    cellW: 200, cellH: 300, cols: 5, footY: 296, centerX: 100, bodyH: 256,
    clips: { idle: { start: 0, count: 6, fps: 3 }, walk: { start: 6, count: 8, fps: 6.67 } },
};

/** Codex 式：只有 walk 6 格一排，沒有 idle */
const CODEX: WalkSheetConfig = {
    image: 'life/walk/codex_walk_sheet/texture',
    cellW: 100, cellH: 150, cols: 6, footY: 148, centerX: 50, bodyH: 120,
    clips: { walk: { start: 0, count: 6, fps: 8 } },
};

const MANIFEST: WalkSheetManifest = { version: 1, sheets: { guan_yu: GUAN, codex_one: CODEX } };

function withCfg(patch: Partial<WalkSheetConfig>): WalkSheetConfig {
    return { ...GUAN, ...patch } as WalkSheetConfig;
}

export function createWalkSheetModelSuite(): TestSuite {
    const suite = new TestSuite('WalkSheetModel (走路格圖純函式)');

    suite.test('findWalkSheet：id 的「-」與「_」視為相同，兩種寫法都找得到', () => {
        assert.equals(GUAN, findWalkSheet(MANIFEST, 'guan_yu'));
        assert.equals(GUAN, findWalkSheet(MANIFEST, 'guan-yu'));
        assert.equals(CODEX, findWalkSheet(MANIFEST, 'codex-one'));
    });

    suite.test('findWalkSheet：找不到、manifest 為空、id 為空 → null', () => {
        assert.equals(null, findWalkSheet(MANIFEST, 'zhao_yun'));
        assert.equals(null, findWalkSheet(null, 'guan_yu'));
        assert.equals(null, findWalkSheet(undefined, 'guan_yu'));
        assert.equals(null, findWalkSheet(MANIFEST, ''));
    });

    suite.test('findWalkSheet：非法設定回 null（尺寸≤0、cols<1、沒有 walk、count<1、fps≤0）', () => {
        const bad: WalkSheetConfig[] = [
            withCfg({ cellW: 0 }),
            withCfg({ cellH: -1 }),
            withCfg({ bodyH: 0 }),
            withCfg({ cols: 0 }),
            withCfg({ clips: { idle: GUAN.clips.idle } }),
            withCfg({ clips: { walk: { start: 6, count: 0, fps: 6 } } }),
            withCfg({ clips: { walk: { start: 6, count: 8, fps: 0 } } }),
            withCfg({ clips: { walk: { start: 6, count: 8, fps: 6 }, idle: { start: 0, count: 0, fps: 3 } } }),
        ];
        for (const cfg of bad) {
            assert.equals(false, isValidWalkSheet(cfg));
            assert.equals(null, findWalkSheet({ version: 1, sheets: { bad_one: cfg } }, 'bad_one'));
        }
        assert.isTrue(isValidWalkSheet(GUAN) && isValidWalkSheet(CODEX));
    });

    suite.test('resolveWalkClip：有 idle 用 idle；沒有 idle 退回 walk 起始格、count 1', () => {
        assert.equals(GUAN.clips.idle, resolveWalkClip(GUAN, 'idle'));
        assert.equals(GUAN.clips.walk, resolveWalkClip(GUAN, 'walk'));
        const fallback = resolveWalkClip(CODEX, 'idle');
        assert.equals(0, fallback.start);
        assert.equals(1, fallback.count);
        assert.equals(CODEX.clips.walk!.fps, fallback.fps);
        assert.equals(0, walkFrameIndex(fallback, 0));
        assert.equals(0, walkFrameIndex(fallback, 99));
    });

    suite.test('walkFrameIndex：循環邊界，每格停留 1/fps 秒，滿一圈回到起始格', () => {
        const idle = GUAN.clips.idle!;
        assert.equals(0, walkFrameIndex(idle, 0));
        assert.equals(0, walkFrameIndex(idle, 0.3));
        assert.equals(1, walkFrameIndex(idle, 1 / 3 + 0.001));
        assert.equals(5, walkFrameIndex(idle, 5 / 3 + 0.001));
        assert.equals(0, walkFrameIndex(idle, 2)); // 6 格 ÷ 3fps ＝ 2 秒一圈
        assert.equals(0, walkFrameIndex(idle, 4));
        const walk = GUAN.clips.walk!;
        assert.equals(6, walkFrameIndex(walk, 0));
        assert.equals(13, walkFrameIndex(walk, 7 / 6.67 + 0.001));
        assert.equals(6, walkFrameIndex(walk, 8 / 6.67 + 0.001));
    });

    suite.test('walkFrameIndex：負數與 NaN 當 0；非有限大數不崩潰（回到範圍內）', () => {
        const walk = GUAN.clips.walk!;
        assert.equals(6, walkFrameIndex(walk, -1));
        assert.equals(6, walkFrameIndex(walk, -0.5));
        assert.equals(6, walkFrameIndex(walk, Number.NaN));
        const v = walkFrameIndex(walk, Number.POSITIVE_INFINITY);
        assert.isTrue(v >= 6 && v <= 13);
    });

    suite.test('walkFrameRect：左到右、上到下編號；換行正確；最後一格的 rect', () => {
        assert.equals(JSON.stringify({ x: 0, y: 0, width: 200, height: 300 }), JSON.stringify(walkFrameRect(GUAN, 0)));
        assert.equals(JSON.stringify({ x: 800, y: 0, width: 200, height: 300 }), JSON.stringify(walkFrameRect(GUAN, 4)));
        assert.equals(JSON.stringify({ x: 0, y: 300, width: 200, height: 300 }), JSON.stringify(walkFrameRect(GUAN, 5)));
        assert.equals(JSON.stringify({ x: 600, y: 600, width: 200, height: 300 }), JSON.stringify(walkFrameRect(GUAN, 13)));
        assert.equals(JSON.stringify({ x: 200, y: 150, width: 100, height: 150 }), JSON.stringify(walkFrameRect(CODEX, 8)));
        assert.equals(JSON.stringify({ x: 500, y: 0, width: 100, height: 150 }), JSON.stringify(walkFrameRect(CODEX, 5)));
    });

    suite.test('walkSheetLayout：依身高等比縮放；錨點＝腳底中心（anchorY＝(cellH−footY)／cellH）', () => {
        const L = walkSheetLayout(GUAN, 128);
        assert.equals(100, L.width);
        assert.equals(150, L.height);
        assert.equals(0.5, L.anchorX);
        assert.equals((300 - 296) / 300, L.anchorY);
        const same = walkSheetLayout(GUAN, GUAN.bodyH);
        assert.equals(GUAN.cellW, same.width);
        assert.equals(GUAN.cellH, same.height);
        const feet = walkSheetLayout(withCfg({ footY: 0 }), 300);
        assert.equals(1, feet.anchorY);
        const bottom = walkSheetLayout(withCfg({ footY: 300 }), 300);
        assert.equals(0, bottom.anchorY);
    });

    suite.test('walkSheetTextureMB：RGBA8888，1024×1024 為 4 MB', () => {
        assert.equals(4, walkSheetTextureMB(1024, 1024));
        assert.equals(8, walkSheetTextureMB(2048, 1024));
        assert.equals(0, walkSheetTextureMB(0, 1024));
    });

    return suite;
}
