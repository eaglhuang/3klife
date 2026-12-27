/**
 * SpineAtlasMerge — 戰場 Spine 多頁圖集執行期合併（PROG-2-10270）
 *
 * 根因（實測 draw call 逐項拆解）：騎兵／呂布骨架有 15～16 張 512 圖集頁，slot 繪製順序在各頁之間交錯，
 * Spine 每遇到貼圖不同就切一次 draw，一具騎兵 17～26 次；步、弓、盾、槍兵單頁，每具只有 1 次。
 * 101 具單位的 Spine 部分約 510 次 draw，騎兵就佔 480。
 * 做法：載入後把各頁貼圖用 GPU 拷貝併成單頁、改寫 atlas 文字（bounds 平移）、產生合併版 SkeletonData，
 * 骨骼、動畫、slot 順序、美術資產都不動，畫面等價，一具騎兵降為 1 次 draw。
 * 預設只在桌機瀏覽器啟用，可由 setSpineAtlasMergeEnabled／網址 ?spineMerge=0|1 切換、門檻 SPINE_ATLAS_MERGE_MIN_PAGES 可調；任何一步失敗都回傳原資料。
 */
import { Texture2D, director, gfx, sp, sys } from 'cc';

/** 骨架貼圖頁數達到這個數字才合併；單頁骨架本來就只有 1 次 draw，不處理。 */
export const SPINE_ATLAS_MERGE_MIN_PAGES = 3;
/** 合併後單邊上限（像素）；超過就放棄合併（手機貼圖上限保守取 2048）。 */
export const SPINE_ATLAS_MERGE_MAX_SIZE = 2048;

/**
 * 預設值：只在桌機瀏覽器啟用。合併貼圖與原貼圖戰鬥中並存（每個騎兵骨架約 +16MB），
 * 手機記憶體優先，原生與手機瀏覽器預設關閉；根治靠離線重打包圖集（見 PR 說明）。
 */
export function defaultSpineAtlasMergeEnabled(): boolean {
  try { return !!sys?.isBrowser && !sys.isNative && !sys.isMobile; } catch { return false; }
}
let mergeOverride: boolean | null = null;
/** 手動切換（設定／除錯用）；傳 null 回到預設。網址參數 ?spineMerge=1|0 優先於預設、低於這個手動設定。 */
export function setSpineAtlasMergeEnabled(enabled: boolean | null): void { mergeOverride = enabled; }
export function isSpineAtlasMergeEnabled(): boolean {
  if (mergeOverride !== null) return mergeOverride;
  try {
    const q = typeof location !== 'undefined' ? /[?&]spineMerge=([01])/.exec(location.search) : null;
    if (q) return q[1] === '1';
  } catch { /* 無 location 環境 */ }
  return defaultSpineAtlasMergeEnabled();
}

export interface AtlasPageSize { name: string; width: number; height: number }
export interface MergedAtlasText {
  text: string; width: number; height: number; name: string;
  /** 各頁在合併頁內的左上角位置（與 pages 同序） */
  origins: Array<{ x: number; y: number }>;
}

/**
 * 純函式：把多頁 atlas 文字併成單頁。格子大小取各頁最大寬高、近似方陣排列，region 的 bounds 依所在格子平移。
 * 只支援 Spine 4.x 文字格式（bounds:）；舊格式（xy:）、頁名對不上、頁表頭 pma 不是 false、合併後超過 maxSize 一律回傳 null。
 */
export function mergeAtlasText(atlasText: string, pages: ReadonlyArray<AtlasPageSize>, maxSize = SPINE_ATLAS_MERGE_MAX_SIZE): MergedAtlasText | null {
  if (pages.length < 2 || /^\s*xy\s*:/m.test(atlasText)) return null;
  const cellW = Math.max(...pages.map(p => p.width));
  const cellH = Math.max(...pages.map(p => p.height));
  const cols = Math.ceil(Math.sqrt(pages.length));
  const rows = Math.ceil(pages.length / cols);
  const width = cols * cellW, height = rows * cellH;
  if (width > maxSize || height > maxSize) return null;
  const origins = pages.map((_, i) => ({ x: (i % cols) * cellW, y: Math.floor(i / cols) * cellH }));
  const originOf = new Map<string, { x: number; y: number }>();
  pages.forEach((p, i) => originOf.set(p.name, origins[i]));
  const name = 'merged-atlas.png';
  const out: string[] = [name, `size: ${width},${height}`, 'filter: Linear,Linear', 'pma: false'];
  let cur: { x: number; y: number } | null = null;
  let inHeader = false; // 頁名之後、第一個 region 名稱之前的行是頁表頭，丟棄
  let regions = 0;
  for (const raw of atlasText.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    if (!line.includes(':')) {
      const page = originOf.get(line);
      if (page) { cur = page; inHeader = true; continue; }
      if (!cur) return null; // 還沒遇到任何頁就出現 region，格式不對
      inHeader = false;
      out.push(line); regions += 1;
      continue;
    }
    if (inHeader) {
      if (/^pma\s*:\s*true/i.test(line)) return null; // 預乘貼圖不合併（混合模式不同，保守處理）
      continue;
    }
    const bounds = /^bounds\s*:\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*$/.exec(line);
    if (bounds) {
      if (!cur) return null;
      out.push(`bounds: ${Number(bounds[1]) + cur.x},${Number(bounds[2]) + cur.y},${bounds[3]},${bounds[4]}`);
    } else out.push(line);
  }
  if (regions === 0) return null;
  return { text: out.join('\n'), width, height, name, origins };
}

interface MergedEntry { data: sp.SkeletonData; texture: Texture2D; users: number }
/** 原始骨架資料 → 合併版（含引用計數）；同一份原始資料只合併一次。 */
const mergedBySource = new Map<sp.SkeletonData, MergedEntry>();
/** 不需要或無法合併的原始資料（單頁、舊格式、建立失敗），不重複嘗試；弱參照不影響資源回收。 */
const unmergeable = new WeakSet<sp.SkeletonData>();

type PageImage = TexImageSource | ArrayBufferView;

/**
 * 讀取一頁的像素來源；讀不到有效像素就回 null（整個骨架退回不合併）。
 * 壓縮貼圖（ASTC 等）的 data 是壓縮資料，不能當 RGBA8888 拷進合併頁，一律回 null。
 * 原圖已被釋放時，HTMLImageElement 只是 src 被清空、物件還在，直接拷會得到黑色合併圖，所以先驗 complete／naturalWidth。
 */
export function imageOf(texture: Texture2D): PageImage | null {
  const image = texture.image as { data?: unknown; isValid?: boolean; isCompressed?: boolean } | null | undefined;
  if (!image || image.isValid === false || image.isCompressed) return null;
  const data = image.data;
  if (!data) return null;
  if (typeof HTMLImageElement !== 'undefined' && data instanceof HTMLImageElement) {
    if (!(data.complete && data.naturalWidth > 0)) return null;
  }
  if (typeof ImageBitmap !== 'undefined' && data instanceof ImageBitmap) {
    if (data.width === 0 || data.height === 0) return null;
  }
  return data as PageImage;
}

function buildMerged(source: sp.SkeletonData): MergedEntry | null {
  const textures: Texture2D[] = source.textures;
  const names: string[] = source.textureNames;
  if (!textures || textures.length < SPINE_ATLAS_MERGE_MIN_PAGES || names.length !== textures.length) return null;
  // 只處理 JSON 骨架（骨架檔本身原封不動帶進合併版）
  if (!source.skeletonJson) return null;
  const images = textures.map(imageOf);
  if (images.some(image => !image)) return null;
  const atlas = mergeAtlasText(source.atlasText, textures.map((t, i) => ({ name: names[i], width: t.width, height: t.height })));
  if (!atlas) return null;
  const texture = new Texture2D();
  try {
    texture.reset({ width: atlas.width, height: atlas.height, format: Texture2D.PixelFormat.RGBA8888, mipmapLevel: 1 });
    texture.setFilters(Texture2D.Filter.LINEAR, Texture2D.Filter.LINEAR);
    texture.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE);
    const gfxTexture = texture.getGFXTexture();
    const device = director.root?.device;
    if (!gfxTexture || !device) { texture.destroy(); return null; }
    const regions = textures.map((t, i) => {
      const region = new gfx.BufferTextureCopy();
      region.texOffset.x = atlas.origins[i].x; region.texOffset.y = atlas.origins[i].y;
      region.texExtent.width = t.width; region.texExtent.height = t.height; region.texExtent.depth = 1;
      return region;
    });
    // 網頁版頁圖是影像元素；原生版是位元組陣列，兩條路徑都支援
    if (ArrayBuffer.isView(images[0])) device.copyBuffersToTexture(images as ArrayBufferView[], gfxTexture, regions);
    else device.copyTexImagesToTexture(images as TexImageSource[], gfxTexture, regions);
    const data = new sp.SkeletonData();
    (data as unknown as { _uuid: string })._uuid = `${(source as unknown as { _uuid: string })._uuid}-merged`;
    data.name = `${source.name}-merged`;
    data.scale = source.scale;
    data.skeletonJson = source.skeletonJson;
    data.atlasText = atlas.text;
    data.textures = [texture];
    data.textureNames = [atlas.name];
    return { data, texture, users: 0 };
  } catch {
    if (texture.isValid) texture.destroy();
    return null;
  }
}

/**
 * 取得單位實際要用的骨架資料：多頁骨架回傳合併版，其餘（或失敗、功能關閉）回傳原資料。
 * 每次成功取得要配對一次 releaseMergedSkeleton，用引用計數決定何時銷毀合併貼圖。
 */
export function acquireMergedSkeleton(source: sp.SkeletonData): sp.SkeletonData {
  if (!isSpineAtlasMergeEnabled() || unmergeable.has(source)) return source;
  let entry = mergedBySource.get(source);
  if (!entry) {
    const built = buildMerged(source);
    if (!built) { unmergeable.add(source); return source; }
    entry = built; mergedBySource.set(source, entry);
  }
  entry.users += 1;
  return entry.data;
}

/** 歸還 acquireMergedSkeleton 取得的引用；最後一個使用者離開時銷毀合併貼圖與資料。 */
export function releaseMergedSkeleton(source: sp.SkeletonData): void {
  const entry = mergedBySource.get(source);
  if (!entry) return;
  entry.users -= 1;
  if (entry.users > 0) return;
  mergedBySource.delete(source);
  if (entry.data.isValid) entry.data.destroy();
  if (entry.texture.isValid) entry.texture.destroy();
}

/** 目前存活的合併版數量（測試與除錯用）。 */
export function mergedSkeletonCount(): number {
  return mergedBySource.size;
}
