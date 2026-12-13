import { JsonAsset, resources, sp } from 'cc';
import { DEFAULT_Q_BUNDLE_CONFIG, QBundleConfig, QGeneralEntry, QGeneralRegistry, QLookup, makeQBundleConfig } from '../shared/QGeneralRegistry';
import { QResolvedClip, resolveAllClips } from '../shared/QClipResolver';
import { QClipKey } from '../shared/QBundleManifest';

/**
 * Q 武將資產包載入層（cc 端薄封裝；邏輯都在 shared/QGeneralRegistry 等純函式）。
 *
 * 用法（戰場端，尚未接進 SpineGeneralOverlay——總PM 放好 bundle 後再接）：
 *   const q = QBundleLoader.shared;
 *   q.init(() => {                                  // 讀 `${qBundleRoot}/manifest`
 *     const hit = q.registry.lookup('pang_de');
 *     if (!hit.ok) { /* 用 hit.reason 記日誌，退回現有骨架 *\/ return; }
 *     q.loadSkeleton(hit.entry, (data) => { ... });  // 之後 skeleton.skeletonData = data
 *   });
 *
 * 資產路徑 = qBundleRoot（config）＋ manifest 內的 dir／skeleton；bundle 放在 resources 下（例如 assets/resources/q-bundle/）。
 * 圖、skeleton、atlas 不進 3klife 版控。
 */
export class QBundleLoader {
  private static _shared: QBundleLoader | null = null;
  static get shared(): QBundleLoader {
    if (!this._shared) this._shared = new QBundleLoader();
    return this._shared;
  }

  registry: QGeneralRegistry = new QGeneralRegistry(DEFAULT_Q_BUNDLE_CONFIG);
  private state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  private waiters: Array<(ready: boolean) => void> = [];
  private skeletonCache = new Map<string, sp.SkeletonData>();
  /** 載入中的骨架路徑 → 等待者；同一路徑同時多個請求只發一次 resources.load。 */
  private skeletonPending = new Map<string, Array<(data: sp.SkeletonData | null) => void>>();
  /** 載入失敗的骨架路徑（本次 session 不重試，避免每個單位出生都打一次失敗的 load）。 */
  private skeletonFailed = new Set<string>();
  /** 世代：configure/clear 後遞增，舊世代回來的 load 結果丟棄（並歸還引用）。 */
  private epoch = 0;

  get ready(): boolean { return this.state === 'ready'; }

  /** 可選：覆寫設定（需在 init 前呼叫）。會清掉 manifest 狀態與骨架快取。 */
  configure(partial: Partial<QBundleConfig>): void {
    this.clear();
    this.registry = new QGeneralRegistry(makeQBundleConfig(partial));
  }

  /** 釋放骨架快取並回到未載入狀態（場景結束時呼叫；仍在飛的 load 結果會被丟棄）。 */
  clear(): void {
    this.epoch += 1;
    for (const d of this.skeletonCache.values()) d.decRef();
    this.skeletonCache.clear();
    this.skeletonPending.clear();
    this.skeletonFailed.clear();
    const ws = this.waiters; this.waiters = [];
    this.state = 'idle';
    for (const w of ws) w(false);
  }

  /** 讀 manifest 並建表；找不到檔不丟例外，onDone(false) 且 registry 維持空（lookup 會回 registry_empty）。失敗後再次 init 會重試。 */
  init(onDone: (ready: boolean) => void): void {
    if (this.state === 'ready') { onDone(true); return; }
    this.waiters.push(onDone);
    if (this.state === 'loading') return;
    this.state = 'loading';
    const epoch = this.epoch;
    const path = `${this.registry.config.qBundleRoot}/${this.registry.config.manifestName}`;
    resources.load(path, JsonAsset, (err, asset) => {
      if (epoch !== this.epoch) return; // 已被 clear／configure 作廢（clear 已通知等待者）
      const res = !err && asset ? this.registry.load(asset.json) : { ok: false };
      this.state = res.ok ? 'ready' : 'failed';
      const ws = this.waiters; this.waiters = [];
      for (const w of ws) w(res.ok);
    });
  }

  lookup(id: string | null | undefined): QLookup { return this.registry.lookup(id); }

  /** 載入某武將的 sp.SkeletonData（同路徑快取、同路徑併發只載一次）；失敗回傳 null，不丟例外。快取持有一份引用，clear() 才釋放。 */
  loadSkeleton(entry: QGeneralEntry, onDone: (data: sp.SkeletonData | null) => void): void {
    const path = entry.skeletonPath;
    if (!path || this.skeletonFailed.has(path)) { onDone(null); return; }
    const hit = this.skeletonCache.get(path);
    if (hit) { onDone(hit); return; }
    const pending = this.skeletonPending.get(path);
    if (pending) { pending.push(onDone); return; }
    this.skeletonPending.set(path, [onDone]);
    const epoch = this.epoch;
    resources.load(path, sp.SkeletonData, (err, data) => {
      if (epoch !== this.epoch) return; // 作廢世代：clear 時等待者已被丟棄
      const ws = this.skeletonPending.get(path) ?? [];
      this.skeletonPending.delete(path);
      if (err || !data) { this.skeletonFailed.add(path); for (const w of ws) w(null); return; }
      data.addRef();
      this.skeletonCache.set(path, data);
      for (const w of ws) w(data);
    });
  }

  /**
   * 骨架載入後用「骨架實際有的動畫名」重解 8 個動作（manifest 宣告的 clip 若骨架沒有，改走降級鏈）。
   * 接線端應用這個結果而不是 entry.resolvedClips（後者只看 manifest 宣告）。
   */
  resolveFor(entry: QGeneralEntry, data: sp.SkeletonData | null): Record<QClipKey, QResolvedClip> {
    const rt = data?.getRuntimeData();
    return resolveAllClips(entry.clips, rt ? (n: string) => !!rt.findAnimation(n) : undefined);
  }
}
