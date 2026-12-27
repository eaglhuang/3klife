// @spec-source → 見 docs/cross-reference-index.md
import { Asset, assetManager, AssetManager, Font, ImageAsset, JsonAsset, Prefab, Rect, resources, SpriteFrame, Texture2D } from "cc";
import { MemoryManager } from "./MemoryManager";
import { UCUFLogger, LogCategory } from "../utils/UCUFLogger";
import { createResourceHub } from "./ResourceHubCore";
import { createLegacyBackend } from "./ResourceLegacyBackend";
import type { BorrowFilter, BorrowInfo, ResKind, ResLoadOpts, ResourceHub, ResourceHubStats, ResourceScope } from "./ResourceScope";

export interface ReleaseOpts {
  /** Caller registered every user of the texture: free the wrapped Texture2D with the last holder. */
  autoReleaseTexture?: boolean;
}

export interface LoadOptions {
    tags?: string[];
  preferTextureFallback?: boolean;
}

export class ResourceManager {
  // 將 Cache 改為儲存原本的 Asset 物件，並將快取鍵值對應 Asset
  private jsonCache = new Map<string, JsonAsset>();
  private jsonInflight = new Map<string, Promise<unknown>>();
  private prefabCache = new Map<string, Prefab>();
  private spriteFrameCache = new Map<string, SpriteFrame[]>();
  private singleSpriteFrameCache = new Map<string, SpriteFrame>();
  /** Per-holder ref count for singleSpriteFrameCache (PROG-2-12481). */
  private singleSpriteFrameHolders = new Map<string, number>();
  // Frames wrapped from a Texture2D do not ref it; hold it here, or another borrower's decRef destroys it (PROG-2-12761)
  private wrappedTextures = new Map<string, Texture2D>();
  private fontCache = new Map<string, Font>();
  
  // 管理資源綁定的標籤
  private pathTags = new Map<string, Set<string>>();
  /** tag -> path -> borrow count */
  private tagBorrows = new Map<string, Map<string, number>>();

  /** 連動的記憶體管理器（由 ServiceLoader.initialize() 注入） */
  private memoryManager: MemoryManager | null = null;

  /**
   * 注入 MemoryManager，讓所有資源的 load/release 操作都通報記憶體管理器。
   * 由 ServiceLoader.initialize() 呼叫，不需要手動呼叫。
   */
  public bindMemoryManager(mm: MemoryManager): void {
    this.memoryManager = mm;
  }

  /** QA only: textures held by this manager and who holds them */
  public textureHolders(): Map<unknown, string> {
    const out = new Map<unknown, string>();
    this.singleSpriteFrameCache.forEach((frame, path) => {
      const tags = Array.from(this.pathTags.get(path.replace(/\/spriteFrame$/, '')) ?? this.pathTags.get(path) ?? []);
      out.set(frame.texture, `持有 ${this.singleSpriteFrameHolders.get(path) ?? 0}${tags.length ? `、標籤 ${tags.join('/')}` : ''}`);
    });
    this.spriteFrameCache.forEach((frames, path) => {
      frames.forEach((frame) => out.set(frame.texture, `整夾 ${path}`));
    });
    return out;
  }

  private normalizeResourcePath(path: string): string {
    return path
      .trim()
      .replace(/\\/g, '/')
      .replace(/^db:\/\/assets\/resources\//i, '')
      .replace(/^assets\/resources\//i, '')
      .replace(/^resources\//i, '')
      .replace(/^\/+/, '')
      .replace(/\.(png|jpg|jpeg|webp)$/i, '')
      .replace(/\/+/g, '/');
  }

  private buildSpriteFrameCandidates(path: string): string[] {
    const normalizedPath = this.normalizeResourcePath(path);
    const basePath = normalizedPath.replace(/\/spriteFrame$/, '');
    const candidates = new Set<string>();

    if (normalizedPath.endsWith('/spriteFrame')) {
      candidates.add(normalizedPath);
      candidates.add(basePath);
      candidates.add(`${basePath}.png`);
      candidates.add(`${basePath}.png/spriteFrame`);
    } else {
      candidates.add(normalizedPath);
      candidates.add(`${basePath}/spriteFrame`);
      candidates.add(`${basePath}.png`);
      candidates.add(`${basePath}.png/spriteFrame`);
    }

    return Array.from(candidates).filter(candidate => candidate.length > 0);
  }

  private buildTextureCandidates(path: string): string[] {
    const normalizedPath = this.normalizeResourcePath(path);
    const basePath = normalizedPath.replace(/\/spriteFrame$/, '');
    if (!basePath) {
      return [];
    }

    const candidates = new Set<string>();
    candidates.add(basePath);
    candidates.add(`${basePath}/texture`);
    candidates.add(`${basePath}.png`);
    candidates.add(`${basePath}.png/texture`);
    return Array.from(candidates);
  }

  /**
   * 將路徑加上指定標籤
   */
  private tagAsset(path: string, tags?: string[]) {
    if (!tags || tags.length === 0) return;
    if (!this.pathTags.has(path)) {
      this.pathTags.set(path, new Set());
    }
    const set = this.pathTags.get(path)!;
    tags.forEach(t => set.add(t));
  }

  /** one borrow per tagged load */
  private recordTagBorrow(path: string, tags?: string[]): void {
    if (!tags || tags.length === 0) return;
    for (const tag of tags) {
      let byPath = this.tagBorrows.get(tag);
      if (!byPath) { byPath = new Map(); this.tagBorrows.set(tag, byPath); }
      byPath.set(path, (byPath.get(path) ?? 0) + 1);
    }
  }

  /** for tests */
  public tagBorrowCount(tag: string, path: string): number {
    return this.tagBorrows.get(tag)?.get(path) ?? 0;
  }

  /** 只下載，不持有 */
  public preloadJson(paths: string[], done: (error?: Error | null) => void): void {
    resources.preload(paths, JsonAsset, done);
  }

  /** loadJson retry delays: 400ms before retry 1, 1200ms before retry 2 (worst extra wait 1.6s on top of engine retries) */
  private static readonly JSON_RETRY_DELAYS_MS: readonly number[] = [400, 1200];

  /**
   * Only retry when the path exists in the resource table (likely a network failure).
   * Missing from the table (optional file): no retry, rethrow the original error.
   * No getInfoWithPath support: treat as present (same as ResourceLegacyBackend.has).
   */
  private isJsonInTable(path: string): boolean {
    if (typeof resources.getInfoWithPath !== 'function') return true;
    return !!resources.getInfoWithPath(path, JsonAsset);
  }

  public loadJson<T = any>(path: string, options?: LoadOptions): Promise<T> {
    this.tagAsset(path, options?.tags);
    const cached = this.jsonCache.get(path);
    if (cached) {
      return Promise.resolve(cached.json as T);
    }

    const inflight = this.jsonInflight.get(path);
    if (inflight) return inflight as Promise<T>;

    // Retry on failure; the retry loop lives inside jsonInflight so concurrent callers share one round.
    // The first attempt is the normal engine load (engine already retries downloads by itself on web builds).
    // Our own retries disable the engine's download retry (maxRetryCount: 0) so the counts do not multiply.
    const job = new Promise<T>((resolve, reject) => {
      const attempt = (retryIndex: number): void => {
        const onLoaded = (error: Error | null, asset: JsonAsset | null): void => {
          if (error || !asset) {
            const delay = ResourceManager.JSON_RETRY_DELAYS_MS[retryIndex];
            if (delay !== undefined && this.isJsonInTable(path)) {
              setTimeout(() => attempt(retryIndex + 1), delay);
              return;
            }
            this.jsonInflight.delete(path);
            reject(error || new Error(`load json failed: ${path}`));
            return;
          }
          this.jsonInflight.delete(path);

          asset.addRef();
          this.jsonCache.set(path, asset);
          this.memoryManager?.notifyLoaded(path, 'resources', 'JsonAsset');
          resolve(asset.json as T);
        };
        if (retryIndex === 0) {
          resources.load(path, JsonAsset, onLoaded);
        } else {
          // Same request as resources.load (bundle.load), plus maxRetryCount: 0 for this attempt only
          (assetManager as any).loadAny(path, {
            __requestType__: 'path', type: JsonAsset, bundle: resources.name, __outputAsArray__: false, maxRetryCount: 0,
          }, null, onLoaded);
        }
      };
      attempt(0);
    });
    if (!this.jsonCache.has(path)) this.jsonInflight.set(path, job);
    return job;
  }

  public loadPrefab(path: string, options?: LoadOptions): Promise<Prefab> {
    this.tagAsset(path, options?.tags);
    const cached = this.prefabCache.get(path);
    if (cached) {
      return Promise.resolve(cached);
    }

    return new Promise((resolve, reject) => {
      resources.load(path, Prefab, (error, asset) => {
        if (error || !asset) {
          reject(error || new Error(`load prefab failed: ${path}`));
          return;
        }

        asset.addRef();
        this.prefabCache.set(path, asset);
        this.memoryManager?.notifyLoaded(path, 'resources', 'Prefab');
        resolve(asset);
      });
    });
  }

  /**
   * 從指定 bundle 載入 Prefab（非 resources bundle）。
   * Unity 對照：Addressables.LoadAssetAsync<GameObject>(key) 從指定 Group 載入。
   */
  public loadBundlePrefab(bundleName: string, path: string, options?: LoadOptions): Promise<Prefab> {
    const cacheKey = `${bundleName}:${path}`;
    this.tagAsset(cacheKey, options?.tags);
    const cached = this.prefabCache.get(cacheKey);
    if (cached) {
      return Promise.resolve(cached);
    }

    return new Promise((resolve, reject) => {
      const doLoad = (bundle: AssetManager.Bundle) => {
        bundle.load(path, Prefab, (error, asset) => {
          if (error || !asset) {
            reject(error || new Error(`load bundle prefab failed: ${bundleName}:${path}`));
            return;
          }
          asset.addRef();
          this.prefabCache.set(cacheKey, asset);
          this.memoryManager?.notifyLoaded(cacheKey, bundleName, 'Prefab');
          resolve(asset);
        });
      };

      const existing = assetManager.getBundle(bundleName);
      if (existing) {
        doLoad(existing);
      } else {
        assetManager.loadBundle(bundleName, (err, bundle) => {
          if (err || !bundle) {
            reject(err || new Error(`loadBundle failed: ${bundleName}`));
            return;
          }
          doLoad(bundle);
        });
      }
    });
  }

  public loadSpriteFrames(path: string, options?: LoadOptions): Promise<SpriteFrame[]> {
    this.tagAsset(path, options?.tags);
    const cached = this.spriteFrameCache.get(path);
    if (cached) {
      return Promise.resolve(cached.slice());
    }

    return new Promise((resolve, reject) => {
      resources.loadDir(path, SpriteFrame, (error, assets) => {
        if (error) {
          reject(error);
          return;
        }

        const validAssets = assets || [];
        validAssets.forEach(asset => asset.addRef());
        this.spriteFrameCache.set(path, validAssets);
        this.memoryManager?.notifyLoaded(path, 'resources', 'SpriteFrame[]');
        resolve(validAssets.slice());
      });
    });
  }

  public loadSpriteFrame(path: string, options?: LoadOptions): Promise<SpriteFrame> {
    this.tagAsset(path, options?.tags);
    this.recordTagBorrow(path, options?.tags);

    const normalizedPath = this.normalizeResourcePath(path);
    const cacheKey = normalizedPath.endsWith('/spriteFrame') ? normalizedPath : `${normalizedPath}/spriteFrame`;
    const spriteFrameCandidates = this.buildSpriteFrameCandidates(path);
    const textureCandidates = this.buildTextureCandidates(path);
    const preferTextureFallback = !!options?.preferTextureFallback && !normalizedPath.endsWith('/spriteFrame');

    const cached = this.singleSpriteFrameCache.get(cacheKey);
    if (cached) {
      this.retainSingleSpriteFrame(cacheKey);
      return Promise.resolve(cached);
    }

    return new Promise((resolve, reject) => {
      const failures: string[] = [];

      const tryLoadTexture = (index: number) => {
        if (index >= textureCandidates.length) {
          reject(new Error(`load spriteFrame failed: ${cacheKey} (raw: ${path}) | attempts=${failures.join(' ; ')}`));
          return;
        }

        const candidate = textureCandidates[index];
        resources.load(candidate, Texture2D, (textureError, textureAsset) => {
          if (textureError || !textureAsset) {
            failures.push(`Texture2D:${candidate}`);
            tryLoadTexture(index + 1);
            return;
          }

          // Another caller finished first: share that frame so its release still matches
          const shared = this.singleSpriteFrameCache.get(cacheKey);
          if (shared) {
            this.retainSingleSpriteFrame(cacheKey);
            resolve(shared);
            return;
          }

          const frame = new SpriteFrame();
          frame.packable = false;
          const width = Math.max(1, (textureAsset as any).width ?? 0);
          const height = Math.max(1, (textureAsset as any).height ?? 0);
          frame.rect = new Rect(0, 0, width, height);
          if (!(textureAsset as any).loaded) {
            (textureAsset as any).loaded = true;
          }
          frame.texture = textureAsset;
          frame.name = candidate.split('/').pop() ?? 'generated-sprite-frame';
          frame.addRef();
          this.holdWrappedTexture(cacheKey, textureAsset);
          this.singleSpriteFrameCache.set(cacheKey, frame);
          this.retainSingleSpriteFrame(cacheKey);
          this.memoryManager?.notifyLoaded(cacheKey, 'resources', 'SpriteFrame(Texture2D fallback)');
          resolve(frame);
        });
      };

      const tryLoadSpriteFrame = (index: number) => {
        if (index >= spriteFrameCandidates.length) {
          tryLoadTexture(0);
          return;
        }

        const candidate = spriteFrameCandidates[index];
        resources.load(candidate, SpriteFrame, (error, asset) => {
          if (error || !asset) {
            failures.push(`SpriteFrame:${candidate}`);
            tryLoadSpriteFrame(index + 1);
            return;
          }

          // The cache holds one engine ref no matter how many loads were in flight
          if (this.singleSpriteFrameCache.get(cacheKey) !== asset) asset.addRef();
          this.singleSpriteFrameCache.set(cacheKey, asset);
          this.retainSingleSpriteFrame(cacheKey);
          this.memoryManager?.notifyLoaded(cacheKey, 'resources', 'SpriteFrame');
          resolve(asset);
        });
      };

      if (preferTextureFallback) {
        tryLoadTexture(0);
        return;
      }

      tryLoadSpriteFrame(0);
    });
  }

  public loadFont(path: string, options?: LoadOptions): Promise<Font> {
    this.tagAsset(path, options?.tags);
    const cached = this.fontCache.get(path);
    if (cached) return Promise.resolve(cached);

    return new Promise((resolve, reject) => {
      resources.load(path, Font, (error, font) => {
        if (error || !font) {
          reject(error || new Error(`load font failed: ${path}`));
          return;
        }
        font.addRef();
        this.fontCache.set(path, font);
        this.memoryManager?.notifyLoaded(path, 'resources', 'Font');
        resolve(font);
      });
    });
  }

  public loadImageAsset(path: string, options?: LoadOptions): Promise<ImageAsset> {
    this.tagAsset(path, options?.tags);
    return new Promise((resolve, reject) => {
      resources.load(path, ImageAsset, (error, asset) => {
        if (error || !asset) {
          reject(error || new Error(`load image asset failed: ${path}`));
          return;
        }
        // ImageAsset 通常不直接 addRef，但為了記帳通報
        this.memoryManager?.notifyLoaded(path, 'resources', 'ImageAsset');
        resolve(asset);
      });
    });
  }

  /** +1 holder for a cached SpriteFrame */
  private retainSingleSpriteFrame(cacheKey: string): void {
    this.singleSpriteFrameHolders.set(cacheKey, (this.singleSpriteFrameHolders.get(cacheKey) ?? 0) + 1);
  }

  private holdWrappedTexture(key: string, texture: Texture2D): void {
    this.dropWrappedTexture(key);
    texture.addRef();
    this.wrappedTextures.set(key, texture);
  }

  // Count only by default: unregistered users may still draw it. Callers that pass autoReleaseTexture free it too.
  private dropWrappedTexture(key: string, autoRelease = false): void {
    this.wrappedTextures.get(key)?.decRef(autoRelease);
    this.wrappedTextures.delete(key);
  }

  public releaseAsset(path: string, opts?: ReleaseOpts): void {
    let released = false;
    const spriteFrameCandidates = this.buildSpriteFrameCandidates(path);
    if (this.jsonCache.has(path)) {
      this.jsonCache.get(path)?.decRef();
      this.jsonCache.delete(path);
      released = true;
    }
    if (this.prefabCache.has(path)) {
      this.prefabCache.get(path)?.decRef();
      this.prefabCache.delete(path);
      released = true;
    }
    if (this.spriteFrameCache.has(path)) {
      this.spriteFrameCache.get(path)?.forEach(asset => asset.decRef());
      this.spriteFrameCache.delete(path);
      released = true;
    }
    if (this.fontCache.has(path)) {
      this.fontCache.get(path)?.decRef();
      this.fontCache.delete(path);
      released = true;
    }
    spriteFrameCandidates.forEach(candidate => {
      const asset = this.singleSpriteFrameCache.get(candidate);
      if (asset && this.dropSpriteHolder(candidate, asset, !!opts?.autoReleaseTexture)) released = true;
    });
    
    if (released) {
      this.pathTags.delete(path);
      this.memoryManager?.notifyReleased(path);
    }
  }

  /** -1 holder; true when the cache entry was destroyed */
  private dropSpriteHolder(candidate: string, asset: SpriteFrame, autoReleaseTexture = false): boolean {
    // Other holders remain: decrement only (PROG-2-12481)
    const holders = (this.singleSpriteFrameHolders.get(candidate) ?? 1) - 1;
    if (holders > 0) {
      this.singleSpriteFrameHolders.set(candidate, holders);
      return false;
    }
    this.singleSpriteFrameHolders.delete(candidate);
    asset.decRef();
    this.dropWrappedTexture(candidate, autoReleaseTexture);
    this.singleSpriteFrameCache.delete(candidate);
    this.memoryManager?.notifyReleased(candidate);
    return true;
  }

  // Release only the frame the caller loaded; never whatever now sits at that path
  public releaseSpriteFrame(path: string, frame: unknown, opts?: ReleaseOpts): void {
    for (const candidate of this.buildSpriteFrameCandidates(path)) {
      const asset = this.singleSpriteFrameCache.get(candidate);
      if (asset && asset === frame) {
        this.dropSpriteHolder(candidate, asset, !!opts?.autoReleaseTexture);
        return;
      }
    }
  }

  /**
   * 根據單一標籤，全域釋放符合該標籤的所有資源
   */
  public releaseByTag(tag: string, opts?: ReleaseOpts): void {
    const pathsToRelease: string[] = [];
    this.pathTags.forEach((tags, path) => {
      if (tags.has(tag)) {
        pathsToRelease.push(path);
      }
    });

    // release only what this tag borrowed
    const borrows = this.tagBorrows.get(tag);
    pathsToRelease.forEach(path => {
      const times = Math.max(1, borrows?.get(path) ?? 1);
      for (let i = 0; i < times; i++) this.releaseAsset(path, opts);
      const tags = this.pathTags.get(path);
      if (tags) {
        tags.delete(tag);
        if (tags.size === 0) this.pathTags.delete(path);
      }
    });
    this.tagBorrows.delete(tag);
  }

  /**
   * 強制釋放指定路徑的資源（忽略 ref-count，直接從快取清除並通知 assetManager 釋放）。
   * 主要供 MemoryManager 在記憶體壓力時呼叫（M8 P3 onEvict 流程）。
   *
   * 與 releaseAsset() 的差異：
   *   - releaseAsset: 呼叫 asset.decRef()（仍走 ref-count 機制）
   *   - forceRelease:  直接從快取刪除 + assetManager.releaseAsset（繞過 ref-count）
   *
   * Unity 對照：Resources.UnloadAsset(asset)
   */
  public forceRelease(path: string): void {
    const tryRelease = (asset: Asset | undefined | null): void => {
      if (asset) {
        try { assetManager.releaseAsset(asset); } catch { /* silent */ }
      }
    };

    if (this.jsonCache.has(path)) {
      tryRelease(this.jsonCache.get(path));
      this.jsonCache.delete(path);
    }
    if (this.prefabCache.has(path)) {
      tryRelease(this.prefabCache.get(path));
      this.prefabCache.delete(path);
    }
    if (this.spriteFrameCache.has(path)) {
      this.spriteFrameCache.get(path)?.forEach(a => tryRelease(a));
      this.spriteFrameCache.delete(path);
    }
    if (this.fontCache.has(path)) {
      tryRelease(this.fontCache.get(path));
      this.fontCache.delete(path);
    }
    // singleSpriteFrameCache 可能以衍生 cacheKey 存入，逐一掃描
    for (const [key, frame] of this.singleSpriteFrameCache) {
      if (key === path || key.startsWith(`${path}/`)) {
        // Still held: skip destroy (PROG-2-12481)
        const holders = this.singleSpriteFrameHolders.get(key) ?? 0;
        if (holders > 0) {
          UCUFLogger.debug(LogCategory.LIFECYCLE, `[ResourceManager] forceRelease skipped held SpriteFrame (holders=${holders}): ${key}`);
          continue;
        }
        tryRelease(frame);
        this.dropWrappedTexture(key);
        this.singleSpriteFrameCache.delete(key);
        this.singleSpriteFrameHolders.delete(key);
      }
    }

    this.pathTags.delete(path);
    this.memoryManager?.notifyReleased(path);
  }

  // Resource scopes (frozen interface, see ResourceScope.ts)

  private _hub: ResourceHub | null = null;

  private get hub(): ResourceHub {
    return (this._hub ??= createResourceHub(createLegacyBackend(this)));
  }

  public scope(name: string): ResourceScope {
    return this.hub.scope(name);
  }

  public pin(path: string, kind: ResKind, opts?: ResLoadOpts): Promise<boolean> {
    return this.hub.pin(path, kind, opts);
  }

  public unpin(path: string, kind: ResKind, opts?: ResLoadOpts): void {
    this.hub.unpin(path, kind, opts);
  }

  public borrows(filter?: BorrowFilter): BorrowInfo[] {
    return this.hub.borrows(filter);
  }

  public scopeStats(): ResourceHubStats {
    return this.hub.stats();
  }

  // ─── DC-2-0004: 分層分頁載入 API ──────────────────────────────────────────

  private _pageLoader: import('../storage/DataPageLoader').DataPageLoader | null = null;

  /**
   * 注入 DataPageLoader（由 ServiceLoader.initialize() 呼叫）。
   * Unity 對照：相當於在 GameManager 中注入 Addressables IResourceLocator。
   */
  public bindPageLoader(loader: import('../storage/DataPageLoader').DataPageLoader): void {
    this._pageLoader = loader;
  }

  /**
   * 分層分頁載入武將資料。統一對外暴露分層載入接口，底層委託 DataPageLoader。
   *
   * Unity 對照：Addressables.LoadAssetsAsync<T>(label, callback)，
   * 搭配課程 Group / layer 來控制何時載入哪批資源。
   *
   * @param layer  層級：'L1'（陣容）| 'L2'（倉庫分頁）| 'L3'（詳情）| 'L4'（故事）| 'L5'（基因）
   * @param page   L2 使用的 page 編號（0-based），其他層忽略；負數表示接續上一頁 cursor
   * @param options 可選：{ uid?: string; faction?: string }
   * @returns PageResult<T> 分頁結果（含 data + cursor + elapsedMs）
   * @throws 若 DataPageLoader 未初始化（bindPageLoader 尚未呼叫）則丟出 Error
   */
  public async loadPagedData<T>(
    layer: import('../storage/DataPageLoader').LayerLevel,
    page: number = 0,
    options?: { uid?: string; faction?: string }
  ): Promise<import('../storage/DataPageLoader').PageResult<T>> {
    if (!this._pageLoader) {
      throw new Error(
        '[ResourceManager] loadPagedData: DataPageLoader 未初始化，請先呼叫 bindPageLoader()。'
      );
    }

    switch (layer) {
      case 'L1':
        return this._pageLoader.loadL1Active<T>();

      case 'L2': {
        const pageSize = 20;
        const cursor = page > 0
          ? { offset: page * pageSize, pageSize, hasMore: true }
          : null;
        return this._pageLoader.loadL2Page<T>(cursor, options?.faction);
      }

      case 'L3': {
        const uid = options?.uid;
        if (!uid) throw new Error('[ResourceManager] loadPagedData L3 需要 options.uid');
        const detail = await this._pageLoader.loadL3Detail<T>(uid);
        return {
          data: detail ? [detail] : [],
          cursor: { offset: 0, pageSize: 1, hasMore: false },
          elapsedMs: 0,
        };
      }

      case 'L4':
      case 'L5': {
        const uid = options?.uid;
        if (!uid) throw new Error(`[ResourceManager] loadPagedData ${layer} 需要 options.uid`);
        const data = await this._pageLoader.loadLayerData<T>(uid, layer);
        return {
          data: data ? [data] : [],
          cursor: { offset: 0, pageSize: 1, hasMore: false },
          elapsedMs: 0,
        };
      }

      default:
        throw new Error(`[ResourceManager] loadPagedData: 未知 layer "${String(layer)}"`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────

  /** Returns current cache entry counts for observability / debug. */
  public getCacheStats(): {
    json: number;
    prefab: number;
    spriteFrames: number;
    singleSpriteFrame: number;
    font: number;
    total: number;
  } {
    const json = this.jsonCache.size;
    const prefab = this.prefabCache.size;
    const spriteFrames = this.spriteFrameCache.size;
    const singleSpriteFrame = this.singleSpriteFrameCache.size;
    const font = this.fontCache.size;
    return { json, prefab, spriteFrames, singleSpriteFrame, font, total: json + prefab + spriteFrames + singleSpriteFrame + font };
  }

  public clearCache(): void {
    this.jsonCache.forEach((_, path) => this.memoryManager?.notifyReleased(path));
    this.jsonCache.forEach(asset => asset.decRef());
    this.jsonCache.clear();

    this.prefabCache.forEach((_, path) => this.memoryManager?.notifyReleased(path));
    this.prefabCache.forEach(asset => asset.decRef());
    this.prefabCache.clear();

    this.spriteFrameCache.forEach((_, path) => this.memoryManager?.notifyReleased(path));
    this.spriteFrameCache.forEach(assets => assets.forEach(asset => asset.decRef()));
    this.spriteFrameCache.clear();

    this.fontCache.forEach((_, path) => this.memoryManager?.notifyReleased(path));
    this.fontCache.forEach(font => font.decRef());
    this.fontCache.clear();
    
    this.singleSpriteFrameCache.forEach((_, path) => this.memoryManager?.notifyReleased(path));
    this.singleSpriteFrameCache.forEach(asset => asset.decRef());
    this.singleSpriteFrameCache.clear();
    Array.from(this.wrappedTextures.keys()).forEach((key) => this.dropWrappedTexture(key));
    this.singleSpriteFrameHolders.clear();
    
    // 清除標籤紀錄
    this.pathTags.clear();
  }
}
