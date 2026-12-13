/**
 * QBundleManifest — Q 版武將資產包（bundle/manifest.json，schema:1）的型別與寬鬆驗證。純 TypeScript、不依賴 cc。
 * 原則：欄位缺漏一律補 null／空陣列，不丟例外；只有「整份不是 schema:1」或「武將沒有 id」才算結構性錯誤。
 * 資產（圖、skeleton、atlas）不進 3klife，這裡只處理 manifest 文字。
 */

export type QStatus = 'PASS' | 'REVIEW' | 'DRAFT';
export const Q_CLIP_KEYS = ['idle', 'walk', 'run', 'attack', 'hit', 'death', 'mount', 'ride'] as const;
export type QClipKey = typeof Q_CLIP_KEYS[number];
export type QClipMap = Record<QClipKey, string | null>;
export type QPoint = [number, number];
/** 條目種類：general＝武將（戰場單位）、soldier＝小兵（隊伍單位）、horse＝獨立馬套件（只給騎乘組裝用）。 */
export const Q_ENTRY_KINDS = ['general', 'soldier', 'horse'] as const;
export type QEntryKind = typeof Q_ENTRY_KINDS[number];

export interface QAnchors { foot: QPoint | null; grip: QPoint | null; mount_seat: QPoint | null }

export interface QManifestGeneral {
  id: string;
  /** 條目種類；manifest 沒寫時依 id 推：soldier_ 開頭為 soldier，其餘為 general。 */
  kind: QEntryKind;
  name: string | null;
  status: QStatus | null;
  status_reason: string | null;
  source_branch: string | null;
  source_sha: string | null;
  dir: string | null;
  skeleton: string | null;
  atlas: string | null;
  pages: string[];
  views: string[];
  skins: string[];
  one_h_px: number | null;
  anchors: QAnchors;
  /** 角色名 → spine slot 名（weapon / shadow / ...），值可為 null。 */
  slots: Record<string, string | null>;
  clips: QClipMap;
  mounted: boolean;
  /** 騎乘用獨立馬條目的 id（kind=horse）；沒寫為 null。只給 QHorseWire 組裝用。 */
  horse: string | null;
  known_issues: string[];
}

export interface QManifest {
  schema: 1;
  generated_at: string | null;
  scale_unit: string | null;
  generals: QManifestGeneral[];
}

export interface QManifestIssue { generalId: string | null; field: string; message: string }
export interface QManifestParse { ok: boolean; manifest: QManifest | null; issues: QManifestIssue[]; reason: string | null }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
/** 資源相對路徑：拒絕絕對路徑、磁碟代號、URL、反斜線、`..` 跳出（資源只能由設定的根目錄往下取）。 */
export function isSafeRelPath(v: string): boolean {
  if (v.startsWith('/') || v.includes('\\') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(v)) return false;
  return !v.split('/').some(seg => seg === '..');
}
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
function point(v: unknown): QPoint | null {
  return Array.isArray(v) && v.length >= 2 && num(v[0]) !== null && num(v[1]) !== null ? [v[0] as number, v[1] as number] : null;
}

/** 由 id 推斷條目種類（只在 manifest 沒寫 kind 時用）。 */
export function inferKindFromId(id: string): QEntryKind {
  if (id.startsWith('soldier_')) return 'soldier';
  if (id.startsWith('horse_') || id.includes('__horse_')) return 'horse';
  return 'general';
}

/** 解析單一武將；沒有字串 id 回傳 null。 */
export function normalizeGeneral(raw: unknown, issues: QManifestIssue[] = []): QManifestGeneral | null {
  if (!isObj(raw)) { issues.push({ generalId: null, field: 'generals[]', message: '不是物件，略過' }); return null; }
  const id = str(raw.id);
  if (!id) { issues.push({ generalId: null, field: 'id', message: '缺 id，略過' }); return null; }
  const warn = (field: string, message: string) => issues.push({ generalId: id, field, message });

  const kindRaw = str(raw.kind);
  const kindKnown = (Q_ENTRY_KINDS as readonly string[]).includes(kindRaw ?? '') ? kindRaw as QEntryKind : null;
  if (kindRaw !== null && !kindKnown) warn('kind', `未知種類 ${JSON.stringify(kindRaw)}，依 id 推斷`);
  // 無 kind 欄位時依 id 推斷：soldier_* → 小兵；horse_* 或 <武將>__horse_<skin>（如 ma_dai__horse_bay）→ 獨立馬；其餘武將。
  const kind: QEntryKind = kindKnown ?? inferKindFromId(id);

  const st = str(raw.status);
  const status: QStatus | null = st === 'PASS' || st === 'REVIEW' || st === 'DRAFT' ? st : null;
  if (raw.status !== undefined && raw.status !== null && !status) warn('status', `未知狀態 ${JSON.stringify(raw.status)}，當 null`);

  const anchorsRaw = isObj(raw.anchors) ? raw.anchors : {};
  const clipsRaw = isObj(raw.clips) ? raw.clips : {};
  const clips = {} as QClipMap;
  for (const k of Q_CLIP_KEYS) clips[k] = str(clipsRaw[k]);

  const slots: Record<string, string | null> = {};
  if (isObj(raw.slots)) for (const k of Object.keys(raw.slots)) { if (k === '__proto__') continue; slots[k] = str(raw.slots[k]); }

  const safe = (field: string, v: unknown): string | null => {
    const t = str(v);
    if (t !== null && !isSafeRelPath(t)) { warn(field, `路徑不安全（${JSON.stringify(t)}），當 null`); return null; }
    return t;
  };
  const oneH = num(raw.one_h_px);
  if (oneH !== null && oneH <= 0) warn('one_h_px', '必須 > 0，當 null');

  return {
    id, kind,
    name: str(raw.name), status, status_reason: str(raw.status_reason),
    source_branch: str(raw.source_branch), source_sha: str(raw.source_sha),
    dir: safe('dir', raw.dir), skeleton: safe('skeleton', raw.skeleton), atlas: safe('atlas', raw.atlas),
    pages: strList(raw.pages), views: strList(raw.views), skins: strList(raw.skins),
    one_h_px: oneH !== null && oneH > 0 ? oneH : null,
    anchors: { foot: point(anchorsRaw.foot), grip: point(anchorsRaw.grip), mount_seat: point(anchorsRaw.mount_seat) },
    slots, clips,
    mounted: raw.mounted === true,
    horse: str(raw.horse),
    known_issues: strList(raw.known_issues),
  };
}

/** 驗證並正規化 manifest（輸入可為 JSON 文字或已解析物件）。不丟例外。 */
export function parseManifest(input: unknown): QManifestParse {
  const issues: QManifestIssue[] = [];
  let raw: unknown = input;
  if (typeof input === 'string') {
    try { raw = JSON.parse(input); } catch (e) { return { ok: false, manifest: null, issues, reason: 'manifest_json_invalid' }; }
  }
  if (!isObj(raw)) return { ok: false, manifest: null, issues, reason: 'manifest_not_object' };
  if (raw.schema !== 1) return { ok: false, manifest: null, issues, reason: `manifest_schema_unsupported:${String(raw.schema)}` };
  const list = Array.isArray(raw.generals) ? raw.generals : null;
  if (!list) issues.push({ generalId: null, field: 'generals', message: '缺 generals 陣列，視為空' });

  const generals: QManifestGeneral[] = [];
  const seen = new Set<string>();
  for (const g of list ?? []) {
    const n = normalizeGeneral(g, issues);
    if (!n) continue;
    if (seen.has(n.id)) { issues.push({ generalId: n.id, field: 'id', message: '重複 id，保留第一筆' }); continue; }
    seen.add(n.id);
    generals.push(n);
  }
  return { ok: true, reason: null, issues, manifest: { schema: 1, generated_at: str(raw.generated_at), scale_unit: str(raw.scale_unit), generals } };
}
