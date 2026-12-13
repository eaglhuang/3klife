// 弓兵箭矢的純邏輯（不依賴 cc）：飛行 → 釘入殘留（淡出）→ 回收。畫面層 ArrowShotView 只負責把這裡算好的位置／透明度套到 Sprite。
// 釘入殘留讓玩家看得到「箭真的射中」；節點數有上限，手機記憶體優先。

/** 釘入後停留秒數（含淡出） */
export const ARROW_STICK_SEC = 0.6;
/** 停留尾段淡出秒數 */
export const ARROW_FADE_SEC = 0.25;
/** 畫面上箭節點總上限（飛行中＋釘入殘留）；連弩一次三箭、多人同時射也放得下 */
export const ARROW_MAX_NODES = 16;
/** 貼圖尚未就緒時暫存的箭數上限（超過丟最舊的） */
export const ARROW_QUEUE_MAX = 6;
/** 暫存箭的存活秒數；超過就丟掉，免得貼圖好了才噴出過期的箭 */
export const ARROW_QUEUE_TTL_SEC = 1.0;

export type ArrowPhase = 'idle' | 'fly' | 'stick';

export interface ArrowPath { fromX: number; fromY: number; toX: number; toY: number }

export interface ArrowRuntime extends ArrowPath {
  phase: ArrowPhase;
  /** 飛行進度 0~1 */
  t: number;
  /** 釘入後剩餘停留秒數 */
  stickLeft: number;
  /** 透明度 0~1 */
  alpha: number;
}

export function newArrowRuntime(): ArrowRuntime {
  return { phase: 'idle', t: 0, stickLeft: 0, alpha: 0, fromX: 0, fromY: 0, toX: 0, toY: 0 };
}

/** 啟動一支箭：從 path 出發飛向終點 */
export function launchArrow(s: ArrowRuntime, path: ArrowPath): void {
  s.fromX = path.fromX; s.fromY = path.fromY; s.toX = path.toX; s.toY = path.toY;
  s.phase = 'fly'; s.t = 0; s.stickLeft = 0; s.alpha = 1;
}

/** 推進一支箭；飛到終點轉為釘入殘留，停留時間到轉為 idle。 */
export function tickArrow(s: ArrowRuntime, dt: number, flightSec: number, stickSec = ARROW_STICK_SEC, fadeSec = ARROW_FADE_SEC): void {
  if (s.phase === 'fly') {
    s.t += dt / flightSec;
    if (s.t >= 1) { s.t = 1; s.phase = 'stick'; s.stickLeft = stickSec; s.alpha = 1; }
    return;
  }
  if (s.phase === 'stick') {
    s.stickLeft -= dt;
    if (s.stickLeft <= 0) { s.phase = 'idle'; s.alpha = 0; return; }
    s.alpha = Math.min(1, s.stickLeft / fadeSec);
  }
}

/** 目前箭頭位置（飛行中沿路徑插值；釘入後固定在終點） */
export function arrowPosition(s: ArrowRuntime): { x: number; y: number } {
  return { x: s.fromX + (s.toX - s.fromX) * s.t, y: s.fromY + (s.toY - s.fromY) * s.t };
}

export type ArrowSlotChoice =
  | { kind: 'reuse'; index: number }
  | { kind: 'create' }
  | { kind: 'none' };

/**
 * 選一個節點給新箭：先用 idle；未達上限就新建；已達上限則回收停留最久（剩餘時間最短）的釘入殘留；
 * 全部都在飛行中則放棄（回 none），避免無上限成長。
 */
export function chooseArrowSlot(pool: ReadonlyArray<Pick<ArrowRuntime, 'phase' | 'stickLeft'>>, maxNodes = ARROW_MAX_NODES): ArrowSlotChoice {
  const idle = pool.findIndex(s => s.phase === 'idle');
  if (idle >= 0) return { kind: 'reuse', index: idle };
  if (pool.length < maxNodes) return { kind: 'create' };
  let oldest = -1;
  for (let i = 0; i < pool.length; i++) {
    if (pool[i].phase !== 'stick') continue;
    if (oldest < 0 || pool[i].stickLeft < pool[oldest].stickLeft) oldest = i;
  }
  return oldest >= 0 ? { kind: 'reuse', index: oldest } : { kind: 'none' };
}

interface QueuedArrow extends ArrowPath { ageSec: number }

/** 貼圖還沒載好時暫存的箭：有上限、有存活時間。 */
export class PendingArrowQueue {
  private items: QueuedArrow[] = [];

  constructor(private readonly max = ARROW_QUEUE_MAX, private readonly ttlSec = ARROW_QUEUE_TTL_SEC) {}

  public get size(): number { return this.items.length; }

  public push(path: ArrowPath): void {
    if (this.items.length >= this.max) this.items.shift();
    this.items.push({ ...path, ageSec: 0 });
  }

  /** 每幀推進存活時間，過期的丟掉 */
  public age(dt: number): void {
    if (this.items.length === 0) return;
    for (const it of this.items) it.ageSec += dt;
    this.items = this.items.filter(it => it.ageSec <= this.ttlSec);
  }

  /** 取出全部仍有效的箭並清空佇列 */
  public drain(): ArrowPath[] {
    const out = this.items.map(({ fromX, fromY, toX, toY }) => ({ fromX, fromY, toX, toY }));
    this.items = [];
    return out;
  }

  public clear(): void { this.items = []; }
}
