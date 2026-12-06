// PROG-2-10888：路上 buff 格生成出場過場的時序與節點重用（TileBuffMarkers 的純 View 邏輯，cc 用 mock）
// 以 require 載入：避免 tsc 把整個 views 依賴圖拉進型別檢查（cc mock 缺少部分型別）
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { TileBuffMarkers } = require('../assets/scripts/battle/views/TileBuffMarkers') as { TileBuffMarkers: new (getRoot: () => Any, place: (cell: Any, node: Any) => void) => Any };
import { TILE_BUFF_SPAWN_FX_DEFAULT } from '../assets/scripts/battle/shared/TileBuffVfxMath';
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cc: Any = require('cc');

/** 讓 TileBuffVfx 的設定讀取回傳「尚未載入」，標記只建節點、不畫圖（測的是節點與時序，不是繪製）。 */
function withNoConfig<T>(fn: () => T): T {
  const saved = cc.resources;
  cc.resources = { load(_p: string, _t: unknown, cb: (e: unknown, a: unknown) => void): void { cb(new Error('no-config'), null); } };
  try { return fn(); } finally { cc.resources = saved; }
}

function walk(node: Any, visit: (n: Any) => void): void {
  visit(node);
  for (const c of node.children as Any[]) walk(c, visit);
}

function countComponents(root: Any, type: unknown): number {
  let n = 0;
  walk(root, node => { n += (node.components as Any[]).filter(c => c instanceof (type as new () => unknown)).length; });
  return n;
}

function markerRoots(root: Any): Any[] {
  const out: Any[] = [];
  walk(root, node => { if (node.name === 'TileBuffMarker') out.push(node); });
  return out;
}

function opacityOf(markerRoot: Any): number {
  return (markerRoot.components as Any[]).find(c => typeof c.opacity === 'number').opacity;
}

function newMarkers(root: Any): Any {
  return new TileBuffMarkers(() => root, () => { /* 座標由呼叫端處理，這裡不需要 */ });
}

const BUFF = (lane: number, depth: number, rarity: 'normal' | 'rare' = 'normal') => ({
  lane, depth, rarity, stat: 'attack', op: 'mul', factor: 2, text: '攻 x2',
} as Any);

export function createTileBuffMarkersSuite(): TestSuite {
  const suite = new TestSuite('TileBuffMarkers');

  suite.test('節點重用：每個標記只有一個 Graphics；清場後再生成沿用同一批節點不增加', () => {
    withNoConfig(() => {
      const { Node, Graphics } = cc;
      const root = new Node('Root');
      const markers = newMarkers(root);
      markers.sync([BUFF(0, 1), BUFF(1, 2)]);
      const roots = markerRoots(root);
      assert.isTrue(roots.length === 2, '應建立 2 個標記');
      assert.isTrue(countComponents(root, Graphics) === 2, '每個標記只能有一個 Graphics（單一 Graphics）');

      markers.clear();
      markers.sync([BUFF(0, 1), BUFF(2, 0)]);
      const after = markerRoots(root);
      assert.isTrue(after.length === 2, '清場後重新生成不應多出節點');
      assert.isTrue(countComponents(root, Graphics) === 2, '清場後 Graphics 數量不應增加');
      assert.isTrue(after.every(r => roots.includes(r)), '清場後應重用既有標記節點');
    });
  });

  suite.test('出場時序：播出場後從透明開始，中途半透明，時長結束回到不透明', () => {
    withNoConfig(() => {
      const { Node } = cc;
      const root = new Node('Root');
      const markers = newMarkers(root);
      markers.sync([BUFF(0, 1)]);
      const [marker] = markerRoots(root);
      assert.isTrue(opacityOf(marker) === 255, '未播出場時維持不透明');

      markers.playSpawn([{ lane: 0, depth: 1, rarity: 'normal' }]);
      assert.isTrue(opacityOf(marker) === 0, '播出場瞬間應為透明');

      // 淡入在前 40% 時長內完成，取 10% 處才會落在半透明區間
      markers.update(TILE_BUFF_SPAWN_FX_DEFAULT.durationSec * 0.1);
      const mid = opacityOf(marker);
      assert.isTrue(mid > 0 && mid < 255, `淡入中途應半透明，實際 ${mid}`);

      markers.update(TILE_BUFF_SPAWN_FX_DEFAULT.durationSec);
      assert.isTrue(opacityOf(marker) === 255, '過了時長應回到不透明');
    });
  });

  suite.test('多格錯開：同批第二格晚於第一格，且不影響沒有生成的格子', () => {
    withNoConfig(() => {
      const { Node } = cc;
      const root = new Node('Root');
      const markers = newMarkers(root);
      markers.sync([BUFF(0, 1), BUFF(1, 1), BUFF(2, 1)]);
      const roots = markerRoots(root);
      // 第三格不在播出清單內（模擬已被吃掉或未同步），應略過不報錯
      markers.playSpawn([
        { lane: 0, depth: 1, rarity: 'normal' },
        { lane: 1, depth: 1, rarity: 'normal' },
        { lane: 9, depth: 9, rarity: 'normal' },
      ]);
      assert.isTrue(roots.filter(r => opacityOf(r) === 0).length === 2, '兩個有效格應同時進入透明起點，未播格不動');
      // 0.07 秒後：第一格已開始淡入，第二格仍在錯開等待（透明）
      markers.update(TILE_BUFF_SPAWN_FX_DEFAULT.durationSec * 0.2);
      const started = roots.filter(r => opacityOf(r) > 0 && opacityOf(r) < 255).length;
      const waiting = roots.filter(r => opacityOf(r) === 0).length;
      assert.isTrue(started === 1 && waiting === 1, `應為 1 格淡入中、1 格等待（實際 ${started}/${waiting}）`);
      markers.update(TILE_BUFF_SPAWN_FX_DEFAULT.staggerSec + TILE_BUFF_SPAWN_FX_DEFAULT.durationSec);
      assert.isTrue(roots.every(r => opacityOf(r) === 255), '錯開時間過後全部應回到不透明');
    });
  });

  suite.test('稀有格與一般格都能播出場過場，動畫不會因 dt 為 0 或負值卡住', () => {
    withNoConfig(() => {
      const { Node } = cc;
      const root = new Node('Root');
      const markers = newMarkers(root);
      markers.sync([BUFF(0, 0, 'rare')]);
      const [marker] = markerRoots(root);
      markers.playSpawn([{ lane: 0, depth: 0, rarity: 'rare' }]);
      markers.update(0);
      markers.update(-1);
      assert.isTrue(opacityOf(marker) === 0, 'dt 為 0 或負值時不應推進動畫');
      markers.update(TILE_BUFF_SPAWN_FX_DEFAULT.durationSec + 0.01);
      assert.isTrue(opacityOf(marker) === 255, '稀有格播完應回到不透明');
    });
  });

  return suite;
}
