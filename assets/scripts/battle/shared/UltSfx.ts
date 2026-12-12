// @spec-source → 見 docs/cross-reference-index.md；PROG-2-11008 奧義演出音效掛點
import { services } from '../../core/managers/ServiceLoader';
import type { CutinConfig, CutinPanelConfig } from '../../shared/cutin/cutinCore';
import { playBattleClip, duckBattleBgmForUlt } from './BattleAudio';
import { scheduleBattleSfx } from './BattleSfxTimers';
import { sfxListedClipVolume } from '../../core/config/SfxVolumeTable';

/**
 * 奧義演出音效節點（資料在 data/battle-ult-sfx.json）。
 * cutin* 三個由 cut-in 時間軸播；impact／shake 在放招瞬間播；settle 在奧義時間窗內第一個命中播。
 */
export type UltSfxNode = 'cutinSlash' | 'cutinNameplate' | 'cutinTail' | 'impact' | 'shake' | 'settle';
export const ULT_SFX_NODES: readonly UltSfxNode[] = ['cutinSlash', 'cutinNameplate', 'cutinTail', 'impact', 'shake', 'settle'];

export interface UltSfxEntry {
  clip: string;
  volume: number;
  offsetSec: number;
  /** true＝暫代音（沿用近似既有音檔），專屬音檔到位後改 clip 並設 false */
  substitute: boolean;
}

export interface UltSfxConfig {
  settleMinGapSec: number;
  nodes: Record<UltSfxNode, UltSfxEntry>;
}

export const DEFAULT_ULT_SFX: UltSfxConfig = {
  settleMinGapSec: 1.5,
  nodes: {
    cutinSlash: { clip: 'sfx_atk_blade', volume: 0.85, offsetSec: 0.3, substitute: true },
    cutinNameplate: { clip: 'sfx_hit_clash', volume: 0.6, offsetSec: 0.12, substitute: true },
    cutinTail: { clip: 'ult_c_tail', volume: 0.9, offsetSec: 0.98, substitute: false },
    impact: { clip: 'cc0_hit_metal', volume: 0.95, offsetSec: 0, substitute: true },
    shake: { clip: 'boom', volume: 0.6, offsetSec: 0.03, substitute: true },
    settle: { clip: 'sfx_hit_body_a', volume: 0.9, offsetSec: 0, substitute: true },
  },
};

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const clamp = (v: unknown, lo: number, hi: number, fb: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb);

/** 解析設定；任何欄位缺漏或壞掉都退回預設，不丟例外。 */
export function parseUltSfx(raw: unknown): UltSfxConfig {
  const d = DEFAULT_ULT_SFX;
  if (!isRec(raw)) return d;
  const src = isRec(raw.nodes) ? raw.nodes : {};
  const nodes = {} as Record<UltSfxNode, UltSfxEntry>;
  for (const n of ULT_SFX_NODES) {
    const fb = d.nodes[n];
    const e = src[n];
    if (!isRec(e)) { nodes[n] = { ...fb }; continue; }
    nodes[n] = {
      clip: typeof e.clip === 'string' && e.clip.length > 0 ? e.clip : fb.clip,
      volume: clamp(e.volume, 0, 1, fb.volume),
      offsetSec: clamp(e.offsetSec, 0, 10, fb.offsetSec),
      substitute: typeof e.substitute === 'boolean' ? e.substitute : fb.substitute,
    };
  }
  return { settleMinGapSec: clamp(raw.settleMinGapSec, 0, 30, d.settleMinGapSec), nodes };
}

/**
 * 奧義 id → 節點覆蓋（data/battle-ult-sfx-by-ult.json 的 ults）。只能覆蓋 clip／volume；
 * 沒寫的節點沿用通用表（DEFAULT_ULT_SFX 或 battle-ult-sfx.json）的同一節點。
 */
export type UltSfxOverride = Partial<Pick<UltSfxEntry, 'clip' | 'volume'>>;
export type UltSfxByUltConfig = Record<string, Partial<Record<UltSfxNode, UltSfxOverride>>>;
export const DEFAULT_ULT_SFX_BY_ULT: UltSfxByUltConfig = {};

/** 解析奧義覆蓋表；壞掉的列直接略過，不丟例外。 */
export function parseUltSfxByUlt(raw: unknown): UltSfxByUltConfig {
  if (!isRec(raw) || !isRec(raw.ults)) return {};
  const out: UltSfxByUltConfig = {};
  for (const [ultId, nodesRaw] of Object.entries(raw.ults)) {
    if (!isRec(nodesRaw)) continue;
    const nodes: Partial<Record<UltSfxNode, UltSfxOverride>> = {};
    for (const n of ULT_SFX_NODES) {
      const e = nodesRaw[n];
      if (!isRec(e)) continue;
      const ov: UltSfxOverride = {};
      if (typeof e.clip === 'string' && e.clip.length > 0) ov.clip = e.clip;
      if (typeof e.volume === 'number' && Number.isFinite(e.volume)) ov.volume = clamp(e.volume, 0, 1, 1);
      if (ov.clip !== undefined || ov.volume !== undefined) nodes[n] = ov;
    }
    if (Object.keys(nodes).length > 0) out[ultId] = nodes;
  }
  return out;
}

/** 缺檔判斷：執行期用 audio 系統查；查不到或出錯一律當缺檔（退回通用音）。 */
export type UltSfxClipCheck = (clip: string) => boolean;
const runtimeHasClip: UltSfxClipCheck = (clip) => { try { return services().audio.hasClip(clip); } catch { return false; } };

/** 解析範圍：通用表、奧義覆蓋表、缺檔判斷；預設為執行期目前載入的設定。 */
export interface UltSfxScope {
  table?: UltSfxConfig;
  byUlt?: UltSfxByUltConfig;
  hasClip?: UltSfxClipCheck;
}

/**
 * 查某奧義某節點實際要用的音。順序：奧義覆蓋 → 缺覆蓋／查無奧義 → 通用節點；
 * 覆蓋的 clip 缺檔時整個退回通用節點（clip 與 volume 一起退）。
 */
export function resolveUltSfx(ultId: string | null | undefined, node: UltSfxNode, scope: UltSfxScope = {}): UltSfxEntry {
  const table = scope.table ?? current;
  const base = table.nodes[node];
  const ov = ultId ? (scope.byUlt ?? currentByUlt)[ultId]?.[node] : undefined;
  if (!ov) return base;
  const clip = ov.clip ?? base.clip;
  const hasClip = scope.hasClip ?? runtimeHasClip;
  if (!hasClip(clip)) return base;
  return { ...base, clip, volume: ov.volume ?? base.volume };
}

/** 把某奧義的覆蓋合進通用表，回傳新表（給 cut-in 補 cue、查 cue 音量用）。沒有覆蓋就原樣回傳。 */
export function resolveUltSfxTable(ultId: string | null | undefined, scope: UltSfxScope = {}): UltSfxConfig {
  const table = scope.table ?? current;
  if (!ultId) return table;
  const nodes = {} as Record<UltSfxNode, UltSfxEntry>;
  for (const n of ULT_SFX_NODES) nodes[n] = resolveUltSfx(ultId, n, { ...scope, table });
  return { ...table, nodes };
}

let current: UltSfxConfig = DEFAULT_ULT_SFX;
let currentByUlt: UltSfxByUltConfig = DEFAULT_ULT_SFX_BY_ULT;
let requested = false;
let pending: Promise<void> = Promise.resolve();
/** 最近一次奧義的 id：結算（settle）節點發生在命中瞬間，沒有奧義 id，改用這個。 */
let lastUltId: string | null = null;

export function getUltSfx(): UltSfxConfig { return current; }
export function setUltSfx(cfg: UltSfxConfig): void { current = cfg; }
export function getUltSfxByUlt(): UltSfxByUltConfig { return currentByUlt; }
export function setUltSfxByUlt(cfg: UltSfxByUltConfig): void { currentByUlt = cfg; }
/** 施放奧義時記下奧義 id（ultimateId，給之後的 settle 查覆蓋用）。 */
export function noteUltSfxUlt(ultId: string | null | undefined): void { lastUltId = ultId ?? null; }
export function getLastUltSfxUlt(): string | null { return lastUltId; }

/** 讀 data/battle-ult-sfx.json 與 data/battle-ult-sfx-by-ult.json（只讀一次）；失敗用預設。 */
export function ensureUltSfxConfig(): Promise<void> {
  if (requested) return pending;
  requested = true;
  try {
    const base = services().resource.loadJson<unknown>('data/battle-ult-sfx', { tags: ['battle'] })
      .then((raw) => { current = parseUltSfx(raw); })
      .catch(() => { /* 讀不到用預設 */ });
    const byUlt = services().resource.loadJson<unknown>('data/battle-ult-sfx-by-ult', { tags: ['battle'] })
      .then((raw) => { currentByUlt = parseUltSfxByUlt(raw); })
      .catch(() => { /* 讀不到就沒有覆蓋 */ });
    pending = Promise.all([base, byUlt]).then(() => undefined);
  } catch { /* 資源系統未就緒：用預設 */ }
  return pending;
}

function hasCue(config: CutinConfig, clip: string): boolean {
  if ((config.sfx ?? []).some((c) => c.key === clip)) return true;
  return config.panels.some((p) => (p.sfx ?? []).some((c) => c.key === clip));
}

function withPanelCue(panels: CutinPanelConfig[], index: number, key: string, offset: number): void {
  const p = panels[index];
  if (!p) return;
  // 偏移超出該格停留時間就貼在尾端前，避免落到下一格之後才響
  const hold = typeof p.hold === 'number' && p.hold > 0 ? p.hold : offset + 0.1;
  p.sfx = [...(p.sfx ?? []), { key, offset: Math.min(offset, Math.max(0, hold - 0.05)) }];
}

/**
 * 回傳補上斜切、名牌、收尾 cue 的新設定（不改原物件）：設定裡已有同 clip 的 cue 就不重複補。
 * 斜切貼在倒數第二格（單格就第一格）；名牌貼在第一個文字層所在格、文字層延遲處；收尾貼在最後一格。
 */
export function withUltCutinSfx(config: CutinConfig, table: UltSfxConfig = current): CutinConfig {
  if (!config || !Array.isArray(config.panels) || config.panels.length === 0) return config;
  const panels = config.panels.map((p) => ({ ...p, sfx: p.sfx ? [...p.sfx] : undefined }));
  const last = panels.length - 1;
  const { cutinSlash: slash, cutinNameplate: plate, cutinTail: tail } = table.nodes;
  if (!hasCue(config, slash.clip)) withPanelCue(panels, Math.max(0, last - 1), slash.clip, slash.offsetSec);
  const overlay = (config.textOverlays ?? [])[0];
  if (!hasCue(config, plate.clip)) withPanelCue(panels, overlay ? Math.min(last, Math.max(0, overlay.panelIndex)) : 0, plate.clip, (overlay?.delay ?? 0) + plate.offsetSec);
  if (!hasCue(config, tail.clip)) withPanelCue(panels, last, tail.clip, tail.offsetSec);
  return { ...config, panels };
}

const CUTIN_NODES: readonly UltSfxNode[] = ['cutinSlash', 'cutinNameplate', 'cutinTail'];

/**
 * cut-in cue 只有 key／offset、沒有音量欄位，所以播放端要依 clip 名回查資料表音量（PROG-2-11033）。
 * 不是 cutin* 節點的 clip：有列在 sfx-volume.json 的 clip 表就用該音量（PROG-2-11106，boom／thunder 0.5），沒列回 1（維持原行為）。
 */
export function ultCutinCueVolume(clip: string, table: UltSfxConfig = current): number {
  for (const n of CUTIN_NODES) {
    const e = table.nodes[n];
    if (e && e.clip === clip) return e.volume;
  }
  return sfxListedClipVolume(clip) ?? 1;
}

/** cut-in cue 播放：sfx 套資料表音量，voice 原樣（音量 1）。playSfx 由呼叫端注入。 */
export function playUltCutinCue(kind: 'sfx' | 'voice', clip: string, playSfx: (clip: string, volume: number) => void, table: UltSfxConfig = current): void {
  playSfx(clip, kind === 'sfx' ? ultCutinCueVolume(clip, table) : 1);
}

/** 傷害結算閘：奧義時間窗內只放行第一個命中，minGapSec 內不重複。 */
export class UltSettleGate {
  private last = -Infinity;
  allow(nowSec: number, windowActive: boolean, minGapSec: number): boolean {
    if (!windowActive || nowSec - this.last < minGapSec) return false;
    this.last = nowSec;
    return true;
  }
  reset(): void { this.last = -Infinity; }
}
export const ultSettleGate = new UltSettleGate();

/**
 * 播放放招瞬間／結算節點（impact、shake、settle）；offsetSec > 0 延遲播。走發聲池 cast 類別，缺檔靜音。
 * ultId（奧義 id，即 ultimateId）有值就先套該奧義覆蓋（PROG-2-11069）；settle 沒有奧義 id 時用最近一次 noteUltSfxUlt 記的。
 */
export function playUltSfx(node: UltSfxNode, ultId: string | null = null, scope: UltSfxScope = {}): void {
  // 放招瞬間（impact）壓低戰場 BGM，讓奧義音效不被背景曲蓋住
  if (node === 'impact') duckBattleBgmForUlt();
  const e =resolveUltSfx(ultId ?? (node === 'settle' ? lastUltId : null), node, scope);
  if (!e || !e.clip || e.volume <= 0) return;
  const play = (): void => { playBattleClip(e.clip, e.volume, node === 'settle' ? 'hit-heavy' : 'cast'); };
  if (e.offsetSec > 0) scheduleBattleSfx(play, e.offsetSec * 1000); else play();
}
