/**
 * QGeneralWiring — 戰場取用 Q 武將／小兵的接線判斷（純 TypeScript、不依賴 cc）。
 *
 * 旗標 qGeneralEnabled 預設 false：關閉時 qGeneralSpineConfig／qSoldierSpineConfig 一律回傳 disabled，呼叫端走原本的骨架，行為與現在相同。
 * 開啟時：依 id 查 QGeneralRegistry，組出一份 UnitSpineConfig（路徑、1H 縮放、腳底、clip 對應、鏡像 skin）；
 * 任何一步不成立就回傳 ok:false ＋理由，呼叫端退回舊骨架。
 *
 * 調諧值（walkGroundSpeed、labelToFoot、speedMultiplier、maxAnimationSpeed、squad、tint 等）沿用同一單位的舊設定（template），
 * 只替換骨架路徑、displayScale、footOffset、clip 名稱與 mirrorSkin，避免步態手感在切換時跳變。
 *
 * 騎乘：
 *   - rideable（mounted 旗標且 mount／ride clip 存在，騎乘一體包，例如騎兵藍／紅）才允許 ridingTier>0 走 Q 路徑；
 *     騎乘 clip 對照：idle→ride（缺則 idle）、move／run→run＝gallop（缺則 walk）、retreat→walk、attack、hit、dodge→hit、fall→death（缺則 hit）。
 *     騎乘一體包不需要另外載入馬套件，馬已在骨架內；bobPx 設 0（起伏由骨架本身負責）。
 *   - 非 rideable 但 ridingTier>0（例如關羽、呂布 mounted=true 卻沒有馬的 clip）→ mounted_not_wired，退回舊騎乘包。
 * 獨立馬（kind=horse）不走武將／小兵接線（kind_mismatch）；馬的組裝方式待 Sonnet 判斷，見結果檔。
 */
import type { UnitSpineConfig } from './UnitPresentationConfig';
import type { ActionClip, UnitAction } from './UnitPresentationCore';
import type { QClipKey, QEntryKind } from './QBundleManifest';
import { QGeneralEntry, QGeneralRegistry, QFallbackReason } from './QGeneralRegistry';
import type { QResolvedClip } from './QClipResolver';

type QClipTable = Record<QClipKey, QResolvedClip>;

export interface QWireSettings {
  /** 武將總開關；false（預設）時武將走舊骨架。 */
  qGeneralEnabled: boolean;
  /** 小兵（隊伍單位）開關；false（預設）時小兵走舊骨架。與 qGeneralEnabled 互相獨立。 */
  qTroopEnabled: boolean;
  /** 獨立馬（kind=horse 騎手＋馬）開關；false（預設）時不組裝獨立馬。與其他旗標互相獨立。 */
  qHorseEnabled: boolean;
  /** 與 QBundleConfig.qBundleRoot 相同；資產路徑只由此設定與 manifest 組出。 */
  qBundleRoot: string;
  /** manifest 檔名（不含副檔名）。 */
  manifestName: string;
}

export const DEFAULT_Q_WIRE_SETTINGS: QWireSettings = {
  qGeneralEnabled: false,
  qTroopEnabled: false,
  qHorseEnabled: false,
  qBundleRoot: 'q-bundle',
  manifestName: 'manifest',
};

/** 讀設定物件；只有布林 true 才開啟（字串 "true" 等一律視為關）。缺欄位用預設值，不丟例外。 */
export function parseQWireSettings(raw: unknown): QWireSettings {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    qGeneralEnabled: o.qGeneralEnabled === true,
    qTroopEnabled: o.qTroopEnabled === true,
    qHorseEnabled: o.qHorseEnabled === true,
    qBundleRoot: typeof o.qBundleRoot === 'string' && o.qBundleRoot.trim() ? o.qBundleRoot.trim() : DEFAULT_Q_WIRE_SETTINGS.qBundleRoot,
    manifestName: typeof o.manifestName === 'string' && o.manifestName.trim() ? o.manifestName.trim() : DEFAULT_Q_WIRE_SETTINGS.manifestName,
  };
}

export type QWireMiss =
  | 'disabled'
  | 'troop_disabled'
  | 'horse_disabled'
  | 'mounted_not_wired'
  | 'ride_tier_mismatch'
  | 'kind_mismatch'
  | 'no_template'
  | 'path_failed'
  | 'idle_clip_missing'
  | QFallbackReason;

export type QWireResult =
  | { ok: true; config: UnitSpineConfig; entry: QGeneralEntry; warnings: string[] }
  | { ok: false; reason: QWireMiss; detail: string };

/**
 * 每個條目只組一次，避免每幀 sync 產生新物件（overlay 以 path 判斷是否換骨架）。
 * 小兵的 template 會因兵種外觀（例如騎兵依虎符染色的 tint）而不同，所以小兵再以 template 物件為第二層鍵；
 * 武將的 generalSpineConfig 每次都回新物件，武將只用單一鍵（沿用第一次組的設定，與改動前相同）。
 */
const configCache = new WeakMap<QGeneralEntry, WeakMap<object, UnitSpineConfig>>();
const ANY_TEMPLATE: object = {};

/** 單一 clip 對應：resolved 有名就用；沒有就以 idle 名替代（降級，見 warnings）。 */
function clipFor(r: QResolvedClip, idleName: string, duration: number, loop: boolean): ActionClip {
  return { name: r.clip ?? idleName, duration, loop };
}

/** 騎乘一體包的 clip 對照（rideable 條目）。 */
function rideClips(r: QClipTable, idle: string): Record<UnitAction, ActionClip> {
  return {
    idle: { name: r.ride.clip ?? idle, duration: 2, loop: true },
    move: clipFor(r.run.clip ? r.run : r.walk, idle, 0.8, true),
    retreat: clipFor(r.walk, idle, 1.2, true),
    attack: clipFor(r.attack, idle, 1.2, false),
    hit: clipFor(r.hit, idle, 0.8, false),
    dodge: clipFor(r.hit, idle, 0.9, false),
    fall: clipFor(r.death, r.hit.clip ?? idle, 1.8, false),
  };
}

/** 步行（非騎乘）的 clip 對照。 */
function walkClips(r: QClipTable, idle: string): Record<UnitAction, ActionClip> {
  return {
    idle: { name: idle, duration: 2, loop: true },
    move: clipFor(r.walk, idle, 0.8, true),
    retreat: clipFor(r.walk, idle, 1.2, true),
    attack: clipFor(r.attack, idle, 1.2, false),
    hit: clipFor(r.hit, idle, 0.8, false),
    dodge: clipFor(r.hit, idle, 0.9, false),
    fall: clipFor(r.death, r.hit.clip ?? idle, 1.8, false),
  };
}

export function buildQSpineConfig(entry: QGeneralEntry, template: UnitSpineConfig): UnitSpineConfig | null {
  const r = entry.resolvedClips;
  const idle = r.idle.clip;
  if (!idle || !entry.skeletonPath) return null;
  const rideable = entry.rideable;
  return {
    ...template,
    path: entry.skeletonPath,
    // 小兵的 1H 未量，沿用既有小兵 displayScale；武將用 one_h_px 換算（缺漏才沿用 template）。
    displayScale: entry.kind === 'soldier' ? template.displayScale : (entry.displayScale ?? template.displayScale),
    footOffset: entry.footOffset ?? template.footOffset,
    // 鏡像只用 Q 自己的 hand_mirror；沒有就不給名字（不沿用舊骨架的 skin 名，避免找不到 skin）。
    mirrorSkin: entry.mirrorSkin ?? undefined,
    // 騎乘一體包的起伏由骨架自己負責；步行沿用 template 的 bobPx。
    bobPx: rideable ? 0 : template.bobPx,
    // castClip 是舊騎乘包的專用施法名，Q 沒有 cast clip，清掉讓它沿用 attack。
    castClip: undefined,
    clips: rideable ? rideClips(r, idle) : walkClips(r, idle),
  };
}

/** 共用判斷：旗標、種類、騎乘、查表、舊設定、骨架失敗，全部通過才回傳 Q 設定。 */
function resolveQ(
  registry: QGeneralRegistry,
  settings: QWireSettings,
  id: string | null | undefined,
  template: UnitSpineConfig | null,
  kind: QEntryKind,
  ridingTier: number,
  hasFailed: ((path: string) => boolean) | undefined,
  enabled: boolean,
  offReason: 'disabled' | 'troop_disabled',
): QWireResult {
  if (!enabled) return { ok: false, reason: offReason, detail: offReason === 'disabled' ? 'qGeneralEnabled=false' : 'qTroopEnabled=false' };
  const look = registry.lookup(id);
  if (!look.ok) return { ok: false, reason: look.reason, detail: look.detail };
  const entry = look.entry;
  if (entry.kind !== kind) return { ok: false, reason: 'kind_mismatch', detail: `${entry.generalId} 是 ${entry.kind}，需要 ${kind}` };
  if (ridingTier > 0 && !entry.rideable) return { ok: false, reason: 'mounted_not_wired', detail: `ridingTier=${ridingTier}，${entry.generalId} 沒有騎乘 clip` };
  // 騎乘一體包含馬，步行單位不能拿來用（會多出一匹馬）。
  if (ridingTier <= 0 && entry.rideable) return { ok: false, reason: 'ride_tier_mismatch', detail: `${entry.generalId} 是騎乘包，但 ridingTier=0` };
  if (!template) return { ok: false, reason: 'no_template', detail: entry.generalId };
  const path = entry.skeletonPath!;
  if (hasFailed?.(path)) return { ok: false, reason: 'path_failed', detail: path };
  const tKey = kind === 'soldier' ? template : ANY_TEMPLATE;
  let byTemplate = configCache.get(entry);
  if (!byTemplate) { byTemplate = new WeakMap(); configCache.set(entry, byTemplate); }
  let config = byTemplate.get(tKey);
  if (!config) {
    const built = buildQSpineConfig(entry, template);
    if (!built) return { ok: false, reason: 'idle_clip_missing', detail: entry.generalId };
    config = built;
    byTemplate.set(tKey, config);
  }
  return { ok: true, config, entry, warnings: entry.warnings };
}

/**
 * 武將取用入口。template 為同一武將的舊設定（generalSpineConfig(id) 的結果），提供調諧值。
 * ridingTier>0 只在 rideable 條目時通過；hasFailed：骨架已載入失敗的路徑（沿用 SpineUnitOverlay.hasFailed）。
 */
export function qGeneralSpineConfig(
  registry: QGeneralRegistry,
  settings: QWireSettings,
  id: string | null | undefined,
  template: UnitSpineConfig | null,
  ridingTier = 0,
  hasFailed?: (path: string) => boolean,
): QWireResult {
  return resolveQ(registry, settings, id, template, 'general', ridingTier, hasFailed, settings.qGeneralEnabled, 'disabled');
}

/** 小兵取用入口（隊伍單位）；由 qTroopEnabled 控制（與 qGeneralEnabled 無關）；小兵的 displayScale 固定沿用 template。 */
export function qSoldierSpineConfig(
  registry: QGeneralRegistry,
  settings: QWireSettings,
  id: string | null | undefined,
  template: UnitSpineConfig | null,
  ridingTier = 0,
  hasFailed?: (path: string) => boolean,
): QWireResult {
  return resolveQ(registry, settings, id, template, 'soldier', ridingTier, hasFailed, settings.qTroopEnabled, 'troop_disabled');
}
