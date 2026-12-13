/**
 * QGeneralRegistry — 由 bundle manifest 建表：generalId → Q Spine 資產描述。純 TypeScript、不依賴 cc。
 * 找不到或不可用時 lookup() 回傳 { ok:false, reason }（明確的 fallback 理由），不丟例外；呼叫端依理由退回現有骨架。
 * 資產路徑只由設定的 qBundleRoot ＋ manifest 的 dir／skeleton／atlas 組出，不內嵌任何資產資料。
 */
import { QClipKey, QAnchors, QClipMap, QManifest, QManifestGeneral, QManifestIssue, QStatus, parseManifest } from './QBundleManifest';
import { QResolvedClip, resolveAllClips, degradedReasons } from './QClipResolver';
import { QLightingBinding, lightingBindingOf } from './QLightingSlots';
import { QScaleOptions, footOffsetOf, qDisplayScale } from './QBundleScale';

export interface QBundleConfig {
  /** bundle 根目錄（resources 相對路徑，不含結尾斜線），例如 'q-bundle'；資產由總PM 放進此路徑。 */
  qBundleRoot: string;
  /** manifest 檔名（相對 qBundleRoot、不含副檔名；cc resources.load 用）。 */
  manifestName: string;
  /** 允許使用的狀態；預設 PASS、REVIEW，DRAFT 要明確打開。 */
  allowStatuses: ReadonlyArray<QStatus>;
  scale: QScaleOptions;
}
export const DEFAULT_Q_BUNDLE_CONFIG: QBundleConfig = {
  qBundleRoot: 'q-bundle',
  manifestName: 'manifest',
  allowStatuses: ['PASS', 'REVIEW'],
  scale: {},
};
export function makeQBundleConfig(partial?: Partial<QBundleConfig> | null): QBundleConfig {
  const c = { ...DEFAULT_Q_BUNDLE_CONFIG, ...(partial ?? {}) };
  c.qBundleRoot = (c.qBundleRoot || DEFAULT_Q_BUNDLE_CONFIG.qBundleRoot).replace(/\/+$/, '');
  return c;
}

export interface QGeneralEntry {
  generalId: string;
  name: string | null;
  status: QStatus | null;
  statusReason: string | null;
  /** resources.load(path, sp.SkeletonData) 用的路徑（不含副檔名）；skeleton 欄位缺漏時為 null。 */
  skeletonPath: string | null;
  /** 含副檔名的完整路徑（診斷用）。 */
  skeletonFile: string | null;
  atlasPath: string | null;
  skeletonFormat: 'json' | 'skel' | null;
  skins: string[];
  views: string[];
  oneH: number | null;
  /** 依 1H 換算的戰場 displayScale；one_h_px 缺漏為 null（呼叫端沿用原值）。 */
  displayScale: number | null;
  anchors: QAnchors;
  /** UnitSpineConfig.footOffset 形式（骨架單位、y 向上）。 */
  footOffset: { x: number; y: number } | null;
  slots: Record<string, string | null>;
  lighting: QLightingBinding;
  clips: QClipMap;
  /** 8 個動作的解析結果（含降級）。 */
  resolvedClips: Record<QClipKey, QResolvedClip>;
  mounted: boolean;
  knownIssues: string[];
  /** 非致命提醒（clip 降級、缺 1H、REVIEW 狀態…）。 */
  warnings: string[];
}

export type QFallbackReason =
  | 'registry_empty'
  | 'general_not_found'
  | 'status_not_allowed'
  | 'skeleton_missing'
  | 'invalid_id';

export type QLookup =
  | { ok: true; entry: QGeneralEntry }
  | { ok: false; reason: QFallbackReason; detail: string };

const stripExt = (p: string): string => p.replace(/\.(json|skel|atlas|png)$/i, '');
const joinPath = (...parts: Array<string | null>): string =>
  parts.filter((p): p is string => !!p).map((p, i) => (i === 0 ? p.replace(/\/+$/, '') : p.replace(/^\/+|\/+$/g, ''))).filter(Boolean).join('/');

export function buildEntry(g: QManifestGeneral, config: QBundleConfig): QGeneralEntry {
  const base = joinPath(config.qBundleRoot, g.dir);
  const skeletonFile = g.skeleton ? joinPath(base, g.skeleton) : null;
  const resolvedClips = resolveAllClips(g.clips);
  const warnings: string[] = degradedReasons(resolvedClips);
  const displayScale = qDisplayScale(g.one_h_px, { ...config.scale, mounted: g.mounted });
  if (displayScale === null) warnings.push('one_h_px_missing_keep_default_scale');
  if (!g.anchors.foot) warnings.push('foot_anchor_missing');
  if (g.status === 'REVIEW' || g.status === 'DRAFT') warnings.push(`status_${g.status.toLowerCase()}`);
  if (g.mounted && !g.anchors.mount_seat) warnings.push('mount_seat_missing');
  return {
    generalId: g.id, name: g.name, status: g.status, statusReason: g.status_reason,
    skeletonPath: skeletonFile ? stripExt(skeletonFile) : null,
    skeletonFile,
    atlasPath: g.atlas ? joinPath(base, g.atlas) : null,
    skeletonFormat: g.skeleton ? (/\.skel$/i.test(g.skeleton) ? 'skel' : 'json') : null,
    skins: g.skins, views: g.views, oneH: g.one_h_px, displayScale,
    anchors: g.anchors, footOffset: footOffsetOf(g.anchors.foot),
    slots: g.slots, lighting: lightingBindingOf(g.slots, g.mounted),
    clips: g.clips, resolvedClips, mounted: g.mounted, knownIssues: g.known_issues, warnings,
  };
}

export class QGeneralRegistry {
  private entries = new Map<string, QGeneralEntry>();
  readonly issues: QManifestIssue[] = [];
  private loadReason: string | null = 'not_loaded';

  constructor(readonly config: QBundleConfig = DEFAULT_Q_BUNDLE_CONFIG) {}

  /** 由 manifest（JSON 文字或物件）建表；整份不合法時表保持原狀並回傳 reason，不丟例外。 */
  load(input: unknown): { ok: boolean; count: number; reason: string | null } {
    const p = parseManifest(input);
    this.issues.length = 0;
    this.issues.push(...p.issues);
    if (!p.ok || !p.manifest) { this.loadReason = p.reason; return { ok: false, count: this.entries.size, reason: p.reason }; }
    this.loadManifest(p.manifest);
    return { ok: true, count: this.entries.size, reason: null };
  }

  loadManifest(m: QManifest): void {
    this.entries.clear();
    for (const g of m.generals) this.entries.set(g.id, buildEntry(g, this.config));
    this.loadReason = this.entries.size === 0 ? 'manifest_has_no_generals' : null;
  }

  get size(): number { return this.entries.size; }
  /** 全部 id（含不可用者）。 */
  ids(): string[] { return Array.from(this.entries.keys()); }
  /** 未載入時的原因（已載入且有武將為 null）。 */
  get notReadyReason(): string | null { return this.loadReason; }

  /** 取原始表項（不檢查狀態）。 */
  peek(id: string): QGeneralEntry | null { return this.entries.get(id) ?? null; }

  /** 戰場取用：檢查狀態與骨架路徑，不可用則回傳 fallback 理由。 */
  lookup(id: string | null | undefined): QLookup {
    if (!id) return { ok: false, reason: 'invalid_id', detail: 'generalId 為空' };
    if (this.entries.size === 0) return { ok: false, reason: 'registry_empty', detail: this.loadReason ?? 'empty' };
    const e = this.entries.get(id);
    if (!e) return { ok: false, reason: 'general_not_found', detail: id };
    if (e.status && !this.config.allowStatuses.includes(e.status)) {
      return { ok: false, reason: 'status_not_allowed', detail: `${e.status}${e.statusReason ? `：${e.statusReason}` : ''}` };
    }
    if (!e.skeletonPath) return { ok: false, reason: 'skeleton_missing', detail: id };
    return { ok: true, entry: e };
  }
}

