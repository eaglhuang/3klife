// @spec-source → Issue #2139（奧義漫畫分鏡 cut-in）；PROG-2-2250
/**
 * cutinSupport — cut-in 播放器周邊的純邏輯（不依賴 cc，可在 Node 單元測試）。
 *
 * - 資源路徑規則：設定檔、分鏡圖都走 resources，imageKey 與武將 id 都不寫進程式。
 * - 本場重播判斷：同一場戰鬥同一武將第二次施放走縮短重播。
 * - 安全區：把系統回報的安全區換算成四邊內縮，文字與黑邊不被瀏海／Home bar 擋住。
 *
 * Unity 對照：像 Cutscene 的 PlayableAsset 路徑解析 + 一個「本場已播過」旗標。
 */
import type { CutinConfig, PlaybackMode, Rgb } from './cutinCore';
import { INTRO_FLASH_PEAK } from './cutinCore';
import { battleSkillSourceLabel } from '../BattleSkillPresentation';
import { SkillSourceType } from '../SkillRuntimeContract';

/** 設定清單：列出有 cut-in 的武將，避免對每位武將都去讀不存在的檔案而滿屏載入錯誤 */
export const CUTIN_INDEX_PATH = 'data/ult-cutin/index';

/** 'zhao-yun' → 'zhao_yun'（與武將美術路徑同一規則：id 的 - 換成 _） */
export function cutinFileKey(generalId: string): string {
  return generalId.trim().replace(/-/g, '_');
}

/** 武將 cut-in 設定檔的 resources 路徑 */
export function cutinConfigPath(generalId: string): string {
  return `data/ult-cutin/${cutinFileKey(generalId)}`;
}

/** 分鏡圖 imageKey（'ult_cutin/zhao_yun/01_charge'）→ resources 的 SpriteFrame 路徑 */
export function cutinImagePath(imageKey: string): string {
  return `sprites/${imageKey.replace(/^\/+/, '')}`;
}

/** 設定清單內容：generals 為有 cut-in 的武將 id（可寫 - 或 _，比對時一律正規化） */
export interface CutinIndex {
  generals?: readonly string[];
}

export function cutinIndexHas(index: CutinIndex | null | undefined, generalId: string): boolean {
  if (!index || !Array.isArray(index.generals)) return false;
  const key = cutinFileKey(generalId);
  return index.generals.some((id) => typeof id === 'string' && cutinFileKey(id) === key);
}

/**
 * 本場戰鬥的重播判斷：第一次施放播完整版，之後（同一武將）播縮短重播。
 * 跳過也算「看過」，所以只要開始播就記下來。
 */
export class CutinReplayTracker {
  private readonly seen = new Set<string>();

  /** 取得這次該用的模式，並把該武將記成已看過 */
  consume(generalId: string): PlaybackMode {
    const key = cutinFileKey(generalId);
    const mode: PlaybackMode = this.seen.has(key) ? 'replay' : 'full';
    this.seen.add(key);
    return mode;
  }

  /** 新的一場戰鬥開始時清掉 */
  reset(): void {
    this.seen.clear();
  }
}

export interface SafeInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface SizeLike {
  width: number;
  height: number;
}

/** 系統安全區矩形：x/y 為左下角（Cocos sys.getSafeAreaRect 的座標系），單位與可視大小相同 */
export interface SafeRectLike extends SizeLike {
  x: number;
  y: number;
}

const NO_INSETS: SafeInsets = { left: 0, right: 0, top: 0, bottom: 0 };

/** 閃光色的比對鍵（0~255 取整）；同色同鍵 */
export function flashColorKey(rgb: Rgb): string {
  return `${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)}`;
}

/**
 * 一份 cut-in 設定會用到的所有閃光色（分鏡閃白＋收尾淡藍），依鍵去重。
 * 疊層每種顏色各建一個閃光節點、建立時畫一次、之後只調透明度，不再中途重畫
 * （Graphics 重畫會把頂點 alpha 烘成 1，若同幀 UIOpacity 沒變就整屏不透明，PROG-2-10829）。
 * 預設色與核心一致：分鏡白 [1,1,1]、收尾 [0.86,0.94,1]。
 */
export function collectFlashColors(config: CutinConfig): Rgb[] {
  const seen = new Map<string, Rgb>();
  const add = (c: Rgb): void => { if (!seen.has(flashColorKey(c))) seen.set(flashColorKey(c), c); };
  for (const p of config.panels) add(p.flashColor ?? [1, 1, 1]);
  add(config.outro.flashColor ?? [0.86, 0.94, 1]);
  return Array.from(seen.values());
}

/** 把安全區矩形換算成四邊內縮；沒有安全區、或矩形不合理時回傳全 0，不讓版面亂掉 */
export function computeSafeInsets(visible: SizeLike, safe: SafeRectLike | null | undefined): SafeInsets {
  if (!safe || !(visible.width > 0) || !(visible.height > 0)) return { ...NO_INSETS };
  if (!(safe.width > 0) || !(safe.height > 0)) return { ...NO_INSETS };
  const left = Math.max(0, safe.x);
  const bottom = Math.max(0, safe.y);
  const right = Math.max(0, visible.width - (safe.x + safe.width));
  const top = Math.max(0, visible.height - (safe.y + safe.height));
  // 內縮超過畫面一半一定是資料有問題（例如單位不一致），當作沒有安全區
  if (left + right >= visible.width / 2 || top + bottom >= visible.height / 2) return { ...NO_INSETS };
  return { left, right, top, bottom };
}

export interface CutinTextLayoutInput {
  /** 畫面（Canvas）寬高 */
  view: SizeLike;
  insets: SafeInsets;
  /** 本刻黑邊高度（letterbox × letterboxMax × 畫面高） */
  letterboxHeight: number;
  /** 文字區高度 */
  textHeight: number;
  /** 文字離邊界的間距 */
  margin?: number;
}

export interface CutinTextLayout {
  /** 文字區中心 y（以畫面中心為原點、向上為正） */
  centerY: number;
  /** 文字區可用寬度（已扣安全區左右內縮） */
  width: number;
  /** 文字區中心 x（安全區左右不對稱時置中於安全區） */
  centerX: number;
}

/**
 * 文字區擺在畫面下方：必須同時在「下方黑邊之上」與「安全區（Home bar）之上」。
 * 黑邊從畫面邊緣算起；安全區底部內縮也從畫面邊緣算起，兩者取較大者再往上留間距。
 */
export function layoutCutinText(input: CutinTextLayoutInput): CutinTextLayout {
  const margin = input.margin ?? 24;
  const floor = Math.max(input.letterboxHeight, input.insets.bottom);
  const bottomEdge = floor + margin;
  const centerY = -input.view.height / 2 + bottomEdge + input.textHeight / 2;
  const left = input.insets.left + margin;
  const right = input.insets.right + margin;
  return {
    centerY,
    centerX: (left - right) / 2,
    width: Math.max(0, input.view.width - left - right),
  };
}

// ── 暫代圖（PROG-2-9352）──────────────────────────────────────────────────────
// 還沒畫專屬分鏡圖的武將，施放奧義時改播一張「暫代圖」，確保流程與演出時序先接通，
// 也讓「這位武將還沒有分鏡圖」在畫面上一眼看得出來，才不會忘記替換。

/** 暫代圖的 imageKey：不對應任何 resources 檔案，由播放層以純色貼圖現場產生 */
export const PLACEHOLDER_CUTIN_IMAGE_KEY = 'ult_cutin/__placeholder__';

/**
 * 暫代標記字樣：只給開發用（console 警告、登記清單）。PROG-2-10880 起不再畫在玩家畫面上；
 * 暫代演出改用武將半身像（沒有就剪影底板）＋奧義名大字。
 */
export const PLACEHOLDER_CUTIN_TEXT = '暫代圖 待替換';

// ── 暫代演出的半身像版面（PROG-2-10880）──────────────────────────────────────
/** 半身像靜止時的傾角（度，負值為順時針）：向右前傾，呈斜切入場的感覺 */
export const CUTIN_BUST_TILT_DEG = -8;
const BUST_MAX_HEIGHT_RATIO = 0.82;
const BUST_MAX_WIDTH_RATIO = 0.56;
/** 靜止時中心的位置（占畫面寬的比例，向右為正）：偏右，讓左側留給奧義名大字 */
const BUST_REST_X_RATIO = 0.22;
/** 入場起點：畫面右側外（占畫面寬的比例） */
const BUST_ENTER_X_RATIO = 0.6;

export interface BustSlot {
  width: number;
  height: number;
  /** 中心 x（相對畫面中心） */
  x: number;
  /** 中心 y（相對畫面中心，向上為正） */
  y: number;
  /** 傾角（度，Cocos node.angle 的單位） */
  rotation: number;
}

/**
 * 半身像版面：等比例縮放進「高 0.82、寬 0.56」的框，靜止時偏右、帶傾角。
 * progress 0→1 為入場進度，起點在畫面右側外，以 ease-out 滑到定位。
 * 圖尺寸無效時當 1×1 處理，不讓版面亂掉。
 */
export function layoutBustSlot(view: SizeLike, frame: SizeLike, progress: number): BustSlot {
  const p = Math.max(0, Math.min(1, progress));
  const e = 1 - (1 - p) * (1 - p) * (1 - p);
  const fw = frame.width > 0 ? frame.width : 1;
  const fh = frame.height > 0 ? frame.height : 1;
  const scale = Math.min((view.height * BUST_MAX_HEIGHT_RATIO) / fh, (view.width * BUST_MAX_WIDTH_RATIO) / fw);
  const restX = view.width * BUST_REST_X_RATIO;
  const enterX = view.width * BUST_ENTER_X_RATIO;
  return {
    width: fw * scale,
    height: fh * scale,
    x: enterX + (restX - enterX) * e,
    y: -view.height * 0.02,
    rotation: CUTIN_BUST_TILT_DEG,
  };
}

/** 總開關：關掉後沒有專屬分鏡圖的武將直接接奧義特效（維持舊行為） */
export const PLACEHOLDER_CUTIN_ENABLED = true;

/** 載入設定與分鏡圖的等待上限（毫秒）：超過就當沒有專屬 cut-in，改播暫代圖 */
export const CUTIN_LOAD_TIMEOUT_MS = 3000;

/**
 * 單次演出（含載入、播放）的真實時間硬上限（毫秒）。
 * 超過就強制收掉疊層並恢復戰場，回合流程不會被演出卡死。完整版約 3.5 秒，留足餘裕。
 */
export const CUTIN_HARD_TIMEOUT_MS = 12000;

/**
 * 暫代特寫的奧義名大字：依字框寬度決定字級，外框不會被切；字框很窄（直拿）時拆成兩行。
 * boxW／maxSize 與回傳的 size 都是設計單位。
 */
export function fitCutinTitle(text: string, boxW: number, maxSize: number, tall: boolean): { text: string; size: number; lines: number } {
  const chars = Array.from(text.replace(/\s+/g, ''));
  const plain = chars.length > 0 && chars.every((c) => c.charCodeAt(0) > 0x2e7f);
  // 不是全形字（英文名）：不拆行，照半形寬估
  const units = plain ? chars.length : Math.max(1, Math.ceil(text.length * 0.6));
  const lines = tall && plain && chars.length >= 4 ? 2 : 1;
  const perLine = Math.ceil(units / lines);
  const size = Math.max(12, Math.min(maxSize, Math.floor(boxW / (perLine + 0.5))));
  if (lines === 1) return { text, size, lines };
  return { text: `${chars.slice(0, perLine).join('')}\n${chars.slice(perLine).join('')}`, size, lines };
}

/** 組出暫代圖的 cut-in 設定：單格、約 1.7 秒（完整版），重播縮成 0.8 秒；格式與專屬設定完全相同 */
export function buildPlaceholderCutinConfig(generalId: string, generalName: string, skillName = battleSkillSourceLabel(SkillSourceType.Ultimate)): CutinConfig {
  return {
    id: `ult_cutin.placeholder.${cutinFileKey(generalId)}`,
    generalId,
    generalName,
    skillName,
    intro: { duration: 0.25, dimTo: 0.68, letterboxIn: 0.15 },
    panels: [
      {
        imageKey: PLACEHOLDER_CUTIN_IMAGE_KEY,
        hold: 0.9,
        zoomFrom: 1.12,
        zoomTo: 1.02,
        zoomEase: 'punch',
        transition: 'cut',
        flashFrames: 3,
        flashColor: [1, 1, 1],
        flashPeak: INTRO_FLASH_PEAK,
        shakeAmp: 8,
        shakeFrames: 8,
        // 暫代圖以前完全靜音（PROG-2-9435）：補切入風聲與命中吼聲，走下方的替代音表
        // PROG-2-9859：實測前 0.3 秒有聲、之後 1.3 秒空白直到 fireball；中段補一記重擊、結尾補一記命中，整段不再冷場
        // PROG-2-10081：奧義 C 組——蓄力 whoosh、爆發號角 roar 對到命中頓格 0.6 秒、收尾 ult_c_tail 在 0.98 秒（深沉號角漸弱）
        sfx: [{ key: 'whoosh', offset: -0.04 }, { key: 'roar', offset: 0.6 }, { key: 'hit_heavy', offset: 0.6 }, { key: CUTIN_ULT_TAIL_CLIP, offset: 0.88 }],
      },
    ],
    textOverlays: [{ panelIndex: 0, delay: 0.1, fadeIn: 0.133, generalName, skillName }],
    outro: { duration: 0.35, flashFrames: 3, flashColor: [0.86, 0.94, 1], burstColor: [0.47, 0.75, 1], letterboxOut: 0.2 },
    speed: 1,
    replay: { duration: 0.8, panelIndices: [0], playVoice: false },
    letterboxMax: 44 / 720,
    referenceFps: 30,
    shakeSeed: 1,
  };
}

/**
 * 「仍在用暫代圖」的清單：每次有武將因沒有專屬分鏡圖而改播暫代圖，就登記一次。
 * 全專案只有這一處；要替換時看 list() 或 console 的警告即可，替換完（放圖＋設定＋加進 index.json）就不會再出現。
 */
export class PlaceholderCutinRegistry {
  private readonly used = new Map<string, { name: string; count: number }>();

  /** 登記一次使用；回傳是否為本次執行第一次（呼叫端只在第一次記警告，避免洗版） */
  note(generalId: string, generalName: string): boolean {
    const key = cutinFileKey(generalId);
    const entry = this.used.get(key);
    if (entry) {
      entry.count += 1;
      return false;
    }
    this.used.set(key, { name: generalName, count: 1 });
    return true;
  }

  /** 目前仍用暫代圖的武將（id 已正規化） */
  list(): Array<{ generalId: string; name: string; count: number }> {
    return Array.from(this.used.entries()).map(([generalId, v]) => ({ generalId, name: v.name, count: v.count }));
  }

  clear(): void {
    this.used.clear();
  }
}

/** 全域唯一的暫代圖使用紀錄 */
export const placeholderCutinRegistry = new PlaceholderCutinRegistry();

/**
 * 分鏡音效替代表（PROG-2-9435）：分鏡設定寫的 whoosh／hit／hit_heavy／roar 在音效庫都還沒有檔案，
 * 以前缺檔只記一行 log、整段奧義幾乎靜音。先對到音效庫既有、語意最接近的 clip；
 * 等正式音檔放進 audio bundle（檔名與 key 相同）後，把該列刪掉即可，不用改程式。
 * clip 依檔名推測、未實機試聽，聽起來不對只改這張表。語音（voice）不替代：沒有配音寧可不出聲。
 */
export const CUTIN_SFX_FALLBACK: Readonly<Record<string, string>> = {
  // PROG-2-10081：奧義音效定案 C 組（CC0，授權見 audio/clips/LICENSES-cc0.md）：蓄力 Woosh、爆發 war horn
  whoosh: 'ult_c_charge',
  hit: 'hurt',
  hit_heavy: 'boom',
  roar: 'ult_c_burst',
};

/** 奧義收尾音（PROG-2-10081）：深沉號角漸弱，暫代分鏡在第一格尾端播；專屬分鏡可直接用此 key */
export const CUTIN_ULT_TAIL_CLIP = 'ult_c_tail';

/** 分鏡音效 key → 實際要播的 clip 名；不在替代表就原樣播 */
export function resolveCutinSfxClip(key: string): string {
  return CUTIN_SFX_FALLBACK[key] ?? key;
}
