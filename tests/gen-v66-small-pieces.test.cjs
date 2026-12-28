'use strict';
// gen-v66-small-pieces.js 的單元測試（PROG-2-12785）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PNG } = require('pngjs');

const tool = require('../tools_node/gen-v66-small-pieces.js');

test('共 33 件（25 件＋占位 8）、名稱唯一、每件 2 倍尺寸渲染', () => {
    assert.strictEqual(tool.PIECES.length, 33);
    assert.strictEqual(new Set(tool.PIECES.map((p) => p.name)).size, 33);
    for (const p of tool.PIECES) {
        const r = tool.renderPiece(p);
        assert.strictEqual(r.W, p.w * 2 + 4, '2 倍 + 外擴 2px 兩側');
        assert.strictEqual(r.H, p.h * 2 + 4);
        assert.strictEqual(r.buf.length, r.W * r.H * 4);
    }
});

test('MaxRects：全部裝入 1024，無重疊（含 PAD），不越界', () => {
    const items = tool.PIECES.map((p) => { const r = tool.renderPiece(p); return { rel: p.name, w: r.W, h: r.H }; });
    const r = tool.packSingle(items, tool.SHEET_W, tool.SHEET_H);
    assert.deepStrictEqual(r.failed, []);
    assert.strictEqual(r.placed.length, 33);
    for (const a of r.placed) {
        assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= tool.SHEET_W && a.y + a.h <= tool.SHEET_H, a.rel);
        for (const b of r.placed) {
            if (a === b) continue;
            const sep = a.x + a.w + 2 <= b.x || b.x + b.w + 2 <= a.x || a.y + a.h + 2 <= b.y || b.y + b.h + 2 <= a.y;
            assert.ok(sep, `${a.rel} 與 ${b.rel} 重疊`);
        }
    }
});

test('裝不下時回報 failed，不自動加大', () => {
    const r = tool.packSingle([{ rel: 'big', w: 1100, h: 10 }], tool.SHEET_W, tool.SHEET_H);
    assert.deepStrictEqual(r.failed, ['big']);
});

test('run 產出圖集、json 與 meta（乾跑不寫檔）', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'v66flow-'));
    try {
        assert.strictEqual(tool.run(['--dry-run', '--out', tmp]), 0);
        assert.strictEqual(fs.readdirSync(tmp).length, 0);
        assert.strictEqual(tool.run(['--out', tmp]), 0);
        const png = PNG.sync.read(fs.readFileSync(path.join(tmp, 'v66_flow_atlas_1.png')));
        assert.strictEqual(png.width, tool.SHEET_W);
        assert.strictEqual(png.height, tool.SHEET_H);
        const meta = JSON.parse(fs.readFileSync(path.join(tmp, 'v66_flow_atlas_1.png.meta'), 'utf8'));
        assert.strictEqual(meta.userData.compressSettings ? meta.userData.compressSettings.presetId : null, 'astc6x6-alpha');
        const man = JSON.parse(fs.readFileSync(path.join(tmp, 'v66_flow_atlas.json'), 'utf8'));
        assert.strictEqual(Object.keys(man.frames).length, 33);
        assert.deepStrictEqual(man.frames.reconnect_capsule.insets, [38, 38, 0, 0]);
        assert.deepStrictEqual(man.frames.popup_card.insets, [106, 106, 106, 106]);
        assert.strictEqual(man.frames.ph_siege.placeholder, true);
        assert.strictEqual(man.frames.dot_red.insets, undefined);
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});
