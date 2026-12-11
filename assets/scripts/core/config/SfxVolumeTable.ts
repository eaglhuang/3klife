// 音效音量表（PROG-2-11106）：音量值全在 data/sfx-volume.json，這裡只負責解析與查表。
// cue 表：戰鬥語意鍵（BATTLE_AUDIO_CUE）→ 音量，呼叫端沒傳音量時使用。
// clip 表：音檔名 → 音量，給 VFX 與 ActionSystem 這類沒帶音量的呼叫；沒列的用 defaultClip。

export interface SfxVolumeTable {
  cue: Record<string, number>;
  clip: Record<string, number>;
  defaultClip: number;
}

/** 解析失敗或尚未載入時的備援值；正式數值以 data/sfx-volume.json 為準。 */
export const FALLBACK_SFX_VOLUME_TABLE: SfxVolumeTable = {
  cue: {},
  clip: {},
  defaultClip: 1,
};

function clamp01(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null;
}

function volumeMap(src: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!src || typeof src !== 'object') return out;
  for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
    const n = clamp01(v);
    if (k && n !== null) out[k] = n;
  }
  return out;
}

export function parseSfxVolumeTable(raw: unknown): SfxVolumeTable {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    cue: volumeMap(root.cue),
    clip: volumeMap(root.clip),
    defaultClip: clamp01(root.defaultClip) ?? FALLBACK_SFX_VOLUME_TABLE.defaultClip,
  };
}

let current: SfxVolumeTable = FALLBACK_SFX_VOLUME_TABLE;

export function setSfxVolumeTable(table: SfxVolumeTable): void {
  current = table;
}

/** 戰鬥 cue 的預設音量；表內沒列回 undefined，由呼叫端決定。 */
export function sfxCueVolume(cue: string): number | undefined {
  return current.cue[cue];
}

/** 直接以音檔名查音量；沒列用 defaultClip。 */
export function sfxClipVolume(clip: string): number {
  return current.clip[clip] ?? current.defaultClip;
}

/** 音檔名有明確列在 clip 表才回音量；沒列回 undefined（給沿用既有行為的呼叫端判斷）。 */
export function sfxListedClipVolume(clip: string): number | undefined {
  return current.clip[clip];
}
