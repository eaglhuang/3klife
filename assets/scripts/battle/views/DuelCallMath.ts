/**
 * DuelCallMath — 單挑叫陣畫面的純函式（版面、文字組字）。
 *
 * 只可 import BattleTr；不碰 cc，方便單元測試直接 import。
 * 版面數字來源：單挑叫陣樣稿（duel2.py 的直拿 750x1624、橫拿 1624x750 設計座標，PIL 左上原點）。
 */
import { battleTr } from '../../core/managers/BattleTr';

export type DuelInitiatorKind = 'player' | 'enemy';

const BTN_H = 64;
const PANEL_H = 300;
/** 小螢幕（如 812x375）接受／拒絕鈕的觸控下限（螢幕 CSS px） */
const BTN_TOUCH_MIN_PX = 48;
const BTN_BOTTOM_GAP = 18;

export interface DuelCardLayout { cardHeight: number; buttonHeight: number; buttonY: number; shift: number }

/**
 * 依「螢幕像素／設計像素」算版面（純函式）：鈕高撐到觸控下限，卡片同步加高、上方文字上移 shift，
 * 鈕與提示文字的間距不變。倍率夠大或量不到時維持原版面。
 */
export function duelCardLayout(realPerDesign: number): DuelCardLayout {
  const buttonHeight = realPerDesign > 0 ? Math.max(BTN_H, Math.ceil(BTN_TOUCH_MIN_PX / realPerDesign)) : BTN_H;
  const extra = buttonHeight - BTN_H;
  const cardHeight = PANEL_H + extra;
  return { cardHeight, buttonHeight, buttonY: -cardHeight / 2 + BTN_BOTTOM_GAP + buttonHeight / 2, shift: extra / 2 };
}

/** 彈窗標題（純文字，方便單元測試）：我方挑戰問句，或敵將叫陣問句 */
export function formatDuelChallengeTitle(enemyName: string, playerName: string, initiator: DuelInitiatorKind = 'enemy'): string {
  void playerName;
  if (initiator === 'player') return battleTr('battle.duel.call.title_ours', '要與{0}單挑？', enemyName);
  return battleTr('battle.duel.call.title_enemy', '{0}叫陣！要應戰嗎？', enemyName);
}

/** 提示一行：避戰的代價（紅字用，由呼叫端決定顏色） */
export function formatDuelHint(declineCost: number): string {
  return declineCost > 0
    ? battleTr('battle.duel.call.decline_hint', '士氣會掉一點（士氣 -{0}）', declineCost)
    : battleTr('battle.duel.call.hold_hint', '不打，照常交戰');
}

/** 勝算一行文字；playerScore 為 0~1 的我方勝算，超出範圍夾住，NaN 視為 0 */
export function formatDuelWinRateText(playerScore: number): string {
  const safe = Number.isFinite(playerScore) ? Math.min(1, Math.max(0, playerScore)) : 0;
  return battleTr('battle.duel.call.win_rate', '我方勝算 {0}%', Math.round(safe * 100));
}

export interface DuelCallLayout {
  portrait: boolean;
  /** 設計座標 → 螢幕像素的倍率 */
  s: number;
  cardW: number;
  cardH: number;
  /** 卡片中心，相對宿主中心（cocos 座標，y 向上） */
  cardX: number;
  cardY: number;
}

const DUEL_CALL_PORTRAIT = { refW: 750, refH: 1624, x: 30, y: 940, w: 690, h: 660 };
const DUEL_CALL_LANDSCAPE = { refW: 1624, refH: 750, x: 540, y: 150, w: 544, h: 580 };

/**
 * 叫陣面板在宿主中的位置與大小（純函式）。
 * 直拿：貼底，底邊離 insetBottom＋24 設計單位（讓安全區）；橫拿：照稿的位置，並保證不低於安全區。
 */
export function duelCallLayout(hostW: number, hostH: number, insetBottom: number): DuelCallLayout {
  const portrait = hostH > hostW;
  const ref = portrait ? DUEL_CALL_PORTRAIT : DUEL_CALL_LANDSCAPE;
  const s = Math.min(hostW / ref.refW, hostH / ref.refH);
  const cardW = ref.w * s;
  const cardH = ref.h * s;
  const cardX = (ref.x + ref.w / 2 - ref.refW / 2) * s;
  const floor = -hostH / 2 + insetBottom + cardH / 2;
  const cardY = portrait
    ? -hostH / 2 + insetBottom + 24 * s + cardH / 2
    : Math.max((ref.refH / 2 - (ref.y + ref.h / 2)) * s, floor);
  return { portrait, s, cardW, cardH, cardX, cardY };
}
