// @spec-source → 見 docs/cross-reference-index.md
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { services } from '../../core/managers/ServiceLoader';
import { BATTLE_AUDIO_CUE, playBattleAudio, type BattleAudioCue } from './BattleAudio';
import { scheduleBattleSfx } from './BattleSfxTimers';

/**
 * 戰中事件音效（PROG-2-11090）：既有戰場事件（KinRescue、LastSpurt…）原本沒有任何聲音，
 * 由資料表 assets/resources/data/battle-event-sfx.json 指定「事件名 → 音效 cue」，
 * 事件發生時照表播一聲。純表驅動：表內沒列的事件完全不動，不改戰鬥規則。
 */
export const BATTLE_EVENT_SFX_PATH = 'data/battle-event-sfx';

export interface BattleEventSfxEntry {
  cue: BattleAudioCue;
  /** 音量隨機範圍 [最小, 最大]，0~1 */
  volume: [number, number];
  /** 同一事件的最小間隔（毫秒）；同刻連發只播第一聲，避免疊成爆音 */
  throttleMs: number;
}

const DEFAULT_EVENT_SFX_VOLUME = 0.6;
const DEFAULT_EVENT_SFX_THROTTLE_MS = 300;
const VALID_CUES = new Set<string>(Object.values(BATTLE_AUDIO_CUE));

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** 解析事件音效表；cue 不認識的條目直接丟棄，欄位缺漏用預設值，不丟例外。 */
export function parseBattleEventSfxConfig(raw: unknown): Record<string, BattleEventSfxEntry> {
  const out: Record<string, BattleEventSfxEntry> = {};
  const events = raw && typeof raw === 'object' ? (raw as { events?: unknown }).events : null;
  if (!events || typeof events !== 'object') return out;
  for (const [eventName, value] of Object.entries(events as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const entry = value as Record<string, unknown>;
    if (typeof entry.cue !== 'string' || !VALID_CUES.has(entry.cue)) continue;
    const range = Array.isArray(entry.volume) && entry.volume.length === 2
      && entry.volume.every((n) => typeof n === 'number' && Number.isFinite(n))
      ? entry.volume as number[]
      : [DEFAULT_EVENT_SFX_VOLUME, DEFAULT_EVENT_SFX_VOLUME];
    const lo = clamp01(Math.min(range[0], range[1]));
    const hi = clamp01(Math.max(range[0], range[1]));
    const throttleMs = typeof entry.throttleMs === 'number' && Number.isFinite(entry.throttleMs) && entry.throttleMs >= 0
      ? entry.throttleMs
      : DEFAULT_EVENT_SFX_THROTTLE_MS;
    out[eventName] = { cue: entry.cue as BattleAudioCue, volume: [lo, hi], throttleMs };
  }
  return out;
}

/** 在音量範圍內隨機取一個值（rand 可注入以利測試）。 */
export function pickEventSfxVolume(entry: BattleEventSfxEntry, rand: () => number = Math.random): number { // determinism-allow: 表現層（音效／粒子），不影響戰鬥狀態
  const [lo, hi] = entry.volume;
  return lo + (hi - lo) * clamp01(rand());
}

/** 同一事件的節流：窗口內第二次起不播。 */
export class BattleEventSfxThrottle {
  private readonly lastPlayedMs = new Map<string, number>();

  shouldPlay(eventName: string, nowMs: number, windowMs: number): boolean {
    const last = this.lastPlayedMs.get(eventName);
    if (last !== undefined && nowMs - last < windowMs) return false;
    this.lastPlayedMs.set(eventName, nowMs);
    return true;
  }

  reset(): void {
    this.lastPlayedMs.clear();
  }
}

/** 單挑音效種類（PROG-2-11123）：交鋒與分勝負發生在演出時間點，不能直接綁事件，另列在表的 duel 區塊 */
export const DUEL_SFX_KINDS = ['hit', 'crit', 'dodge', 'win', 'lose'] as const;
export type DuelSfxKind = typeof DUEL_SFX_KINDS[number];
export interface DuelSfxEntry extends BattleEventSfxEntry { delayMs: number }

/** 解析 duel 區塊；欄位規則同 events，delayMs 缺或不合法為 0。 */
export function parseDuelSfxConfig(raw: unknown): Partial<Record<DuelSfxKind, DuelSfxEntry>> {
  const duel = (raw as { duel?: Record<string, { delayMs?: unknown }> } | null)?.duel;
  const parsed = parseBattleEventSfxConfig({ events: duel });
  const out: Partial<Record<DuelSfxKind, DuelSfxEntry>> = {};
  for (const kind of DUEL_SFX_KINDS) {
    const entry = parsed[kind];
    if (!entry) continue;
    const delay = duel?.[kind]?.delayMs;
    out[kind] = { ...entry, delayMs: typeof delay === 'number' && Number.isFinite(delay) && delay > 0 ? delay : 0 };
  }
  return out;
}

let duelSfxTable: Partial<Record<DuelSfxKind, DuelSfxEntry>> = {};
const duelSfxThrottle = new BattleEventSfxThrottle();

/** 一招交鋒該播哪一類 */
export function duelHitSfxKind(hit: { dodged?: boolean; crit?: boolean }): DuelSfxKind {
  return hit.dodged ? 'dodge' : hit.crit ? 'crit' : 'hit';
}

/** 依表播一聲單挑音效；表沒載到或沒列就不出聲。withDelay：配合出手動畫延後。 */
export function playDuelSfx(kind: DuelSfxKind, withDelay = false): void {
  const entry = duelSfxTable[kind];
  if (!entry) return;
  const play = (): void => {
    if (duelSfxThrottle.shouldPlay(kind, Date.now(), entry.throttleMs)) playBattleAudio(entry.cue, pickEventSfxVolume(entry));
  };
  if (withDelay && entry.delayMs > 0) scheduleBattleSfx(play, entry.delayMs);
  else play();
}

export interface BattleEventBusLike {
  on(eventName: string, handler: (data?: unknown) => void): () => void;
}

/**
 * 載入事件音效表並綁到事件匯流排；回傳解除綁定函式（離開戰場時呼叫）。
 * 表還沒載完就解除時，載完後不會再綁。
 */
export function bindBattleEventSfx(
  bus: BattleEventBusLike,
  nowMs: () => number = Date.now,
  rand: () => number = Math.random, // determinism-allow: 表現層（音效／粒子），不影響戰鬥狀態
): () => void {
  let disposed = false;
  const unsubs: Array<() => void> = [];
  const throttle = new BattleEventSfxThrottle();
  services().resource.loadJson<unknown>(BATTLE_EVENT_SFX_PATH, { tags: ['battle'] })
    .then((raw) => {
      if (disposed) return;
      const table = parseBattleEventSfxConfig(raw);
      duelSfxTable = parseDuelSfxConfig(raw);
      duelSfxThrottle.reset();
      for (const [eventName, entry] of Object.entries(table)) {
        unsubs.push(bus.on(eventName, () => {
          if (!throttle.shouldPlay(eventName, nowMs(), entry.throttleMs)) return;
          playBattleAudio(entry.cue, pickEventSfxVolume(entry, rand));
        }));
      }
    })
    .catch((error) => UCUFLogger.warn(LogCategory.BATTLE, '[BattleEventSfx] 事件音效表載入失敗', error));
  return () => {
    disposed = true;
    for (const unsub of unsubs.splice(0)) unsub();
  };
}
