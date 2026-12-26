// PROG-2-9406／9407：戰場移動手感（揚塵粒子＋腳步聲）。純函式、不依賴引擎，供單元測試。
// 只決定「表現層」該播什麼；誰移動、移幾格由戰場核心規則決定，這裡完全不碰。
import { TerrainType, TroopType } from '../../shared/CommonEnums';
import type { BattleAudioCue } from './BattleAudio';

export interface MoveFootstepSpec {
  /** 音效邏輯鍵（實體 clip 由 BattleAudio 的 BATTLE_AUDIO_CLIP_MAP 決定；之後有專用蹄聲、重甲聲，新增 cue 後只改這張表） */
  cue: BattleAudioCue;
  /** 單拍音量（使用者裁決：整體小聲，上限 0.4） */
  volume: number;
  /** 每次落腳連播幾聲（步兵 1 聲；騎兵蹄聲每次落腳 2 聲）。落腳本身由 walk 步態決定（每 0.4 動畫秒一次），不在這張表 */
  beats: number;
  /** 同一次落腳內聲與聲的間隔（毫秒）；beats=1 時無作用 */
  intervalMs: number;
  /**
   * 音高倍率（1 = 原音；重甲偏低、騎兵偏高，約 ±5～10%）。
   * 目前引擎不支援：AudioSystem.playSfx 底層用 AudioSource.playOneShot(clip, volume)，沒有 pitch／playbackRate；
   * 為避免改動音效管理器公開介面，欄位僅保留給之後，播放流程暫不使用。
   */
  pitch: number;
}

/** 音量上限（供測試與呼叫端夾限） */
export const MOVE_FOOTSTEP_MAX_VOLUME = 0.4;

/**
 * 兵種 → 腳步音效資料表（仿 BATTLE_AUDIO_CLIP_MAP）。
 * 落腳拍點由 walk 步態決定（見 FOOTFALL_INTERVAL_SEC），聲音與揚塵共用同一個拍點（moveBeatFor）；
 * 目前只有一個 footstep clip，用「每拍聲數＋間隔＋音量」區分兵種；以下參數皆為推測，未實機聽過。
 * 水軍借 unit-dodge（對應 wave clip）當划水聲，同樣是推測。
 */
export const MOVE_FOOTSTEP_TABLE: Record<TroopType, MoveFootstepSpec> = {
  [TroopType.Infantry]: { cue: 'unit-move', volume: 0.22, beats: 1, intervalMs: 0, pitch: 1.0 },
  [TroopType.Pikeman]: { cue: 'unit-move', volume: 0.22, beats: 1, intervalMs: 0, pitch: 1.0 },
  // 重甲盾兵：1 拍、音量略大、音高偏低，聽起來較沉
  [TroopType.Shield]: { cue: 'unit-move', volume: 0.3, beats: 1, intervalMs: 0, pitch: 0.92 },
  [TroopType.Archer]: { cue: 'unit-move', volume: 0.16, beats: 1, intervalMs: 0, pitch: 1.05 },
  // 騎兵：每次落腳兩聲蹄聲（前後蹄）、間隔 90 毫秒（小於最短步距 0.25 秒）、音高偏高
  [TroopType.Cavalry]: { cue: 'unit-move', volume: 0.28, beats: 2, intervalMs: 90, pitch: 1.08 },
  [TroopType.Engineer]: { cue: 'unit-move', volume: 0.25, beats: 1, intervalMs: 0, pitch: 0.95 },
  [TroopType.Medic]: { cue: 'unit-move', volume: 0.16, beats: 1, intervalMs: 0, pitch: 1.05 },
  [TroopType.Navy]: { cue: 'unit-dodge', volume: 0.2, beats: 1, intervalMs: 0, pitch: 1.0 },
};

const FALLBACK_FOOTSTEP: MoveFootstepSpec = MOVE_FOOTSTEP_TABLE[TroopType.Infantry];

/** 依兵種取腳步聲設定；未知兵種退回步兵。回傳複本，呼叫端改動不影響表。 */
export function moveFootstepFor(troopType: TroopType | string | null | undefined): MoveFootstepSpec {
  const spec = MOVE_FOOTSTEP_TABLE[troopType as TroopType] ?? FALLBACK_FOOTSTEP;
  return { ...spec };
}

export type MoveDustKind = 'dust' | 'splash' | 'none';

export interface MoveDustSpec {
  kind: MoveDustKind;
  /** 單顆塵粒大小倍率（1 = 中等基準） */
  scale: number;
  /** 帶頭者每次落腳揚起的塵粒數下限（含） */
  particleMin: number;
  /** 帶頭者每次落腳揚起的塵粒數上限（含） */
  particleMax: number;
  /** 塵色兩端（兩端之間隨機取）；不設用預設土黃（PROG-2-11072：騎兵系依虎符模板換塵色）。 */
  colorLight?: { r: number; g: number; b: number };
  colorDark?: { r: number; g: number; b: number };
}

const DUST_NONE: MoveDustSpec = { kind: 'none', scale: 0, particleMin: 0, particleMax: 0 };

/** 各兵種揚塵：基準為「中等」（每次落腳 8～12 顆），騎兵較大較多（12～16 顆）、輕裝較小。 */
const DUST_TABLE: Record<TroopType, MoveDustSpec> = {
  [TroopType.Infantry]: { kind: 'dust', scale: 1.0, particleMin: 8, particleMax: 12 },
  [TroopType.Pikeman]: { kind: 'dust', scale: 1.0, particleMin: 8, particleMax: 12 },
  [TroopType.Shield]: { kind: 'dust', scale: 1.1, particleMin: 9, particleMax: 12 },
  [TroopType.Archer]: { kind: 'dust', scale: 0.85, particleMin: 8, particleMax: 11 },
  [TroopType.Cavalry]: { kind: 'dust', scale: 1.35, particleMin: 12, particleMax: 16 },
  [TroopType.Engineer]: { kind: 'dust', scale: 1.1, particleMin: 8, particleMax: 12 },
  [TroopType.Medic]: { kind: 'dust', scale: 0.85, particleMin: 8, particleMax: 11 },
  // 水軍在水上，不出塵
  [TroopType.Navy]: DUST_NONE,
};

/**
 * 依兵種與腳下地形取揚塵設定。
 * 河流格不出塵（水面無塵；河流漂移另有專屬演出）；沙漠塵粒較大較多（×1.25）、森林較小較少（×0.8，草地壓塵）。
 */
export function moveDustFor(troopType: TroopType | string | null | undefined, terrain?: TerrainType | string | null): MoveDustSpec {
  const base = DUST_TABLE[troopType as TroopType] ?? DUST_TABLE[TroopType.Infantry];
  if (base.kind === 'none' || terrain === TerrainType.River) return { ...DUST_NONE };
  const factor = terrain === TerrainType.Desert ? 1.25 : terrain === TerrainType.Forest ? 0.8 : 1;
  return {
    kind: 'dust',
    scale: base.scale * factor,
    particleMin: Math.max(2, Math.round(base.particleMin * factor)),
    particleMax: Math.max(3, Math.round(base.particleMax * factor)),
  };
}

/** 水淹水花（PROG-2-10100）：被洪流沖走或卡在水流格時，腳點濺起的濁浪；共用揚塵粒子池，只換顏色與飄散。 */
export const FLOOD_SPLASH_SPEC: MoveDustSpec = { kind: 'splash', scale: 1.15, particleMin: 5, particleMax: 8 };
/** 水花顏色（濁黃綠到泛白的浪頭），兩端之間隨機取。 */
export const TROOP_HIT_DUST: MoveDustSpec = { kind: 'dust', scale: 1.3, particleMin: 4, particleMax: 7 };
export const SPLASH_COLOR_MUD = { r: 96, g: 128, b: 166 } as const;
export const SPLASH_COLOR_FOAM = { r: 200, g: 225, b: 255 } as const;
/** 漂流中每隔幾秒濺一次水花。 */
export const FLOOD_SPLASH_INTERVAL_SEC = 0.45;

/** 漂流（被水沖走／卡在水流格）的沉浮幅度（像素）與傾斜（度）、週期（秒）。 */
export const FLOOD_DRIFT_TUNING = { bobPx: 5, tiltDeg: 9, periodSec: 1.1 } as const;

/**
 * 漂流姿態（純函式）：上下沉浮加左右搖晃，兩者相位差 90 度，看起來像失去平衡、在水裡載浮載沉。
 * phase 給小隊隊員錯開（0～1）；clock 為秒。回傳 dy（像素，向上為正）與 angle（度，逆時針為正）。
 */
export function floodDriftSample(clock: number, phase = 0): { dy: number; angle: number } {
  if (!Number.isFinite(clock) || clock < 0) return { dy: 0, angle: 0 };
  const w = (clock / FLOOD_DRIFT_TUNING.periodSec + phase) * Math.PI * 2;
  return { dy: FLOOD_DRIFT_TUNING.bobPx * Math.sin(w), angle: FLOOD_DRIFT_TUNING.tiltDeg * Math.sin(w + Math.PI / 2) };
}

/** 走路一步（落腳到下一次落腳）的動畫秒數：walk 一個週期 0.8 秒、左右腳各一步，落腳在 0.4 與 0.8 秒。 */
export const FOOTFALL_INTERVAL_SEC = 0.4;

/**
 * 走路手感可調參數（PROG-2-9407，總PM 11/18 定案）。
 * - maxAnimationSpeed：步態倍率上限 2.2（2.5 腿會抖得像快轉）。
 * - bobPx：整隊依落腳上下起伏的幅度（畫面像素；12/07 實跑逐格看 3.5 幾乎只剩滑行，改 6），落腳瞬間最低、兩步之間最高。
 * 根本解是素材：小兵 walk 與 dash_in 關鍵影格相同、步幅太小，位移比步伐快；換成真正的 walk clip 後可調回。
 */
export const MOVE_GAIT_TUNING = { maxAnimationSpeed: 2.2, bobPx: 6 } as const;

/** 窄螢幕（手機）起伏放大規則；數值在 data/battle-juice.json 的 walkBob。 */
export interface WalkBobSpec { narrowMaxFrameWidthPx: number; narrowScale: number }

/** 依實際畫面寬決定起伏幅度：手機整體縮小後 6px 只剩約 2px，窄螢幕放大到實顯約 3px。bobPx=0（騎兵）維持 0。 */
export function walkBobPxFor(bobPx: number | undefined, frameWidthPx: number, spec: WalkBobSpec): number {
  const base = bobPx ?? MOVE_GAIT_TUNING.bobPx;
  return frameWidthPx > 0 && frameWidthPx <= spec.narrowMaxFrameWidthPx ? base * spec.narrowScale : base;
}

/** 依步態時鐘算上下起伏位移：落腳時 0，兩次落腳中間到頂 bobPx。offset 給小隊隊員錯開相位。 */
export function stepBobOffset(clock: number, offset = 0, bobPx: number = MOVE_GAIT_TUNING.bobPx, interval = FOOTFALL_INTERVAL_SEC): number {
  if (!Number.isFinite(clock) || clock < 0 || !(interval > 0) || bobPx === 0) return 0;
  const t = (clock + offset) % interval;
  return bobPx * Math.sin(Math.PI * (t / interval));
}
/** 停步後起伏平滑收回的時長（秒）；減少動態時呼叫端把經過時間設為 Infinity，即瞬間歸零（舊行為）。 */
export const BOB_SETTLE_SEC = 0.18;
/** 停步起伏收尾係數：剛停為 1，依餘弦緩和降到 0（起點與終點速度皆為 0），過 durSec 後恆為 0。 */
export function bobSettleFactor(elapsedSec: number, durSec: number = BOB_SETTLE_SEC): number {
  if (!(durSec > 0) || !Number.isFinite(durSec) || !(elapsedSec >= 0) || elapsedSec >= durSec) return 0;
  return 0.5 * (1 + Math.cos(Math.PI * (elapsedSec / durSec)));
}
/** 小隊隊員每次落腳的塵粒數是帶頭者的這個比例（至少 2 顆）：三人同時揚塵量太大，也吃粒子池。 */
export const SQUAD_MEMBER_DUST_RATIO = 0.5;

/** 桌機（與非手機）揚塵粒子池上限：實機三隊同走時 120 顆會滿（11/19 量到 116），放寬到 160。 */
export const MOVE_DUST_POOL_MAX_DESKTOP = 160;

/** 揚塵調校：粒子池上限與每步粒子數倍率。 */
export interface MoveDustTuning {
  poolMax: number;
  /** 每步粒子數倍率（1 = 不減） */
  countScale: number;
}

/** 手機（窄螢幕／低階）預設值；資料檔 data/move-dust-vfx.json 的 lowEnd 可覆寫，壞值退回這裡。 */
export const MOVE_DUST_LOWEND_DEFAULT: MoveDustTuning = { poolMax: 64, countScale: 0.6 };

/**
 * 依平台取揚塵調校（純函式）。桌機一律回程式預設（池 160、倍率 1），資料檔不影響桌機。
 * 手機：poolMax 夾在 [8, 160] 的整數，countScale 夾在 (0, 1]；壞值（非有限數）退回預設。
 */
export function resolveMoveDustTuning(lowEndRaw: Partial<MoveDustTuning> | null | undefined, lowEnd: boolean): MoveDustTuning {
  if (!lowEnd) return { poolMax: MOVE_DUST_POOL_MAX_DESKTOP, countScale: 1 };
  const d = MOVE_DUST_LOWEND_DEFAULT;
  const pool = typeof lowEndRaw?.poolMax === 'number' && Number.isFinite(lowEndRaw.poolMax) ? lowEndRaw.poolMax : d.poolMax;
  const scale = typeof lowEndRaw?.countScale === 'number' && Number.isFinite(lowEndRaw.countScale) && lowEndRaw.countScale > 0 ? lowEndRaw.countScale : d.countScale;
  return {
    poolMax: Math.min(MOVE_DUST_POOL_MAX_DESKTOP, Math.max(8, Math.round(pool))),
    countScale: Math.min(1, scale),
  };
}

/** 套用每步粒子數倍率：base 為 0（無揚塵）時回 0；否則至少 1 顆。 */
export function scaleDustCount(base: number, countScale: number): number {
  if (base <= 0) return 0;
  return Math.max(1, Math.round(base * countScale));
}

/**
 * 這一幀跨過幾次落腳（純函式）。
 * @param prevClock 上一幀的步態時鐘（動畫秒，隨 animationSpeed 前進；從 move 動作開始歸零）
 * @param animationSpeed 這一幀的動畫倍率
 * @param dt 這一幀的真實秒數
 * @param offset 這位隊員的相位偏移（動畫秒）；帶頭者為 0，隊員 = 相位 × walk 週期，才會和骨架錯開的腳步對得上
 * @param interval 兩次落腳間隔（動畫秒）；預設小兵 walk 一步，騎兵 trot 由兵種設定傳入（PROG-2-9408）
 */
export function dustBeatsFor(prevClock: number, animationSpeed: number, dt: number, offset = 0, interval = FOOTFALL_INTERVAL_SEC): number {
  if (!(animationSpeed > 0) || !(dt > 0) || !(prevClock >= 0) || !(interval > 0)) return 0;
  const next = prevClock + animationSpeed * dt;
  return Math.floor((next + offset) / interval) - Math.floor((prevClock + offset) / interval);
}

/** 帶頭者這次落腳要揚幾顆；隊員（isLeader=false）取比例並至少 2 顆。rand 為 [0,1) 亂數，由呼叫端注入以利測試。 */
export function dustCountFor(spec: MoveDustSpec, isLeader: boolean, rand: () => number = Math.random): number { // determinism-allow: 表現層（音效／粒子），不影響戰鬥狀態
  if (spec.kind === 'none' || spec.particleMax <= 0) return 0;
  const count = spec.particleMin + Math.floor(rand() * (spec.particleMax - spec.particleMin + 1));
  return isLeader ? count : Math.max(2, Math.round(count * SQUAD_MEMBER_DUST_RATIO));
}

/** 塵粒顏色範圍（土黃）：兩端之間隨機取。 */
export const DUST_COLOR_LIGHT = { r: 196, g: 164, b: 106 } as const;
export const DUST_COLOR_DARK = { r: 170, g: 140, b: 90 } as const;
/** 塵粒起始不透明度（0～1），之後線性淡到 0。 */
export const DUST_START_ALPHA = 1.0;

/**
 * 塵粒參數範圍（畫面像素／秒）。11/25 實跑發現舊值（粒徑 16～24、放大 1.8～2.5 倍）柔邊圓點互相疊成一整塊平的沙色團，
 * 改成較小的顆粒、較少放大、較高的上揚與較寬的散布，讓一顆顆塵粒分得開；疊層根節點縮放約 0.6，螢幕像素約為此值 ×0.6。
 * 11/25 第三輪：放大後仍成一片糊團，改走「小而銳、多顆、散得開」：粒徑縮回 12～18 且邊緣銳利（貼圖只留細軟邊）、幾乎不放大、數量加倍、散布與上揚拉寬、壽命縮短，粒子間留得出空隙。
 * 11/25 第二輪（已被第三輪取代）：正常縮放仍看不見，粒徑與不透明度各放大約 1.3～1.4 倍（粒徑 16～24（再加大一次，實跑正常縮放只見淡淡小塊）、起始不透明度 1.0、壽命拉長），散布同步加寬維持離散。
 */
export const DUST_PARTICLE_RANGES = {
  startSize: [12, 18],
  endScale: [1.0, 1.2],
  rise: [30, 70],
  drift: [40, 110],
  jitterX: 58,
  jitterY: 14,
  lifeSec: [0.5, 0.8],
} as const;

export interface DustParticleParams {
  /** 起始粒徑（畫面像素，6～10 × 塵粒大小倍率） */
  startSize: number;
  /** 結束時放大倍率（1.8～2.5） */
  endScale: number;
  /** 往上飄的距離（像素，15～30） */
  rise: number;
  /** 往身後散開的距離（像素，正值 = 朝行進方向的反側；10～28） */
  drift: number;
  /** 起點水平／垂直抖動（像素），避免每顆都從同一點出發 */
  jitterX: number;
  jitterY: number;
  /** 壽命（秒，0.5～0.8） */
  lifeSec: number;
  color: { r: number; g: number; b: number };
}

/** 擲一顆塵粒的參數（純函式；rand 注入）。 */
export function rollDustParticle(spec: MoveDustSpec, rand: () => number = Math.random): DustParticleParams { // determinism-allow: 表現層（音效／粒子），不影響戰鬥狀態
  const between = (lo: number, hi: number): number => lo + (hi - lo) * rand();
  const t = rand();
  const lerp = (a: number, b: number): number => Math.round(a + (b - a) * t);
  if (spec.kind === 'splash') {
    // 水花（PROG-2-10100）：飄得高、散得開、壽命短，顏色偏濁水；不吃塵粒的調校範圍
    return {
      startSize: between(14, 22) * spec.scale, endScale: between(1.4, 2.0), rise: between(35, 60), drift: between(-25, 25),
      jitterX: between(-16, 16), jitterY: between(-4, 4), lifeSec: between(0.45, 0.7),
      color: { r: lerp(SPLASH_COLOR_MUD.r, SPLASH_COLOR_FOAM.r), g: lerp(SPLASH_COLOR_MUD.g, SPLASH_COLOR_FOAM.g), b: lerp(SPLASH_COLOR_MUD.b, SPLASH_COLOR_FOAM.b) },
    };
  }
  const r = DUST_PARTICLE_RANGES;
  return {
    startSize: between(r.startSize[0], r.startSize[1]) * spec.scale,
    endScale: between(r.endScale[0], r.endScale[1]),
    rise: between(r.rise[0], r.rise[1]),
    drift: between(r.drift[0], r.drift[1]),
    jitterX: between(-r.jitterX, r.jitterX),
    jitterY: between(-r.jitterY, r.jitterY),
    lifeSec: between(r.lifeSec[0], r.lifeSec[1]),
    color: ((hi, lo) => ({ r: lerp(hi.r, lo.r), g: lerp(hi.g, lo.g), b: lerp(hi.b, lo.b) }))(spec.colorLight ?? DUST_COLOR_LIGHT, spec.colorDark ?? DUST_COLOR_DARK),
  };
}

/** 一次落腳的完整拍點：聲音與揚塵共用，呼叫端每逢落腳取一次、兩邊一起發，不各排各的。 */
export interface MoveBeat {
  footstep: MoveFootstepSpec;
  dust: MoveDustSpec;
}

/** 依兵種與腳下地形取一次落腳要出的聲與塵（聲音不受地形影響，只有塵受影響）。 */
export function moveBeatFor(troopType: TroopType | string | null | undefined, terrain?: TerrainType | string | null): MoveBeat {
  return { footstep: moveFootstepFor(troopType), dust: moveDustFor(troopType, terrain) };
}

/** 腳步聲節流狀態：記錄目前視窗起點與已放行次數。 */
export interface MoveSfxThrottleState {
  windowStartMs: number;
  count: number;
}

/** 節流視窗長度（毫秒）與視窗內最多放行次數：多單位同時移動時避免音量疊爆。 */
export const MOVE_SFX_THROTTLE_WINDOW_MS = 120;
export const MOVE_SFX_THROTTLE_MAX_PER_WINDOW = 3;

export function createMoveSfxThrottleState(): MoveSfxThrottleState {
  return { windowStartMs: Number.NEGATIVE_INFINITY, count: 0 };
}

/**
 * 判斷此刻這一拍能不能播；能播就同時登記一次。超過上限的拍直接合併（丟棄）。
 * 時間戳由呼叫端傳入，方便測試。
 */
export function tryAcquireMoveSfx(
  state: MoveSfxThrottleState,
  nowMs: number,
  windowMs: number = MOVE_SFX_THROTTLE_WINDOW_MS,
  maxPerWindow: number = MOVE_SFX_THROTTLE_MAX_PER_WINDOW,
): boolean {
  if (nowMs - state.windowStartMs >= windowMs) {
    state.windowStartMs = nowMs;
    state.count = 0;
  }
  if (state.count >= maxPerWindow) return false;
  state.count += 1;
  return true;
}
