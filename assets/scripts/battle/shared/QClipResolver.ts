/**
 * QClipResolver — 把戰場動作（idle/walk/run/attack/hit/death/mount/ride）對到 Q 武將實際有的 clip，缺 clip 時依規則降級。
 * 純函式、不依賴 cc。clip 名稱以 manifest.clips 為準；可再給 skeleton 實際有的動畫名集合（hasAnimation）二次確認。
 *
 * 降級規則（依序，第一個存在者勝出）：
 *   idle   ：無 → null（停在 setup pose）
 *   walk   ：walk → run（timeScale 0.7）→ idle（走路改成滑行）
 *   run    ：run → walk（timeScale 1.4）→ idle
 *   attack ：attack → null（只靠戰場的 lunge 位移與閃白）
 *   hit    ：hit → null（只靠戰場的閃白／震動）
 *   death  ：death → hit 後淡出（fadeOut）→ idle 凍結後淡出（fadeOut）→ null＋淡出
 *   mount  ：mount → null（略過上馬過場，直接 ride）
 *   ride   ：ride → idle（騎乘站姿）→ null
 * degraded=true 代表不是原 key 的 clip；reason 說明原因，方便日誌與整合驗收。
 */
import { Q_CLIP_KEYS, QClipKey, QClipMap } from './QBundleManifest';

export interface QResolvedClip {
  /** 要播放的 spine 動畫名；null＝沒有可播的 clip（呼叫端維持現狀／只做位移特效）。 */
  clip: string | null;
  /** 實際取用的來源 key（降級時與請求的 key 不同）。 */
  source: QClipKey | null;
  timeScale: number;
  loop: boolean;
  /** 播完（或動作開始後）需要整體淡出（死亡缺 clip 時）。 */
  fadeOut: boolean;
  degraded: boolean;
  reason: string | null;
}

type Step = { key: QClipKey; timeScale?: number; fadeOut?: boolean };
const CHAINS: Record<QClipKey, Step[]> = {
  idle: [{ key: 'idle' }],
  walk: [{ key: 'walk' }, { key: 'run', timeScale: 0.7 }, { key: 'idle' }],
  run: [{ key: 'run' }, { key: 'walk', timeScale: 1.4 }, { key: 'idle' }],
  attack: [{ key: 'attack' }],
  hit: [{ key: 'hit' }],
  death: [{ key: 'death' }, { key: 'hit', fadeOut: true }, { key: 'idle', fadeOut: true }],
  mount: [{ key: 'mount' }],
  ride: [{ key: 'ride' }, { key: 'idle' }],
};
const LOOPING: ReadonlySet<QClipKey> = new Set<QClipKey>(['idle', 'walk', 'run', 'ride']);

export type HasAnimation = (name: string) => boolean;

export function resolveClip(clips: Partial<QClipMap> | null | undefined, want: QClipKey, hasAnimation?: HasAnimation): QResolvedClip {
  const chain = CHAINS[want];
  const usable = (k: QClipKey): string | null => {
    const name = clips?.[k] ?? null;
    if (!name) return null;
    if (hasAnimation && !hasAnimation(name)) return null;
    return name;
  };
  for (let i = 0; i < chain.length; i++) {
    const step = chain[i];
    const name = usable(step.key);
    if (!name) continue;
    return {
      clip: name, source: step.key, timeScale: step.timeScale ?? 1, loop: LOOPING.has(step.key) && !step.fadeOut,
      fadeOut: !!step.fadeOut, degraded: i > 0,
      reason: i > 0 ? `${want}_missing_use_${step.key}` : null,
    };
  }
  // 整條鏈都沒有：death 仍要求淡出，不讓單位卡在場上。
  return { clip: null, source: null, timeScale: 1, loop: false, fadeOut: want === 'death', degraded: true, reason: `${want}_missing_no_clip` };
}

/** 一次解析全部 8 個動作。 */
export function resolveAllClips(clips: Partial<QClipMap> | null | undefined, hasAnimation?: HasAnimation): Record<QClipKey, QResolvedClip> {
  const out = {} as Record<QClipKey, QResolvedClip>;
  for (const k of Q_CLIP_KEYS) out[k] = resolveClip(clips, k, hasAnimation);
  return out;
}

/** 已降級的動作清單（日誌／驗收用）。 */
export function degradedReasons(resolved: Record<QClipKey, QResolvedClip>): string[] {
  const out: string[] = [];
  for (const k of Q_CLIP_KEYS) if (resolved[k].reason) out.push(resolved[k].reason as string);
  return out;
}
