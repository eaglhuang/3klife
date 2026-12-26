// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；PROG-2-10239 戰場打擊感（命中頓格、鏡頭震動、跳字彈出）；PROG-2-10243 第二批（閃白、擊退、三段緩動、衝擊環、刀光殘影、輝光）
/**
 * BattleJuice — 戰場打擊感參數與純計算（不依賴 cc 引擎，可直接單元測試）。
 *
 * 全部只是「表現層」：頓格只停骨架動畫、鏡頭震動只動攝影機節點、跳字只改縮放，
 * 不碰戰鬥結算、回合邏輯與格子位置資料。
 * 每一項都有 enabled 開關；關閉時回傳與舊版完全相同的數值（見 LEGACY_*），行為不變。
 * 參數在 data/battle-juice.json，讀不到或欄位錯誤時用預設值。
 * 受擊閃白的基本曲線仍在 data/battle-hit-feedback.json（PROG-2-9483）；第二批這裡只放「依命中種類覆寫」的閃白曲線。
 */

/** 命中種類：normal 普通、heavy 重擊（扣血占比大）、crit 暴擊、ultimate 奧義、guard 被護盾擋下（PROG-2-10317）。 */
export type HitKind = 'normal' | 'heavy' | 'crit' | 'ultimate' | 'guard';
export type ShakeTierName = 'light' | 'medium' | 'heavy';
export type HitStopScope = 'pair' | 'all';

export interface ShakeTier {
  /** 振幅（世界單位；一格約 1.0）。 */
  strength: number;
  /** 總秒數。 */
  durationSec: number;
  /** 震動頻率（Hz）。 */
  frequencyHz: number;
}

export type Rgb = [number, number, number];
export type EaseName = 'linear' | 'quadIn' | 'quadOut' | 'quadInOut' | 'sineIn' | 'sineOut' | 'sineInOut' | 'cubicIn' | 'cubicOut' | 'cubicInOut' | 'backOut';
/** peak：白色強度上限（0～1，預設 1 = 全白）；總 PM 12/15 指定命中 70%、爆擊 100%。 */
export interface FlashCurveSpec { holdFrames: number; fadeSec: number; fadePower: number; peak?: number; /** 受擊放大回彈峰值倍率（1＝不放大） */ punchScale?: number; /** 放大回彈總秒數 */ punchSec?: number }
/** 衝擊環／輝光共用的一組外觀參數。 */
export interface FxSpec { radiusPx: number; sec: number; widthPx: number; color: Rgb; alpha: number }
/** 飛濺火花一組參數：count 顆、初速 speedPx、重力 gravityPx（畫面像素／秒²，往下）、存活 sec、長寬。 */
export interface SparkSpec { count: number; speedPx: number; gravityPx: number; sec: number; lenPx: number; widthPx: number; alpha: number }
/** 放招三種演出類型：單體（聚焦一點）、範圍（外擴大環）、輔助（柔和上升）。 */
export type CastProfile = 'single' | 'area' | 'support';
/** 一種放招類型的蓄力收束＋放招爆發＋反應參數（PROG-2-10317）。 */
export interface CastProfileSpec {
  /** 蓄力光環起始半徑／線寬／顏色／透明度／匯聚光點數（蓄力期間由大收束到施放者身上）。 */
  gatherRadiusPx: number; gatherWidthPx: number; gatherColor: Rgb; gatherAlpha: number; motes: number;
  /** 放招瞬間閃白（星芒）半徑／秒數／顏色。 */
  flashRadiusPx: number; flashSec: number; flashColor: Rgb;
  /** 放招衝擊環半徑／秒數／線寬。 */
  ringRadiusPx: number; ringSec: number; ringWidthPx: number;
  /** 朝前光束長度（單體用，0=無）與放射芒數（範圍用，0=無）。 */
  streakLenPx: number; rays: number;
  /** 放招瞬間鏡頭震動等級（null=不震）。 */
  shake: ShakeTierName | null;
  /** 施放者與受影響單位的頓格秒數（0=不頓）。 */
  casterHitStopSec: number; targetHitStopSec: number;
  /** 受影響單位在放招瞬間的反應：閃白、抖動像素、後推像素（0=無）。 */
  targetFlash: boolean; targetShakePx: number; targetPushPx: number;
}
/** 奧義額外演出：暗幕、衝擊波、速度線、命中大字（疊在放招類型之上）。 */
export interface UltCastSpec {
  dim: { alpha: number; inSec: number; holdSec: number; outSec: number; color: Rgb };
  shockwave: { radiusPx: number; sec: number; widthPx: number; color: Rgb; alpha: number; count: number; staggerSec: number };
  speedLines: { count: number; innerPx: number; lenPx: number; widthPx: number; sec: number; color: Rgb; alpha: number };
  slam: { fontPx: number; startScale: number; popSec: number; holdSec: number; fadeSec: number; color: Rgb; offsetYPx: number };
  shake: ShakeTierName | null;
}
/** 火花朝向：aim 讓火花往「被打飛的方向」噴成扇形（coneDeg 半角、liftDeg 整體上抬），streakLenPx 是沿打擊方向的一道收尖亮線。 */
export interface SparkAim { enabled: boolean; coneDeg: number; liftDeg: number; streakLenPx: number; streakSec: number; streakHold: number }
/** 死亡碎光：倒地後先停 holdSec 再淡出 fadeSec，同時一團碎光往上飄散。 */
export interface DeathShardSpec { count: number; riseSpeedPx: number; spreadPx: number; sec: number; sizePx: number; alpha: number }
export interface DeathFxConfig { enabled: boolean; maxActive: number; holdSec: number; fadeSec: number; color: Rgb; troop: DeathShardSpec; general: DeathShardSpec }
export interface AttackEase {
  windUpSec: number; strikeSec: number; holdSec: number; recoverSec: number;
  /** 預備往後拉的像素（攻擊方的反方向）。 */
  windUpPx: number;
  /** 出手往前衝的像素。 */
  forwardPx: number;
  windUpEase: EaseName; strikeEase: EaseName; recoverEase: EaseName;
}

/** 奧義 cut-in 結束後的「出手頓幀」（PROG-2-11xxx）：頓幀秒數夾在 min～max 之間，震動用 cameraShake 的 tier，閃白是全場白色淡出。 */
export interface UltReleaseSpec { hitStopSec: number; minHitStopSec: number; maxHitStopSec: number; shake: ShakeTierName | null; flashSec: number; flashAlpha: number }

/** 兵種受擊手感（1227-b）的一項；shield 看受擊方，其餘看出手方 */
export interface TroopHitSpec {
  knockbackMul: number;
  /** 一般攻擊也要震的等級；null 沿用原本（不另外震） */
  shake: ShakeTierName | null;
  hitStopSec: number;
  extra: 'none' | 'dust' | 'rocks' | 'coldSparks' | 'sparksOnly';
}
export type TroopHitKey = 'shield' | 'cavalry' | 'archer' | 'infantry' | 'pikeman' | 'engineer';
export interface TroopHitConfig {
  enabled: boolean;
  /** 兵種倍率與爆擊／重擊相乘後的上限 */
  maxKnockbackMul: number;
  /** 多格同時命中，這段時間內畫面只震一次 */
  shakeMinGapSec: number;
  coldColor: Rgb;
  table: Record<TroopHitKey, TroopHitSpec>;
}

export interface BattleJuiceConfig {
  troop: TroopHitConfig;
  /** 走路起伏的窄螢幕放大（PROG-2-11073） */
  walkBob: { narrowMaxFrameWidthPx: number; narrowScale: number };
  hitStop: {
    enabled: boolean;
    normalSec: number;
    critSec: number;
    ultimateSec: number;
    /** 重擊、擋下的頓格秒數（PROG-2-10317）。 */
    heavySec: number;
    guardSec: number;
    /** 單次頓格上限，避免設定檔寫錯讓畫面卡死。 */
    maxSec: number;
    /** pair：只停攻守雙方；all：整個戰場骨架動畫（受 minGapSec 限流）。 */
    scope: HitStopScope;
    /** scope=all 時，兩次全場頓格之間的最短間隔（秒），避免亂戰時一直卡。 */
    minGapSec: number;
    /** 奧義發動後，這段時間內的命中都算奧義命中（秒）。 */
    ultimateWindowSec: number;
  };
  cameraShake: {
    enabled: boolean;
    /** 衰減次方：1 線性、2 前段強後段快速收斂。 */
    decayPower: number;
    tiers: Record<ShakeTierName, ShakeTier>;
    /** 命中種類對應的震動等級；null 表示不震。 */
    heavy: ShakeTierName | null;
    crit: ShakeTierName | null;
    ultimate: ShakeTierName | null;
  };
  /** 依命中種類覆寫閃白曲線（全白停幾格、退色秒數與次方）；關閉時沿用 battle-hit-feedback.json 的單一曲線。 */
  flash: { enabled: boolean; normal: FlashCurveSpec; crit: FlashCurveSpec; ultimate: FlashCurveSpec; heavy: FlashCurveSpec; guard: FlashCurveSpec };
  knockback: { enabled: boolean; ratioMul: number; critMul: number; ultimateMul: number; heavyMul: number; guardMul: number };
  /** 緩動：攻擊三段（預備後拉→出手前衝→收招回位）與移動起步。 */
  ease: { enabled: boolean; attack: AttackEase; move: { startEase: EaseName; continueEase: EaseName } };
  /** 命中衝擊環（擴散圓環，加色混合）。 */
  impactRing: { enabled: boolean; maxActive: number; normal: FxSpec; crit: FxSpec; ultimate: FxSpec; heavy: FxSpec; guard: FxSpec };
  /** 命中輝光（一團加色光暈，比衝擊環更短更亮）。 */
  glow: { enabled: boolean; maxActive: number; normal: FxSpec; crit: FxSpec; ultimate: FxSpec; heavy: FxSpec; guard: FxSpec };
  /** 命中爆點三層之一：飛濺火花／碎屑（帶重力下落）；與 impactRing（外圈）、glow（中心白熱）合成完整爆點。 */
  sparks: { enabled: boolean; maxActive: number; normal: SparkSpec; crit: SparkSpec; ultimate: SparkSpec; heavy: SparkSpec; guard: SparkSpec; aim: SparkAim; unitWidthPx: number; diameterUnitMul: number };
  /** 死亡：碎光＋倒地淡出（PROG-2-10317）。 */
  deathFx: DeathFxConfig;
  /** 爆點色階：暖白→橙→暗紅，隨存活時間漸變（衝擊環與火花共用）。 */
  burstPalette: { white: Rgb; orange: Rgb; red: Rgb };
  /** 刀光拖尾：近戰攻擊時畫一道漸隱的弧形劍光（尾端淡、頭端亮）。 */
  bladeTrail: { enabled: boolean; maxActive: number; sec: number; arcRadiusPx: number; sweepDeg: number; widthPx: number; yOffsetPx: number; color: Rgb; alpha: number };
  /**
   * 放招節奏（PROG-2-10317）：蓄力光環收束 → 放招瞬間閃白＋衝擊環＋頓格＋鏡頭震＋受影響單位反應 → （奧義）暗幕／衝擊波／速度線／大字。
   * 三種 profile 各自外觀；maxActive 限制同時播放的蓄力／爆發特效數（共用 BattleJuiceFx 的槽位，不新增節點）。
   */
  cast: { enabled: boolean; maxActive: number; maxReactCells: number; gatherLightSec: number; profiles: Record<CastProfile, CastProfileSpec>; ult: UltCastSpec; ultRelease: UltReleaseSpec };
  /** 殘影：攻擊衝刺時留在身後的速度殘影（漸隱的色塊，不複製骨架）。 */
  afterimage: { enabled: boolean; maxActive: number; count: number; sec: number; spacingPx: number; widthPx: number; heightPx: number; yOffsetPx: number; color: Rgb; alpha: number };
  floatPop: {
    enabled: boolean;
    /** 一般傷害字彈出峰值倍率（乘在樣式表的 peakScale 上）。 */
    normalPeakMul: number;
    heavyPeakMul: number;
    critPeakMul: number;
    /** 彈出秒數倍率（<1 更快）。 */
    popInMul: number;
    /** 跳字位置偏移（畫面像素，x 往右、y 往上）：偏被擊單位頭頂右上，不蓋身體；爆擊／重擊用 crit 組。 */
    normalOffsetXPx: number;
    normalOffsetYPx: number;
    critOffsetXPx: number;
    critOffsetYPx: number;
    /** 暴擊字出現時的歪斜角度（度，隨機左右，回正時帶回彈）（PROG-2-10317）；0 為不歪。 */
    critTiltDeg: number;
    /** 同類跳字超過上限時，被擠掉的最舊字改用這個秒數快速淡出（PROG-2-10363）；0 為舊版直接消失。 */
    evictFadeSec: number;
    /** 同一錨點（單位）同時存活的字數上限（PROG-2-10643）；超過時最舊字快速淡出、新字沿用其格子。夾在 1～5（與錯開格數相同）。 */
    anchorSlotCap: number;
    /** 錨點超額時最舊字的快速淡出秒數（PROG-2-10643）；0 為直接回收。 */
    anchorEvictFadeSec: number;
    /** 範圍招同幀多字的跨單位錯開（PROG-2-10588）：新字與畫面上仍在的字重疊時，往下／左右挪開。false 為舊版不挪。 */
    spreadEnabled: boolean;
    /** 每一步往下挪的像素；左右挪動用 spreadStepXPx。 */
    spreadStepYPx: number;
    spreadStepXPx: number;
    /** 最多試幾步；全都擠不開就取重疊最少的那格。 */
    spreadMaxTries: number;
    /** 兩字之間至少留的空隙（像素）。 */
    spreadMarginPx: number;
  };
}

/** 舊版固定值（開關關閉時使用；與 BATTLE_VISUAL_TIMING 同值）。 */
export const LEGACY_HIT_STOP_SEC = 0.06;
export const LEGACY_SHAKE: ShakeTier = { strength: 0.05, durationSec: 0.12, frequencyHz: 16 };

export const DEFAULT_BATTLE_JUICE: BattleJuiceConfig = {
  hitStop: { enabled: true, normalSec: 0.05, critSec: 0.08, ultimateSec: 0.12, heavySec: 0.065, guardSec: 0.035, maxSec: 0.2, scope: 'pair', minGapSec: 0.35, ultimateWindowSec: 4 },
  cameraShake: {
    enabled: true,
    decayPower: 2,
    tiers: {
      light: { strength: 0.035, durationSec: 0.12, frequencyHz: 22 },
      medium: { strength: 0.07, durationSec: 0.18, frequencyHz: 20 },
      heavy: { strength: 0.12, durationSec: 0.28, frequencyHz: 17 },
    },
    heavy: 'light',
    crit: 'medium',
    ultimate: 'heavy',
  },
  flash: {
    enabled: true,
    normal: { holdFrames: 0, fadeSec: 0.06, fadePower: 2, peak: 0.7, punchScale: 1, punchSec: 0.12 },
    crit: { holdFrames: 0, fadeSec: 0.1, fadePower: 2, peak: 1, punchScale: 1.15, punchSec: 0.12 },
    ultimate: { holdFrames: 4, fadeSec: 0.12, fadePower: 1.5, peak: 1, punchScale: 1, punchSec: 0.12 },
    heavy: { holdFrames: 3, fadeSec: 0.07, fadePower: 2, peak: 1, punchScale: 1, punchSec: 0.12 },
    guard: { holdFrames: 1, fadeSec: 0.04, fadePower: 2, peak: 1, punchScale: 1, punchSec: 0.12 },
  },
  knockback: { enabled: true, ratioMul: 1, critMul: 1.4, ultimateMul: 2, heavyMul: 1.2, guardMul: 0.3 },
  ease: {
    enabled: true,
    attack: { windUpSec: 0.06, strikeSec: 0.07, holdSec: 0.04, recoverSec: 0.16, windUpPx: 5, forwardPx: 11, windUpEase: 'sineOut', strikeEase: 'cubicIn', recoverEase: 'backOut' },
    move: { startEase: 'sineInOut', continueEase: 'linear' },
  },
  impactRing: {
    enabled: true, maxActive: 8,
    normal: { radiusPx: 44, sec: 0.22, widthPx: 4, color: [255, 238, 200], alpha: 0.8 },
    crit: { radiusPx: 72, sec: 0.3, widthPx: 6, color: [255, 210, 90], alpha: 0.95 },
    ultimate: { radiusPx: 108, sec: 0.4, widthPx: 8, color: [255, 150, 70], alpha: 1 },
    heavy: { radiusPx: 56, sec: 0.26, widthPx: 5, color: [255, 220, 150], alpha: 0.9 },
    guard: { radiusPx: 30, sec: 0.16, widthPx: 3, color: [190, 220, 255], alpha: 0.85 },
  },
  glow: {
    enabled: true, maxActive: 8,
    normal: { radiusPx: 15, sec: 0.09, widthPx: 0, color: [255, 250, 235], alpha: 0.9 },
    crit: { radiusPx: 21, sec: 0.14, widthPx: 0, color: [255, 250, 230], alpha: 1 },
    ultimate: { radiusPx: 30, sec: 0.18, widthPx: 0, color: [255, 245, 220], alpha: 1 },
    heavy: { radiusPx: 18, sec: 0.11, widthPx: 0, color: [255, 250, 232], alpha: 1 },
    guard: { radiusPx: 11, sec: 0.07, widthPx: 0, color: [215, 235, 255], alpha: 0.9 },
  },
  sparks: {
    enabled: true, maxActive: 6,
    normal: { count: 7, speedPx: 150, gravityPx: 420, sec: 0.2, lenPx: 18, widthPx: 2.6, alpha: 0.95 },
    crit: { count: 8, speedPx: 200, gravityPx: 460, sec: 0.2, lenPx: 22, widthPx: 3, alpha: 1 },
    ultimate: { count: 10, speedPx: 260, gravityPx: 480, sec: 0.35, lenPx: 24, widthPx: 4.4, alpha: 1 },
    heavy: { count: 8, speedPx: 180, gravityPx: 440, sec: 0.2, lenPx: 20, widthPx: 2.8, alpha: 1 },
    guard: { count: 7, speedPx: 210, gravityPx: 260, sec: 0.2, lenPx: 12, widthPx: 2.2, alpha: 0.95 },
    aim: { enabled: true, coneDeg: 62, liftDeg: 18, streakLenPx: 60, streakSec: 0.24, streakHold: 0.4 },
    unitWidthPx: 90, diameterUnitMul: 0.6,
  },
  troop: {
    enabled: true, maxKnockbackMul: 2.2, shakeMinGapSec: 0.2, coldColor: [190, 220, 255],
    table: {
      shield: { knockbackMul: 0.2, shake: null, hitStopSec: 0.035, extra: 'coldSparks' },
      cavalry: { knockbackMul: 1.8, shake: 'medium', hitStopSec: 0.065, extra: 'dust' },
      archer: { knockbackMul: 0.5, shake: null, hitStopSec: 0.04, extra: 'sparksOnly' },
      infantry: { knockbackMul: 1, shake: null, hitStopSec: 0.05, extra: 'none' },
      pikeman: { knockbackMul: 1.2, shake: null, hitStopSec: 0.05, extra: 'none' },
      engineer: { knockbackMul: 0.6, shake: 'medium', hitStopSec: 0.065, extra: 'rocks' },
    },
  },
  deathFx: {
    enabled: true, maxActive: 6, holdSec: 0.9, fadeSec: 0.55, color: [255, 236, 190],
    troop: { count: 7, riseSpeedPx: 70, spreadPx: 26, sec: 0.7, sizePx: 5, alpha: 0.9 },
    general: { count: 14, riseSpeedPx: 96, spreadPx: 44, sec: 0.95, sizePx: 7, alpha: 1 },
  },
  burstPalette: { white: [255, 244, 220], orange: [255, 150, 50], red: [150, 36, 20] },
  cast: {
    enabled: true, maxActive: 6, maxReactCells: 6, gatherLightSec: 0.15,
    profiles: {
      single: {
        gatherRadiusPx: 64, gatherWidthPx: 3, gatherColor: [255, 226, 150], gatherAlpha: 0.9, motes: 8,
        flashRadiusPx: 30, flashSec: 0.14, flashColor: [255, 250, 235], ringRadiusPx: 72, ringSec: 0.5, ringWidthPx: 5,
        streakLenPx: 170, rays: 4, shake: 'light', casterHitStopSec: 0.06, targetHitStopSec: 0.05,
        targetFlash: true, targetShakePx: 5, targetPushPx: 4,
      },
      area: {
        gatherRadiusPx: 100, gatherWidthPx: 4, gatherColor: [255, 150, 80], gatherAlpha: 0.9, motes: 12,
        flashRadiusPx: 40, flashSec: 0.18, flashColor: [255, 240, 215], ringRadiusPx: 200, ringSec: 0.65, ringWidthPx: 8,
        streakLenPx: 0, rays: 12, shake: 'medium', casterHitStopSec: 0.08, targetHitStopSec: 0.06,
        targetFlash: true, targetShakePx: 6, targetPushPx: 6,
      },
      support: {
        gatherRadiusPx: 70, gatherWidthPx: 3, gatherColor: [150, 255, 190], gatherAlpha: 0.85, motes: 10,
        flashRadiusPx: 26, flashSec: 0.22, flashColor: [225, 255, 235], ringRadiusPx: 96, ringSec: 0.5, ringWidthPx: 4,
        streakLenPx: 0, rays: 0, shake: null, casterHitStopSec: 0, targetHitStopSec: 0,
        targetFlash: false, targetShakePx: 0, targetPushPx: 0,
      },
    },
    ult: {
      dim: { alpha: 0.42, inSec: 0.08, holdSec: 0.35, outSec: 0.4, color: [4, 4, 16] },
      shockwave: { radiusPx: 380, sec: 0.6, widthPx: 12, color: [255, 190, 110], alpha: 1, count: 2, staggerSec: 0.12 },
      speedLines: { count: 18, innerPx: 70, lenPx: 260, widthPx: 3.5, sec: 0.5, color: [255, 240, 210], alpha: 0.85 },
      slam: { fontPx: 110, startScale: 2.6, popSec: 0.14, holdSec: 0.45, fadeSec: 0.25, color: [255, 226, 140], offsetYPx: -40 },
      shake: 'heavy',
    },
    ultRelease: { hitStopSec: 0.1, minHitStopSec: 0.08, maxHitStopSec: 0.12, shake: 'light', flashSec: 0.08, flashAlpha: 0.5 },
  },
  walkBob: { narrowMaxFrameWidthPx: 900, narrowScale: 1.45 },
  bladeTrail: { enabled: false, maxActive: 4, sec: 0.18, arcRadiusPx: 40, sweepDeg: 120, widthPx: 8, yOffsetPx: 26, color: [255, 255, 255], alpha: 0.75 },
  afterimage: { enabled: true, maxActive: 4, count: 3, sec: 0.22, spacingPx: 14, widthPx: 16, heightPx: 40, yOffsetPx: 24, color: [190, 225, 255], alpha: 0.32 },
  floatPop: { enabled: true, normalPeakMul: 0.85, heavyPeakMul: 0.7, critPeakMul: 0.65, popInMul: 0.55, normalOffsetXPx: 22, normalOffsetYPx: 30, critOffsetXPx: 44, critOffsetYPx: 46, critTiltDeg: 9, evictFadeSec: 0.16, anchorSlotCap: 5, anchorEvictFadeSec: 0.1, spreadEnabled: false, spreadStepYPx: 34, spreadStepXPx: 34, spreadMaxTries: 4, spreadMarginPx: 4 },
};

let activeJuice: BattleJuiceConfig = DEFAULT_BATTLE_JUICE;
export function getBattleJuice(): BattleJuiceConfig { return activeJuice; }
export function setBattleJuice(cfg: BattleJuiceConfig): void { activeJuice = cfg; }

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, min: number, max: number, fb: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fb);
const bool = (v: unknown, fb: boolean): boolean => (typeof v === 'boolean' ? v : fb);
const TIER_NAMES: ReadonlyArray<string> = ['light', 'medium', 'heavy'];
const tierRef = (v: unknown, fb: ShakeTierName | null): ShakeTierName | null => {
  if (v === null) return null;
  return typeof v === 'string' && TIER_NAMES.includes(v) ? (v as ShakeTierName) : fb;
};

const EASE_NAMES: ReadonlyArray<string> = ['linear', 'quadIn', 'quadOut', 'quadInOut', 'sineIn', 'sineOut', 'sineInOut', 'cubicIn', 'cubicOut', 'cubicInOut', 'backOut'];
const easeRef = (v: unknown, fb: EaseName): EaseName => (typeof v === 'string' && EASE_NAMES.includes(v) ? (v as EaseName) : fb);
const rgb = (v: unknown, fb: Rgb): Rgb => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(c => typeof c === 'number' && Number.isFinite(c) && c >= 0 && c <= 255) ? [v[0], v[1], v[2]] : [fb[0], fb[1], fb[2]]);
const flashSpec = (v: unknown, fb: FlashCurveSpec): FlashCurveSpec => {
  const r = isRec(v) ? v : {};
  return { holdFrames: Math.round(num(r.holdFrames, 0, 12, fb.holdFrames)), fadeSec: num(r.fadeSec, 0, 1, fb.fadeSec), fadePower: num(r.fadePower, 0.1, 6, fb.fadePower), peak: num(r.peak, 0, 1, fb.peak ?? 1), punchScale: num(r.punchScale, 1, 2, fb.punchScale ?? 1), punchSec: num(r.punchSec, 0.02, 0.5, fb.punchSec ?? 0.12) };
};
const fxSpec = (v: unknown, fb: FxSpec): FxSpec => {
  const r = isRec(v) ? v : {};
  return { radiusPx: num(r.radiusPx, 1, 400, fb.radiusPx), sec: num(r.sec, 0.02, 3, fb.sec), widthPx: num(r.widthPx, 0, 60, fb.widthPx), color: rgb(r.color, fb.color), alpha: num(r.alpha, 0, 1, fb.alpha) };
};

const shardSpec = (v: unknown, fb: DeathShardSpec): DeathShardSpec => {
  const r = isRec(v) ? v : {};
  return { count: Math.round(num(r.count, 0, 24, fb.count)), riseSpeedPx: num(r.riseSpeedPx, 0, 400, fb.riseSpeedPx), spreadPx: num(r.spreadPx, 0, 200, fb.spreadPx), sec: num(r.sec, 0.05, 3, fb.sec), sizePx: num(r.sizePx, 1, 30, fb.sizePx), alpha: num(r.alpha, 0, 1, fb.alpha) };
};

const sparkSpec = (v: unknown, fb: SparkSpec): SparkSpec => {
  const r = isRec(v) ? v : {};
  return { count: Math.round(num(r.count, 0, 16, fb.count)), speedPx: num(r.speedPx, 0, 800, fb.speedPx), gravityPx: num(r.gravityPx, 0, 2000, fb.gravityPx), sec: num(r.sec, 0.05, 2, fb.sec), lenPx: num(r.lenPx, 2, 80, fb.lenPx), widthPx: num(r.widthPx, 0.5, 20, fb.widthPx), alpha: num(r.alpha, 0, 1, fb.alpha) };
};

const CAST_PROFILES: ReadonlyArray<CastProfile> = ['single', 'area', 'support'];
const castProfileSpec = (v: unknown, fb: CastProfileSpec): CastProfileSpec => {
  const r = isRec(v) ? v : {};
  return {
    gatherRadiusPx: num(r.gatherRadiusPx, 4, 400, fb.gatherRadiusPx), gatherWidthPx: num(r.gatherWidthPx, 0.5, 30, fb.gatherWidthPx), gatherColor: rgb(r.gatherColor, fb.gatherColor), gatherAlpha: num(r.gatherAlpha, 0, 1, fb.gatherAlpha), motes: Math.round(num(r.motes, 0, 24, fb.motes)),
    flashRadiusPx: num(r.flashRadiusPx, 1, 300, fb.flashRadiusPx), flashSec: num(r.flashSec, 0.02, 2, fb.flashSec), flashColor: rgb(r.flashColor, fb.flashColor),
    ringRadiusPx: num(r.ringRadiusPx, 1, 600, fb.ringRadiusPx), ringSec: num(r.ringSec, 0.02, 3, fb.ringSec), ringWidthPx: num(r.ringWidthPx, 0, 60, fb.ringWidthPx),
    streakLenPx: num(r.streakLenPx, 0, 600, fb.streakLenPx), rays: Math.round(num(r.rays, 0, 24, fb.rays)),
    shake: tierRef(r.shake, fb.shake), casterHitStopSec: num(r.casterHitStopSec, 0, 0.5, fb.casterHitStopSec), targetHitStopSec: num(r.targetHitStopSec, 0, 0.5, fb.targetHitStopSec),
    targetFlash: bool(r.targetFlash, fb.targetFlash), targetShakePx: num(r.targetShakePx, 0, 40, fb.targetShakePx), targetPushPx: num(r.targetPushPx, 0, 60, fb.targetPushPx),
  };
};
const ultReleaseSpec = (v: unknown, fb: UltReleaseSpec): UltReleaseSpec => {
  const r = isRec(v) ? v : {};
  const minSec = num(r.minHitStopSec, 0, 0.5, fb.minHitStopSec), maxSec = num(r.maxHitStopSec, 0, 0.5, fb.maxHitStopSec);
  return {
    hitStopSec: num(r.hitStopSec, 0, 0.5, fb.hitStopSec), minHitStopSec: minSec, maxHitStopSec: Math.max(minSec, maxSec),
    shake: tierRef(r.shake, fb.shake), flashSec: num(r.flashSec, 0, 0.5, fb.flashSec), flashAlpha: num(r.flashAlpha, 0, 1, fb.flashAlpha),
  };
};
const ultCastSpec = (v: unknown, fb: UltCastSpec): UltCastSpec => {
  const r = isRec(v) ? v : {};
  const d = isRec(r.dim) ? r.dim : {}, w = isRec(r.shockwave) ? r.shockwave : {}, l = isRec(r.speedLines) ? r.speedLines : {}, m = isRec(r.slam) ? r.slam : {};
  return {
    dim: { alpha: num(d.alpha, 0, 0.9, fb.dim.alpha), inSec: num(d.inSec, 0, 2, fb.dim.inSec), holdSec: num(d.holdSec, 0, 3, fb.dim.holdSec), outSec: num(d.outSec, 0, 3, fb.dim.outSec), color: rgb(d.color, fb.dim.color) },
    shockwave: { radiusPx: num(w.radiusPx, 10, 900, fb.shockwave.radiusPx), sec: num(w.sec, 0.05, 3, fb.shockwave.sec), widthPx: num(w.widthPx, 0.5, 60, fb.shockwave.widthPx), color: rgb(w.color, fb.shockwave.color), alpha: num(w.alpha, 0, 1, fb.shockwave.alpha), count: Math.round(num(w.count, 0, 3, fb.shockwave.count)), staggerSec: num(w.staggerSec, 0, 1, fb.shockwave.staggerSec) },
    speedLines: { count: Math.round(num(l.count, 0, 32, fb.speedLines.count)), innerPx: num(l.innerPx, 0, 400, fb.speedLines.innerPx), lenPx: num(l.lenPx, 4, 800, fb.speedLines.lenPx), widthPx: num(l.widthPx, 0.5, 20, fb.speedLines.widthPx), sec: num(l.sec, 0.05, 3, fb.speedLines.sec), color: rgb(l.color, fb.speedLines.color), alpha: num(l.alpha, 0, 1, fb.speedLines.alpha) },
    slam: { fontPx: num(m.fontPx, 20, 300, fb.slam.fontPx), startScale: num(m.startScale, 1, 6, fb.slam.startScale), popSec: num(m.popSec, 0.02, 1, fb.slam.popSec), holdSec: num(m.holdSec, 0, 3, fb.slam.holdSec), fadeSec: num(m.fadeSec, 0.02, 2, fb.slam.fadeSec), color: rgb(m.color, fb.slam.color), offsetYPx: num(m.offsetYPx, -400, 400, fb.slam.offsetYPx) },
    shake: tierRef(r.shake, fb.shake),
  };
};

/** 讀 data/battle-juice.json；缺漏或格式錯誤的欄位逐項用預設值，不丟例外。 */
const TROOP_EXTRAS: readonly TroopHitSpec['extra'][] = ['none', 'dust', 'rocks', 'coldSparks', 'sparksOnly'];
function troopHitConfig(raw: unknown, d: TroopHitConfig): TroopHitConfig {
  const r = isRec(raw) ? raw : {};
  const t = isRec(r.table) ? r.table : {};
  const spec = (key: TroopHitKey): TroopHitSpec => {
    const v = isRec(t[key]) ? t[key] as Rec : {};
    const f = d.table[key];
    return {
      knockbackMul: num(v.knockbackMul, 0, 3, f.knockbackMul),
      shake: v.shake === null || v.shake === 'light' || v.shake === 'medium' || v.shake === 'heavy' ? v.shake : f.shake,
      hitStopSec: num(v.hitStopSec, 0, 0.2, f.hitStopSec),
      extra: TROOP_EXTRAS.find(x => x === v.extra) ?? f.extra,
    };
  };
  return {
    enabled: bool(r.enabled, d.enabled),
    maxKnockbackMul: num(r.maxKnockbackMul, 0.5, 3, d.maxKnockbackMul),
    shakeMinGapSec: num(r.shakeMinGapSec, 0, 1, d.shakeMinGapSec),
    coldColor: rgb(r.coldColor, d.coldColor),
    table: { shield: spec('shield'), cavalry: spec('cavalry'), archer: spec('archer'), infantry: spec('infantry'), pikeman: spec('pikeman'), engineer: spec('engineer') },
  };
}

const SHAKE_RANK: Record<ShakeTierName, number> = { light: 1, medium: 2, heavy: 3 };
export function strongerShake(a: ShakeTierName | null, b: ShakeTierName | null): ShakeTierName | null {
  if (!a || !b) return a ?? b;
  return SHAKE_RANK[a] >= SHAKE_RANK[b] ? a : b;
}

/** 這一下的兵種手感；醫兵、水軍、主將出手（查不到兵種）回 null，照原本 */
export function resolveTroopHit(attackerType: string | null | undefined, defenderType: string | null | undefined,
  kind: HitKind, heavy: boolean, cfg: BattleJuiceConfig = activeJuice):
  { knockbackMul: number; shake: ShakeTierName | null; hitStopSec: number; extra: TroopHitSpec['extra'] } | null {
  const t = cfg.troop;
  if (!t.enabled) return null;
  const key = defenderType === 'shield' ? 'shield' : attackerType as TroopHitKey;
  // 盾兵打人沒有專屬手感：盾的那一項只給受擊方
  const spec = key === 'shield' && defenderType !== 'shield' ? undefined : t.table[key];
  if (!spec) return null;
  const plain = kind === 'normal' || kind === 'guard';
  const stop = plain && !heavy ? spec.hitStopSec : Math.max(spec.hitStopSec, hitStopSecFor(kind, cfg));
  return {
    knockbackMul: Math.min(t.maxKnockbackMul, knockbackMul(kind, cfg) * spec.knockbackMul),
    shake: cfg.cameraShake.enabled ? strongerShake(shakeTierFor(kind, heavy, cfg), spec.shake) : shakeTierFor(kind, heavy, cfg),
    hitStopSec: cfg.hitStop.enabled ? Math.min(stop, cfg.hitStop.maxSec) : hitStopSecFor(kind, cfg),
    extra: spec.extra,
  };
}

/** 同一時間多格命中只震一次；期間內只有更強的一下能再震 */
export class HitShakeGate {
  private at = -Infinity;
  private rank = 0;
  allow(nowSec: number, tier: ShakeTierName, gapSec: number): boolean {
    if (nowSec - this.at < gapSec && SHAKE_RANK[tier] <= this.rank) return false;
    this.at = nowSec;
    this.rank = SHAKE_RANK[tier];
    return true;
  }
}

export function parseBattleJuice(raw: unknown): BattleJuiceConfig {
  const d = DEFAULT_BATTLE_JUICE;
  const src = isRec(raw) ? raw : {};
  const hs = isRec(src.hitStop) ? src.hitStop : {};
  const cs = isRec(src.cameraShake) ? src.cameraShake : {};
  const tiersRaw = isRec(cs.tiers) ? cs.tiers : {};
  const tier = (name: ShakeTierName): ShakeTier => {
    const t = isRec(tiersRaw[name]) ? tiersRaw[name] as Rec : {};
    const f = d.cameraShake.tiers[name];
    return { strength: num(t.strength, 0, 2, f.strength), durationSec: num(t.durationSec, 0.02, 2, f.durationSec), frequencyHz: num(t.frequencyHz, 1, 60, f.frequencyHz) };
  };
  const kb = isRec(src.knockback) ? src.knockback : {};
  const fl = isRec(src.flash) ? src.flash : {};
  const ez = isRec(src.ease) ? src.ease : {};
  const ea = isRec(ez.attack) ? ez.attack : {};
  const em = isRec(ez.move) ? ez.move : {};
  const ir = isRec(src.impactRing) ? src.impactRing : {};
  const gl = isRec(src.glow) ? src.glow : {};
  const sp = isRec(src.sparks) ? src.sparks : {};
  const bp = isRec(src.burstPalette) ? src.burstPalette : {};
  const bt = isRec(src.bladeTrail) ? src.bladeTrail : {};
  const wb = isRec(src.walkBob) ? src.walkBob : {};
  const ct = isRec(src.cast) ? src.cast : {};
  const ctp = isRec(ct.profiles) ? ct.profiles : {};
  const ai = isRec(src.afterimage) ? src.afterimage : {};
  const fp = isRec(src.floatPop) ? src.floatPop : {};
  const dx = isRec(src.deathFx) ? src.deathFx : {};
  const sa = isRec(sp.aim) ? sp.aim : {};
  return {
    hitStop: {
      enabled: bool(hs.enabled, d.hitStop.enabled),
      normalSec: num(hs.normalSec, 0, 1, d.hitStop.normalSec),
      critSec: num(hs.critSec, 0, 1, d.hitStop.critSec),
      ultimateSec: num(hs.ultimateSec, 0, 1, d.hitStop.ultimateSec),
      heavySec: num(hs.heavySec, 0, 1, d.hitStop.heavySec),
      guardSec: num(hs.guardSec, 0, 1, d.hitStop.guardSec),
      maxSec: num(hs.maxSec, 0, 1, d.hitStop.maxSec),
      scope: hs.scope === 'all' ? 'all' : 'pair',
      minGapSec: num(hs.minGapSec, 0, 10, d.hitStop.minGapSec),
      ultimateWindowSec: num(hs.ultimateWindowSec, 0, 30, d.hitStop.ultimateWindowSec),
    },
    cameraShake: {
      enabled: bool(cs.enabled, d.cameraShake.enabled),
      decayPower: num(cs.decayPower, 0.5, 6, d.cameraShake.decayPower),
      tiers: { light: tier('light'), medium: tier('medium'), heavy: tier('heavy') },
      heavy: tierRef(cs.heavy, d.cameraShake.heavy),
      crit: tierRef(cs.crit, d.cameraShake.crit),
      ultimate: tierRef(cs.ultimate, d.cameraShake.ultimate),
    },
    flash: {
      enabled: bool(fl.enabled, d.flash.enabled),
      normal: flashSpec(fl.normal, d.flash.normal), crit: flashSpec(fl.crit, d.flash.crit), ultimate: flashSpec(fl.ultimate, d.flash.ultimate),
      heavy: flashSpec(fl.heavy, d.flash.heavy), guard: flashSpec(fl.guard, d.flash.guard),
    },
    knockback: {
      enabled: bool(kb.enabled, d.knockback.enabled),
      ratioMul: num(kb.ratioMul, 0, 5, d.knockback.ratioMul),
      critMul: num(kb.critMul, 0, 5, d.knockback.critMul),
      ultimateMul: num(kb.ultimateMul, 0, 5, d.knockback.ultimateMul),
      heavyMul: num(kb.heavyMul, 0, 5, d.knockback.heavyMul),
      guardMul: num(kb.guardMul, 0, 5, d.knockback.guardMul),
    },
    ease: {
      enabled: bool(ez.enabled, d.ease.enabled),
      attack: {
        windUpSec: num(ea.windUpSec, 0, 0.5, d.ease.attack.windUpSec), strikeSec: num(ea.strikeSec, 0.01, 0.5, d.ease.attack.strikeSec),
        holdSec: num(ea.holdSec, 0, 0.5, d.ease.attack.holdSec), recoverSec: num(ea.recoverSec, 0.01, 1, d.ease.attack.recoverSec),
        windUpPx: num(ea.windUpPx, 0, 60, d.ease.attack.windUpPx), forwardPx: num(ea.forwardPx, 0, 80, d.ease.attack.forwardPx),
        windUpEase: easeRef(ea.windUpEase, d.ease.attack.windUpEase), strikeEase: easeRef(ea.strikeEase, d.ease.attack.strikeEase), recoverEase: easeRef(ea.recoverEase, d.ease.attack.recoverEase),
      },
      move: { startEase: easeRef(em.startEase, d.ease.move.startEase), continueEase: easeRef(em.continueEase, d.ease.move.continueEase) },
    },
    impactRing: { enabled: bool(ir.enabled, d.impactRing.enabled), maxActive: Math.round(num(ir.maxActive, 1, 32, d.impactRing.maxActive)), normal: fxSpec(ir.normal, d.impactRing.normal), crit: fxSpec(ir.crit, d.impactRing.crit), ultimate: fxSpec(ir.ultimate, d.impactRing.ultimate), heavy: fxSpec(ir.heavy, d.impactRing.heavy), guard: fxSpec(ir.guard, d.impactRing.guard) },
    glow: { enabled: bool(gl.enabled, d.glow.enabled), maxActive: Math.round(num(gl.maxActive, 1, 32, d.glow.maxActive)), normal: fxSpec(gl.normal, d.glow.normal), crit: fxSpec(gl.crit, d.glow.crit), ultimate: fxSpec(gl.ultimate, d.glow.ultimate), heavy: fxSpec(gl.heavy, d.glow.heavy), guard: fxSpec(gl.guard, d.glow.guard) },
    sparks: { enabled: bool(sp.enabled, d.sparks.enabled), maxActive: Math.round(num(sp.maxActive, 1, 16, d.sparks.maxActive)), normal: sparkSpec(sp.normal, d.sparks.normal), crit: sparkSpec(sp.crit, d.sparks.crit), ultimate: sparkSpec(sp.ultimate, d.sparks.ultimate), heavy: sparkSpec(sp.heavy, d.sparks.heavy), guard: sparkSpec(sp.guard, d.sparks.guard),
      aim: { enabled: bool(sa.enabled, d.sparks.aim.enabled), coneDeg: num(sa.coneDeg, 5, 180, d.sparks.aim.coneDeg), liftDeg: num(sa.liftDeg, -45, 80, d.sparks.aim.liftDeg), streakLenPx: num(sa.streakLenPx, 0, 120, d.sparks.aim.streakLenPx), streakSec: num(sa.streakSec, 0.05, 0.6, d.sparks.aim.streakSec), streakHold: num(sa.streakHold, 0, 0.9, d.sparks.aim.streakHold) },
      unitWidthPx: num(sp.unitWidthPx, 20, 400, d.sparks.unitWidthPx), diameterUnitMul: num(sp.diameterUnitMul, 0.1, 3, d.sparks.diameterUnitMul) },
    troop: troopHitConfig(src.troop, d.troop),
    deathFx: {
      enabled: bool(dx.enabled, d.deathFx.enabled), maxActive: Math.round(num(dx.maxActive, 1, 16, d.deathFx.maxActive)),
      holdSec: num(dx.holdSec, 0, 3, d.deathFx.holdSec), fadeSec: num(dx.fadeSec, 0.05, 3, d.deathFx.fadeSec), color: rgb(dx.color, d.deathFx.color),
      troop: shardSpec(dx.troop, d.deathFx.troop), general: shardSpec(dx.general, d.deathFx.general),
    },
    burstPalette: { white: rgb(bp.white, d.burstPalette.white), orange: rgb(bp.orange, d.burstPalette.orange), red: rgb(bp.red, d.burstPalette.red) },
    cast: {
      enabled: bool(ct.enabled, d.cast.enabled), maxActive: Math.round(num(ct.maxActive, 1, 16, d.cast.maxActive)), maxReactCells: Math.round(num(ct.maxReactCells, 0, 16, d.cast.maxReactCells)), gatherLightSec: num(ct.gatherLightSec, 0.05, 1, d.cast.gatherLightSec),
      profiles: Object.fromEntries(CAST_PROFILES.map(k => [k, castProfileSpec(ctp[k], d.cast.profiles[k])])) as Record<CastProfile, CastProfileSpec>,
      ult: ultCastSpec(ct.ult, d.cast.ult),
      ultRelease: ultReleaseSpec(ct.ultRelease, d.cast.ultRelease),
    },
    walkBob: {
      narrowMaxFrameWidthPx: num(wb.narrowMaxFrameWidthPx, 0, 4000, d.walkBob.narrowMaxFrameWidthPx),
      narrowScale: num(wb.narrowScale, 1, 3, d.walkBob.narrowScale),
    },
    bladeTrail: {
      enabled: bool(bt.enabled, d.bladeTrail.enabled), maxActive: Math.round(num(bt.maxActive, 1, 16, d.bladeTrail.maxActive)),
      sec: num(bt.sec, 0.02, 2, d.bladeTrail.sec), arcRadiusPx: num(bt.arcRadiusPx, 4, 200, d.bladeTrail.arcRadiusPx), sweepDeg: num(bt.sweepDeg, 10, 300, d.bladeTrail.sweepDeg),
      widthPx: num(bt.widthPx, 1, 60, d.bladeTrail.widthPx), yOffsetPx: num(bt.yOffsetPx, -100, 200, d.bladeTrail.yOffsetPx), color: rgb(bt.color, d.bladeTrail.color), alpha: num(bt.alpha, 0, 1, d.bladeTrail.alpha),
    },
    afterimage: {
      enabled: bool(ai.enabled, d.afterimage.enabled), maxActive: Math.round(num(ai.maxActive, 1, 16, d.afterimage.maxActive)), count: Math.round(num(ai.count, 1, 6, d.afterimage.count)),
      sec: num(ai.sec, 0.02, 2, d.afterimage.sec), spacingPx: num(ai.spacingPx, 1, 80, d.afterimage.spacingPx), widthPx: num(ai.widthPx, 2, 120, d.afterimage.widthPx), heightPx: num(ai.heightPx, 2, 160, d.afterimage.heightPx),
      yOffsetPx: num(ai.yOffsetPx, -100, 200, d.afterimage.yOffsetPx), color: rgb(ai.color, d.afterimage.color), alpha: num(ai.alpha, 0, 1, d.afterimage.alpha),
    },
    floatPop: {
      enabled: bool(fp.enabled, d.floatPop.enabled),
      normalPeakMul: num(fp.normalPeakMul, 0.5, 3, d.floatPop.normalPeakMul),
      heavyPeakMul: num(fp.heavyPeakMul, 0.5, 3, d.floatPop.heavyPeakMul),
      critPeakMul: num(fp.critPeakMul, 0.5, 3, d.floatPop.critPeakMul),
      popInMul: num(fp.popInMul, 0.2, 3, d.floatPop.popInMul),
      normalOffsetXPx: num(fp.normalOffsetXPx, -200, 200, d.floatPop.normalOffsetXPx),
      normalOffsetYPx: num(fp.normalOffsetYPx, -200, 200, d.floatPop.normalOffsetYPx),
      critOffsetXPx: num(fp.critOffsetXPx, -200, 200, d.floatPop.critOffsetXPx),
      critOffsetYPx: num(fp.critOffsetYPx, -200, 200, d.floatPop.critOffsetYPx),
      critTiltDeg: num(fp.critTiltDeg, 0, 45, d.floatPop.critTiltDeg),
      evictFadeSec: num(fp.evictFadeSec, 0, 1, d.floatPop.evictFadeSec),
      anchorSlotCap: Math.round(num(fp.anchorSlotCap, 1, 5, d.floatPop.anchorSlotCap)),
      anchorEvictFadeSec: num(fp.anchorEvictFadeSec, 0, 1, d.floatPop.anchorEvictFadeSec),
      spreadEnabled: bool(fp.spreadEnabled, d.floatPop.spreadEnabled),
      spreadStepYPx: num(fp.spreadStepYPx, 4, 120, d.floatPop.spreadStepYPx),
      spreadStepXPx: num(fp.spreadStepXPx, 0, 120, d.floatPop.spreadStepXPx),
      spreadMaxTries: Math.round(num(fp.spreadMaxTries, 1, 8, d.floatPop.spreadMaxTries)),
      spreadMarginPx: num(fp.spreadMarginPx, 0, 40, d.floatPop.spreadMarginPx),
    },
  };
}

/**
 * 玩家偏好（設定面板用，存 localStorage）：命中頓格、鏡頭震動預設開啟，玩家可個別關掉。
 * 偏好只會「關閉」功能，不會把 battle-juice.json 裡關掉的項目打開。
 */
export interface JuicePrefs { hitStop: boolean; cameraShake: boolean }
export const JUICE_PREFS_KEY = '3klife.juicePrefs';
export const DEFAULT_JUICE_PREFS: Readonly<JuicePrefs> = { hitStop: true, cameraShake: true };

/** 讀存檔字串；格式不對或欄位缺漏時用預設（全部開啟）。 */
export function parseJuicePrefs(raw: string | null | undefined): JuicePrefs {
  if (!raw) return { ...DEFAULT_JUICE_PREFS };
  try {
    const d = JSON.parse(raw) as Partial<JuicePrefs> | null;
    return { hitStop: d?.hitStop !== false, cameraShake: d?.cameraShake !== false };
  } catch { return { ...DEFAULT_JUICE_PREFS }; }
}

/** 把玩家偏好疊在設定檔上，回傳新設定（不改傳入物件）。 */
export function applyJuicePrefs(cfg: BattleJuiceConfig, prefs: JuicePrefs): BattleJuiceConfig {
  return {
    ...cfg,
    hitStop: { ...cfg.hitStop, enabled: cfg.hitStop.enabled && prefs.hitStop },
    cameraShake: { ...cfg.cameraShake, enabled: cfg.cameraShake.enabled && prefs.cameraShake },
  };
}

/** 這一下的命中種類：奧義時間窗內算奧義，否則爆擊，否則一般。 */
export function resolveHitKind(isCrit: boolean, ultimateActive: boolean, heavy = false, blocked = false): HitKind {
  if (ultimateActive) return 'ultimate';
  if (blocked) return 'guard';
  if (isCrit) return 'crit';
  return heavy ? 'heavy' : 'normal';
}

/** 依命中種類挑一組設定。 */
function pickByKind<T>(kind: HitKind, g: { normal: T; crit: T; ultimate: T; heavy: T; guard: T }): T {
  return kind === 'ultimate' ? g.ultimate : kind === 'crit' ? g.crit : kind === 'heavy' ? g.heavy : kind === 'guard' ? g.guard : g.normal;
}

/** 命中頓格秒數；開關關閉回舊版固定值；其餘受 maxSec 限制。 */
export function hitStopSecFor(kind: HitKind, cfg: BattleJuiceConfig = activeJuice): number {
  const h = cfg.hitStop;
  if (!h.enabled) return LEGACY_HIT_STOP_SEC;
  const sec = kind === 'ultimate' ? h.ultimateSec : kind === 'crit' ? h.critSec : kind === 'heavy' ? h.heavySec : kind === 'guard' ? h.guardSec : h.normalSec;
  return Math.min(Math.max(0, sec), h.maxSec);
}

/** 這一下要震的等級；null 表示不震。heavy = 重擊（非爆擊）。開關關閉時沿用舊規則：只有重擊／爆擊震一種。 */
export function shakeTierFor(kind: HitKind, heavy: boolean, cfg: BattleJuiceConfig = activeJuice): ShakeTierName | null {
  const c = cfg.cameraShake;
  if (!c.enabled) return heavy ? 'medium' : null;
  if (kind === 'ultimate') return c.ultimate;
  if (kind === 'crit') return c.crit;
  if (kind === 'guard') return null;
  return heavy ? c.heavy : null;
}

/** 等級對應的震動參數；開關關閉回舊版固定震動。 */
export function shakeParamsFor(tier: ShakeTierName, cfg: BattleJuiceConfig = activeJuice): ShakeTier {
  return cfg.cameraShake.enabled ? cfg.cameraShake.tiers[tier] : LEGACY_SHAKE;
}

/** 衰減包絡：progress 為 0～1 的進度，回 1→0。 */
export function shakeEnvelope(progress: number, decayPower: number): number {
  if (!(progress > 0)) return 1;
  if (progress >= 1) return 0;
  return Math.pow(1 - progress, decayPower);
}

export interface ShakeOffset { x: number; y: number }

/**
 * 鏡頭震動在第 elapsedSec 秒的位移（寫進呼叫端提供的 out，不配置物件）。
 * 水平主振、垂直 0.6 倍且相位錯開，振幅隨包絡衰減到 0；結束後回 0,0。
 */
export function sampleShake(elapsedSec: number, tier: ShakeTier, decayPower: number, out: ShakeOffset): ShakeOffset {
  if (!(elapsedSec >= 0) || elapsedSec >= tier.durationSec || !(tier.strength > 0)) { out.x = 0; out.y = 0; return out; }
  const amp = shakeEnvelope(elapsedSec / tier.durationSec, decayPower) * tier.strength;
  const w = Math.PI * 2 * tier.frequencyHz * elapsedSec;
  out.x = amp * Math.sin(w);
  out.y = amp * 0.6 * Math.sin(w * 1.3 + 1.1);
  return out;
}

/** 目前震動剩餘強度（含衰減）；沒有進行中的震動回 0。 */
export function shakeRemainingStrength(elapsedSec: number, tier: ShakeTier, decayPower: number): number {
  if (!(elapsedSec >= 0) || elapsedSec >= tier.durationSec) return 0;
  return shakeEnvelope(elapsedSec / tier.durationSec, decayPower) * tier.strength;
}

/** 重疊震動的合併：新的比目前剩餘強度大才取代，否則忽略（不疊加，鏡頭不會漂）。 */
export function shouldReplaceShake(activeRemainingStrength: number, incoming: ShakeTier): boolean {
  return incoming.strength > activeRemainingStrength;
}

/** 跳字彈出倍率；開關關閉回 1、1（維持樣式表原值）。 */
export function floatPopMul(kind: 'normal' | 'heavy' | 'crit', cfg: BattleJuiceConfig = activeJuice): { peak: number; popIn: number } {
  const f = cfg.floatPop;
  if (!f.enabled) return { peak: 1, popIn: 1 };
  const peak = kind === 'crit' ? f.critPeakMul : kind === 'heavy' ? f.heavyPeakMul : f.normalPeakMul;
  return { peak, popIn: f.popInMul };
}

/** 暴擊字出現時的歪斜角度（度）；開關關閉回 0（舊版不歪）。 */
export function floatCritTiltDeg(cfg: BattleJuiceConfig = activeJuice): number {
  return cfg.floatPop.enabled ? cfg.floatPop.critTiltDeg : 0;
}

/** 同類跳字超過上限時，被擠掉的最舊字的快速淡出秒數；0 為直接消失（舊版）。 */
export function floatEvictFadeSec(cfg: BattleJuiceConfig = activeJuice): number {
  return cfg.floatPop.evictFadeSec;
}

/** 同一錨點同時存活的字數上限（PROG-2-10643）；超過時最舊字快速淡出再讓出格子。 */
export function floatAnchorSlotCap(cfg: BattleJuiceConfig = activeJuice): number {
  return cfg.floatPop.anchorSlotCap;
}

/** 錨點超額時最舊字的快速淡出秒數（PROG-2-10643）；0 為直接回收。 */
export function floatAnchorEvictFadeSec(cfg: BattleJuiceConfig = activeJuice): number {
  return cfg.floatPop.anchorEvictFadeSec;
}

/** 範圍招跨單位錯開參數（PROG-2-10588）；關閉時 enabled=false，呼叫端不挪字。 */
export function floatSpreadTuning(cfg: BattleJuiceConfig = activeJuice): { enabled: boolean; stepYPx: number; stepXPx: number; maxTries: number; marginPx: number } {
  const f = cfg.floatPop;
  return { enabled: f.enabled && f.spreadEnabled, stepYPx: f.spreadStepYPx, stepXPx: f.spreadStepXPx, maxTries: f.spreadMaxTries, marginPx: f.spreadMarginPx };
}

/** 跳字位置偏移（畫面像素）；開關關閉回 0（舊版位置）。 */
export function floatOffset(kind: 'normal' | 'heavy' | 'crit', cfg: BattleJuiceConfig = activeJuice): { x: number; y: number } {
  const f = cfg.floatPop;
  if (!f.enabled) return { x: 0, y: 0 };
  // 只有暴擊用暴擊偏移；重擊不是暴擊，與一般共用一般偏移（原本重擊誤落到暴擊分支）
  return kind === 'crit' ? { x: f.critOffsetXPx, y: f.critOffsetYPx } : { x: f.normalOffsetXPx, y: f.normalOffsetYPx };
}

/** 受擊數字時單位縮放的目標值：先脹再回基準；基準由呼叫端給定，不讀當下可能仍在 tween 中的縮放。 */
export function valueScalePunchTargets(base: { x: number; y: number; z: number }): { inScale: { x: number; y: number; z: number }; outScale: { x: number; y: number; z: number } } {
  return {
    inScale: { x: base.x * 1.15, y: base.y * 0.9, z: base.z * 1.15 },
    outScale: { x: base.x, y: base.y, z: base.z },
  };
}

/** 受擊後退距離倍率（依命中種類：爆擊、奧義退更遠）；關閉時為 1（舊版距離）。 */
export function knockbackMul(kind: HitKind = 'normal', cfg: BattleJuiceConfig = activeJuice): number {
  const k = cfg.knockback;
  if (!k.enabled) return 1;
  return k.ratioMul * (kind === 'ultimate' ? k.ultimateMul : kind === 'crit' ? k.critMul : kind === 'heavy' ? k.heavyMul : kind === 'guard' ? k.guardMul : 1);
}

/** 這一下的閃白曲線；關閉時回 null，由呼叫端沿用 battle-hit-feedback.json 的單一曲線。 */
export function flashCurveFor(kind: HitKind, cfg: BattleJuiceConfig = activeJuice): FlashCurveSpec | null {
  const f = cfg.flash;
  if (!f.enabled) return null;
  return pickByKind(kind, f);
}

const EASE_FN: Record<EaseName, (t: number) => number> = {
  linear: t => t,
  quadIn: t => t * t,
  quadOut: t => t * (2 - t),
  quadInOut: t => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  sineIn: t => 1 - Math.cos((t * Math.PI) / 2),
  sineOut: t => Math.sin((t * Math.PI) / 2),
  sineInOut: t => -(Math.cos(Math.PI * t) - 1) / 2,
  cubicIn: t => t * t * t,
  cubicOut: t => { const u = t - 1; return u * u * u + 1; },
  cubicInOut: t => (t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1),
  backOut: t => { const s = 1.70158; const u = t - 1; return u * u * ((s + 1) * u + s) + 1; },
};
/** 緩動值（t 夾在 0～1）。名稱與 cc.tween 的 easing 字串同名，可直接交給 tween 使用。 */
export function easeValue(name: EaseName, t: number): number {
  return EASE_FN[name](t <= 0 ? 0 : t >= 1 ? 1 : t);
}

/** 攻擊三段的總秒數。 */
export function attackLungeTotalSec(a: AttackEase): number { return a.windUpSec + a.strikeSec + a.holdSec + a.recoverSec; }

/**
 * 攻擊三段緩動在第 t 秒的「往前位移」（像素；往後拉為負）：
 * 預備（0→-windUpPx）→ 出手（-windUpPx→+forwardPx）→ 停頓（保持）→ 收招（+forwardPx→0）。純函式。
 */
export function sampleAttackLunge(t: number, a: AttackEase): number {
  if (!(t > 0)) return 0;
  let u = t;
  if (u < a.windUpSec) return -a.windUpPx * easeValue(a.windUpEase, u / a.windUpSec);
  u -= a.windUpSec;
  if (u < a.strikeSec) return -a.windUpPx + (a.forwardPx + a.windUpPx) * easeValue(a.strikeEase, u / a.strikeSec);
  u -= a.strikeSec;
  if (u < a.holdSec) return a.forwardPx;
  u -= a.holdSec;
  if (u < a.recoverSec) return a.forwardPx * (1 - easeValue(a.recoverEase, u / a.recoverSec));
  return 0;
}

/** 攻擊三段緩動目前採用的參數；關閉回 null（維持舊版）。 */
export function attackEaseFor(cfg: BattleJuiceConfig = activeJuice): AttackEase | null {
  return cfg.ease.enabled ? cfg.ease.attack : null;
}

/**
 * 是否播放攻擊前搖位移（PROG-2-11432）：步兵照舊；弓兵、騎兵原本沒有前搖，補上最小版，
 * 但減少動態開啟時不播。只影響畫面位移，不影響判定、頓格與傷害時序。純函式。
 */
export function shouldPlayAttackLunge(isArcherOrCavalry: boolean, reduceMotion: boolean): boolean {
  return !isArcherOrCavalry || !reduceMotion;
}

/** 單位移動一段的緩動名：靜止起步用 startEase，行進中接續用 continueEase；關閉時 linear（舊版）。 */
export function moveEaseFor(wasMoving: boolean, cfg: BattleJuiceConfig = activeJuice): EaseName {
  if (!cfg.ease.enabled) return 'linear';
  return wasMoving ? cfg.ease.move.continueEase : cfg.ease.move.startEase;
}

/** 命中輝光／衝擊環外觀（依命中種類）。 */
export function fxSpecFor(group: 'impactRing' | 'glow', kind: HitKind, cfg: BattleJuiceConfig = activeJuice): FxSpec {
  return pickByKind(kind, cfg[group]);
}

/**
 * 放招蓄力光只在出招前最後 gatherLightSec 秒亮起：回傳延後多久開始（delaySec）與光環持續（durSec）。
 * 總蓄力時間不變（chargeSec），蓄力短於設定值時從頭亮到尾。
 */
export function castGatherWindow(chargeSec: number, cfg: BattleJuiceConfig = activeJuice): { delaySec: number; durSec: number } {
  const durSec = Math.min(chargeSec, cfg.cast.gatherLightSec);
  return { delaySec: Math.max(0, chargeSec - durSec), durSec };
}

/**
 * 受擊火花的散開縮放：一般／爆擊／重擊的火花最遠只飛到「單位寬 × diameterUnitMul ÷ 2」，
 * 速度與重力一起乘同一個係數，弧線形狀不變；奧義與擋下不縮（它們本來就是大場面）。回傳 ≤ 1。
 */
export function sparkReachScale(kind: HitKind, spec: SparkSpec, sp: BattleJuiceConfig['sparks']): number {
  if (kind !== 'normal' && kind !== 'crit' && kind !== 'heavy') return 1;
  const maxReach = spec.speedPx * 1.2 * spec.sec;
  if (maxReach <= 0) return 1;
  return Math.min(1, (sp.unitWidthPx * sp.diameterUnitMul * 0.5) / maxReach);
}

/** 火花規格（依命中種類）。 */
export function sparkSpecFor(kind: HitKind, cfg: BattleJuiceConfig = activeJuice): SparkSpec {
  return pickByKind(kind, cfg.sparks);
}

/** 爆點色階：u=0 暖白 → 0.45 橙 → 1 暗紅，寫進 out（不配置）。 */
export function burstColor(u: number, pal: BattleJuiceConfig['burstPalette'], out: Rgb): Rgb {
  const k = u <= 0 ? 0 : u >= 1 ? 1 : u;
  const a = k < 0.45 ? pal.white : pal.orange;
  const b = k < 0.45 ? pal.orange : pal.red;
  const m = k < 0.45 ? k / 0.45 : (k - 0.45) / 0.55;
  out[0] = a[0] + (b[0] - a[0]) * m; out[1] = a[1] + (b[1] - a[1]) * m; out[2] = a[2] + (b[2] - a[2]) * m;
  return out;
}

export interface RingSample { radius: number; alpha: number; width: number }
/** 衝擊環在進度 u（0～1）的半徑、不透明度與線寬：半徑先快後慢外擴、越擴越淡越細。寫進 out，不配置。 */
export function sampleRing(u: number, spec: FxSpec, out: RingSample): RingSample {
  const k = u <= 0 ? 0 : u >= 1 ? 1 : u;
  out.radius = spec.radiusPx * (0.25 + 0.75 * easeValue('quadOut', k));
  out.alpha = spec.alpha * Math.pow(1 - k, 1.4);
  out.width = Math.max(0.5, spec.widthPx * (1 - 0.7 * k));
  return out;
}

/**
 * 戰法目標模式＋效果種類 → 放招演出類型（PROG-2-10317）。字串比對，不依賴戰法資料模組。
 * 輔助：對友軍／自身的回復、士氣、格子增益、活力、復活、召喚；範圍：敵全體、直線、扇形、周圍、區域、格；其餘單體。
 */
export function castProfileOf(targetMode: string | null | undefined, effectKind?: string | null): CastProfile {
  const kind = effectKind ?? '';
  if (targetMode === 'ally-single' || targetMode === 'ally-all') return 'support';
  if (targetMode === 'self' && (kind === 'heal' || kind === 'morale' || kind === 'tile-buff' || kind === 'vitality' || kind === 'revive' || kind === 'summon')) return 'support';
  if (targetMode === 'enemy-all' || targetMode === 'line' || targetMode === 'fan' || targetMode === 'around-self' || targetMode === 'area' || targetMode === 'tile' || targetMode === 'adjacent-tiles' || targetMode === 'global-stage') return 'area';
  if (targetMode === 'self' && (kind === 'push' || kind === 'push-fire')) return 'area';
  return 'single';
}

export function castProfileSpecFor(profile: CastProfile, cfg: BattleJuiceConfig = activeJuice): CastProfileSpec { return cfg.cast.profiles[profile]; }

export interface GatherSample { radius: number; alpha: number; core: number }
/** 蓄力收束：u 為 0～1 的蓄力進度；半徑由大收束到施放者身上（越到後面越快），光環越來越亮，末段白核膨脹。寫進 out，不配置。 */
export function sampleGather(u: number, spec: CastProfileSpec, out: GatherSample): GatherSample {
  const k = u <= 0 ? 0 : u >= 1 ? 1 : u;
  out.radius = 6 + (spec.gatherRadiusPx - 6) * (1 - easeValue('cubicIn', k));
  out.alpha = spec.gatherAlpha * (0.55 + 0.45 * k);
  out.core = k * k * k;
  return out;
}

/** 奧義暗幕在第 t 秒的不透明度：淡入 → 持平 → 淡出；之後回 0。 */
export function ultDimAlpha(t: number, dim: UltCastSpec['dim']): number {
  if (!(t > 0)) return 0;
  if (t < dim.inSec) return dim.alpha * (t / Math.max(1e-6, dim.inSec));
  const h = t - dim.inSec;
  if (h < dim.holdSec) return dim.alpha;
  const o = h - dim.holdSec;
  if (o < dim.outSec) return dim.alpha * (1 - o / Math.max(1e-6, dim.outSec));
  return 0;
}
export function ultDimTotalSec(dim: UltCastSpec['dim']): number { return dim.inSec + dim.holdSec + dim.outSec; }

export interface SlamSample { scale: number; alpha: number; active: boolean }
/** 命中大字：由 startScale 縮到 1（backOut 帶回彈）→ 停留 → 淡出；結束 active=false。寫進 out，不配置。 */
export function sampleSlam(t: number, s: UltCastSpec['slam'], out: SlamSample): SlamSample {
  const total = s.popSec + s.holdSec + s.fadeSec;
  if (!(t >= 0) || t >= total) { out.scale = 1; out.alpha = 0; out.active = false; return out; }
  out.active = true;
  if (t < s.popSec) { const k = t / s.popSec; out.scale = s.startScale + (1 - s.startScale) * easeValue('backOut', k); out.alpha = Math.min(1, k * 2.5); return out; }
  out.scale = 1;
  const f = t - s.popSec - s.holdSec;
  out.alpha = f <= 0 ? 1 : 1 - f / s.fadeSec;
  return out;
}

/** 全場頓格限流：兩次之間至少隔 minGapSec。 */
export class HitStopGate {
  private lastAt = -Infinity;
  allow(nowSec: number, minGapSec: number): boolean {
    if (nowSec - this.lastAt < minGapSec) return false;
    this.lastAt = nowSec;
    return true;
  }
  reset(): void { this.lastAt = -Infinity; }
}

/** 奧義時間窗：發動時 mark，之後 windowSec 內查詢為 true。 */
export class UltimateWindow {
  private until = -Infinity;
  mark(nowSec: number, windowSec: number): void { this.until = nowSec + windowSec; }
  isActive(nowSec: number): boolean { return nowSec < this.until; }
  reset(): void { this.until = -Infinity; }
}

/** 全戰場共用的奧義時間窗與全場頓格限流（單例；離開戰場不必清，視窗幾秒後自己過期）。 */
export const battleUltimateWindow = new UltimateWindow();
export const battleHitStopGate = new HitStopGate();

/** 現在這一刻（秒）；集中一處方便測試以外的呼叫端取用。 */
export function juiceNowSec(): number { return Date.now() / 1000; }

// 除錯探針（實機驗證用）：讓無頭瀏覽器腳本能直接標記奧義時間窗，與 __BATTLE_PERF__ 同類，不影響邏輯。
(globalThis as { __BATTLE_JUICE__?: unknown }).__BATTLE_JUICE__ = { ultimateWindow: battleUltimateWindow, hitStopGate: battleHitStopGate };
