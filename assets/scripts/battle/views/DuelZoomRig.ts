// @spec-source → 單挑鏡頭與台詞規格（1227-b）「鏡頭」
/** DuelZoomRig — 單挑推鏡：相機視口、單位層、底圖套同一個縮放；apply(NO_ZOOM) 還原成原樣。 */
import { Node, Rect } from 'cc';
import { NO_ZOOM, zoomNode, zoomRect, type ScreenZoom, type ViewRect } from '../shared/DuelStaging';

/** 主相機只用到視口 */
export interface DuelCamera { isValid: boolean; rect: Rect; camera?: { update(force: boolean): void } | null }
export interface DuelZoomBackground {
  setZoom(zoom: ScreenZoom | null): void;
  /** 推鏡前底圖已有的縮放（直拿雙指縮放／看整盤） */
  readonly currentZoom?: ScreenZoom | null;
}

export class DuelZoomRig {
  private baseRect: ViewRect = { x: 0, y: 0, width: 1, height: 1 };
  private lastRect: ViewRect | null = null;
  private baseZoom: ScreenZoom | null = null;
  /** 上次推鏡寫進底圖的值；undefined＝目前沒在推 */
  private lastZoom: ScreenZoom | undefined;
  private readonly overlayBase: { x: number; y: number; scale: number };

  constructor(
    private readonly camera: DuelCamera,
    private readonly overlayRoot: Node,
    private readonly background: DuelZoomBackground | null,
    private readonly width: number,
    private readonly height: number,
  ) {
    this.overlayBase = { x: overlayRoot.position.x, y: overlayRoot.position.y, scale: overlayRoot.scale.x };
  }

  public apply(zoom: ScreenZoom): void {
    const identity = zoom.s === 1 && zoom.tx === 0 && zoom.ty === 0;
    const camera = this.camera;
    if (camera?.isValid) {
      const rect = camera.rect;
      const last = this.lastRect;
      // 轉向或直拿鏡頭自己改過視口：以新的為底
      if (!last || rect.x !== last.x || rect.y !== last.y || rect.width !== last.width || rect.height !== last.height) {
        this.baseRect = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }
      const next = zoomRect(this.baseRect, zoom);
      camera.rect = new Rect(next.x, next.y, next.width, next.height);
      this.lastRect = identity ? null : next;
      camera.camera?.update(true);
    }
    if (this.overlayRoot.isValid) {
      const at = zoomNode(identity ? NO_ZOOM : zoom, this.width, this.height);
      const base = this.overlayBase;
      this.overlayRoot.setPosition(at.x + at.scale * base.x, at.y + at.scale * base.y, 0);
      this.overlayRoot.setScale(at.scale * base.scale, at.scale * base.scale, 1);
    }
    this.applyBackground(identity ? null : zoom);
  }

  private applyBackground(zoom: ScreenZoom | null): void {
    const background = this.background;
    if (!background) return;
    const current = background.currentZoom ?? null;
    // 直拿鏡頭自己改過（轉向、雙指）：以新的為底
    if (current !== this.lastZoom) this.baseZoom = current;
    const base = this.baseZoom;
    const next = !zoom ? base : !base ? zoom : { s: zoom.s * base.s, tx: zoom.s * base.tx + zoom.tx, ty: zoom.s * base.ty + zoom.ty };
    background.setZoom(next);
    this.lastZoom = zoom && next ? next : undefined;
  }
}
