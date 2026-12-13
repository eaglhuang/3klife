/**
 * QGeneralWiring — 戰場取用 Q 武將的接線判斷（純 TypeScript、不依賴 cc）。
 *
 * 旗標 qGeneralEnabled 預設 false：關閉時 qGeneralSpineConfig 一律回傳 disabled，呼叫端走原本的 generalSpineConfig，行為與現在相同。
 * 開啟時：依 generalId 查 QGeneralRegistry，組出一份 UnitSpineConfig（路徑、1H 縮放、腳底、clip 對應）；
 * 任何一步不成立就回傳 ok:false ＋理由，呼叫端退回舊骨架。
 *
 * 調諧值（walkGroundSpeed、labelToFoot、speedMultiplier、maxAnimationSpeed、mirrorSkin）沿用同一武將的舊步行設定（template），
 * 只替換骨架路徑、displayScale、footOffset 與 clip 名稱，避免步態手感在切換時跳變。
 * 騎乘（ridingTier > 0）暫不走 Q 路徑，維持舊騎乘包。
 */
import type { UnitSpineConfig } from './UnitPresentationConfig';
import type { ActionClip, UnitAction } from './UnitPresentationCore';
import { QGeneralEntry, QGeneralRegistry, QFallbackReason } from './QGeneralRegistry';
import type { QResolvedClip } from './QClipResolver';

export interface QWireSettings {
  /** 總開關；false（預設）時戰場完全走舊路徑。 */
  qGeneralEnabled: boolean;
  /** 與 QBundleConfig.qBundleRoot 相同；資產路徑只由此設定與 manifest 組出。 */
  qBundleRoot: string;
  /** manifest 檔名（不含副檔名）。 */
  manifestName: string;
}

export const DEFAULT_Q_WIRE_SETTINGS: QWireSettings = {
  qGeneralEnabled: false,
  qBundleRoot: 'q-bundle',
  manifestName: 'manifest',
};

/** 讀設定物件；只有布林 true 才開啟（字串 "true" 等一律視為關）。缺欄位用預設值，不丟例外。 */
export function parseQWireSettings(raw: unknown): QWireSettings {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    qGeneralEnabled: o.qGeneralEnabled === true,
    qBundleRoot: typeof o.qBundleRoot === 'string' && o.qBundleRoot.trim() ? o.qBundleRoot.trim() : DEFAULT_Q_WIRE_SETTINGS.qBundleRoot,
    manifestName: typeof o.manifestName === 'string' && o.manifestName.trim() ? o.manifestName.trim() : DEFAULT_Q_WIRE_SETTINGS.manifestName,
  };
}

export type QWireMiss =
  | 'disabled'
  | 'mounted_not_wired'
  | 'no_template'
  | 'path_failed'
  | 'idle_clip_missing'
  | QFallbackReason;

export type QWireResult =
  | { ok: true; config: UnitSpineConfig; entry: QGeneralEntry; warnings: string[] }
  | { ok: false; reason: QWireMiss; detail: string };

/** 每個武將 entry 只組一次，避免每幀 sync 產生新物件（overlay 以 path 判斷是否換骨架）。 */
const configCache = new WeakMap<QGeneralEntry, UnitSpineConfig>();

/** 單一 clip 對應：resolved 有名就用；沒有就以 idle 名替代（降級，見 warnings）。 */
function clipFor(r: QResolvedClip, idleName: string, duration: number, loop: boolean): ActionClip {
  return { name: r.clip ?? idleName, duration, loop };
}

export function buildQSpineConfig(entry: QGeneralEntry, template: UnitSpineConfig): UnitSpineConfig | null {
  const r = entry.resolvedClips;
  const idle = r.idle.clip;
  if (!idle || !entry.skeletonPath) return null;
  const clips: Record<UnitAction, ActionClip> = {
    idle: { name: idle, duration: 2, loop: true },
    move: clipFor(r.walk, idle, 0.8, true),
    retreat: clipFor(r.walk, idle, 1.2, true),
    attack: clipFor(r.attack, idle, 1.2, false),
    hit: clipFor(r.hit, idle, 0.8, false),
    dodge: clipFor(r.hit, idle, 0.9, false),
    fall: clipFor(r.death, r.hit.clip ?? idle, 1.8, false),
  };
  return {
    ...template,
    path: entry.skeletonPath,
    displayScale: entry.displayScale ?? template.displayScale,
    footOffset: entry.footOffset ?? template.footOffset,
    clips,
  };
}

/**
 * 戰場取用入口。template 為同一武將的舊步行設定（generalSpineConfig(id) 的結果），提供調諧值。
 * hasFailed：骨架已載入失敗的路徑（沿用 SpineUnitOverlay.hasFailed），命中就退回舊骨架。
 */
export function qGeneralSpineConfig(
  registry: QGeneralRegistry,
  settings: QWireSettings,
  id: string | null | undefined,
  template: UnitSpineConfig | null,
  ridingTier = 0,
  hasFailed?: (path: string) => boolean,
): QWireResult {
  if (!settings.qGeneralEnabled) return { ok: false, reason: 'disabled', detail: 'qGeneralEnabled=false' };
  if (ridingTier > 0) return { ok: false, reason: 'mounted_not_wired', detail: `ridingTier=${ridingTier}` };
  const look = registry.lookup(id);
  if (!look.ok) return { ok: false, reason: look.reason, detail: look.detail };
  if (!template) return { ok: false, reason: 'no_template', detail: look.entry.generalId };
  const entry = look.entry;
  const path = entry.skeletonPath!;
  if (hasFailed?.(path)) return { ok: false, reason: 'path_failed', detail: path };
  let config = configCache.get(entry);
  if (!config) {
    const built = buildQSpineConfig(entry, template);
    if (!built) return { ok: false, reason: 'idle_clip_missing', detail: entry.generalId };
    config = built;
    configCache.set(entry, config);
  }
  return { ok: true, config, entry, warnings: entry.warnings };
}
