import { JsonAsset, resources, sp } from 'cc';
import { DEFAULT_Q_BUNDLE_CONFIG, QBundleConfig, QGeneralEntry, QGeneralRegistry, QLookup, makeQBundleConfig } from '../shared/QGeneralRegistry';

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

  get ready(): boolean { return this.state === 'ready'; }

  /** 可選：覆寫設定（需在 init 前呼叫）。 */
  configure(partial: Partial<QBundleConfig>): void {
    this.registry = new QGeneralRegistry(makeQBundleConfig(partial));
    this.state = 'idle';
  }

  /** 讀 manifest 並建表；找不到檔不丟例外，onDone(false) 且 registry 維持空（lookup 會回 registry_empty）。 */
  init(onDone: (ready: boolean) => void): void {
    if (this.state === 'ready' || this.state === 'failed') { onDone(this.state === 'ready'); return; }
    this.waiters.push(onDone);
    if (this.state === 'loading') return;
    this.state = 'loading';
    const path = `${this.registry.config.qBundleRoot}/${this.registry.config.manifestName}`;
    resources.load(path, JsonAsset, (err, asset) => {
      const res = !err && asset ? this.registry.load(asset.json) : { ok: false };
      this.state = res.ok ? 'ready' : 'failed';
      const ws = this.waiters; this.waiters = [];
      for (const w of ws) w(res.ok);
    });
  }

  lookup(id: string | null | undefined): QLookup { return this.registry.lookup(id); }

  /** 載入某武將的 sp.SkeletonData（同路徑快取）；失敗回傳 null，不丟例外。 */
  loadSkeleton(entry: QGeneralEntry, onDone: (data: sp.SkeletonData | null) => void): void {
    const path = entry.skeletonPath;
    if (!path) { onDone(null); return; }
    const hit = this.skeletonCache.get(path);
    if (hit) { onDone(hit); return; }
    resources.load(path, sp.SkeletonData, (err, data) => {
      if (err || !data) { onDone(null); return; }
      this.skeletonCache.set(path, data);
      onDone(data);
    });
  }
}
