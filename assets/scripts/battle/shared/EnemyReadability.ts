// @spec-source → 12/08 敵方回合可讀性稽核前三項；PROG-2-11101
/**
 * EnemyReadability — 讓玩家看懂敵方回合的表現層規則（純函式，可單元測試）。
 *
 * 三件事：
 *   1. 焦點環：敵方誰在動、打誰（本檔只管「目前該亮哪些圈」，畫圖在 views/EnemyFocusFx）。
 *   2. 戰報分陣營色、敵方獲得增益合併寫一行。
 *   3. 一般戰敵軍出兵的路線提示。
 * 不讀寫戰場狀態、不影響敵方決策與任何結算。
 *
 * Unity 對照：一組 static helper，Presenter 呼叫後再決定怎麼畫。
 */

/** 翻譯函式：(i18n 鍵, 繁中預設, 佔位參數) → 顯示字串 */
export type ReadabilityTranslate = (key: string, zh: string, ...args: (string | number)[]) => string;

// ── 焦點環 ───────────────────────────────────────────────────────────────

export const ENEMY_FOCUS = {
  /** 圈停留多久（秒），之後收掉 */
  holdSec: 0.9,
  fadeInSec: 0.08,
  fadeOutSec: 0.25,
  /** 圈的水平半徑占一格畫面寬的比例；垂直半徑再乘 squash（地面透視） */
  radiusRatio: 0.42,
  squash: 0.5,
  /** 線寬占水平半徑的比例 */
  lineRatio: 0.14,
  /** 同一批移動圈最多幾個 */
  maxMarks: 12,
} as const;

export interface FocusMark {
  kind: 'actor' | 'target';
  x: number;
  y: number;
  radius: number;
}

/**
 * 下一批要畫的圈。移動：敵軍常同時走好幾隊，停留時間內的圈一起留著；
 * 攻擊：演出是一個接一個，只留這一次的「出手者＋目標」，舊圈全部換掉。
 */
export function nextFocusMarks(
  previous: readonly FocusMark[], elapsedSec: number, added: readonly FocusMark[], action: 'move' | 'attack',
): FocusMark[] {
  const keep = action === 'move' && elapsedSec < ENEMY_FOCUS.holdSec ? previous.filter((m) => m.kind === 'actor') : [];
  const merged = [...keep, ...added];
  return merged.slice(Math.max(0, merged.length - ENEMY_FOCUS.maxMarks));
}

// ── 戰報陣營色 ─────────────────────────────────────────────────────────────

export type BattleLogSide = 'player' | 'enemy' | 'neutral';

/** 戰報字色（RGB）；neutral 沿用版面原本的字色 */
export const BATTLE_LOG_SIDE_RGB: Readonly<Record<'player' | 'enemy', readonly [number, number, number]>> = {
  player: [140, 196, 255],
  enemy: [255, 138, 128],
};

const ENEMY_PREFIXES = ['敵方', '敵軍', '敵將', '敌方', '敌军', '敌将', '危急！敵', 'Enemy', '敵の', '敵が'];
// en 的我方陣營詞是 "Ours"（battle.log.side.ours），與 "Our army" 並列，兩者都要認得，否則整行落成中性色
const PLAYER_PREFIXES = ['我方', '我軍', '我军', 'Our ', 'Ours ', 'Your ', 'Ally', 'Allied', '味方', '自軍'];

/** 依句首判斷這一行是誰的事；看不出來就是 neutral（不猜） */
export function battleLogSideOf(line: string): BattleLogSide {
  const head = line.replace(/^[\s【「《（(\[]+/, '');
  if (ENEMY_PREFIXES.some((p) => head.startsWith(p))) return 'enemy';
  if (PLAYER_PREFIXES.some((p) => head.startsWith(p))) return 'player';
  return 'neutral';
}

export interface BattleLogRun {
  side: BattleLogSide;
  text: string;
}

/** 上色段數上限：每段是一個文字節點，超過時最舊的部分併成一段原色，節點數不跟戰報長度成長 */
export const BATTLE_LOG_MAX_RUNS = 24;

/** 相鄰同陣營的行併成一段；由舊到新 */
export function battleLogRuns(lines: readonly string[], maxRuns: number = BATTLE_LOG_MAX_RUNS): BattleLogRun[] {
  const runs: BattleLogRun[] = [];
  for (const line of lines) {
    const side = battleLogSideOf(line);
    const last = runs[runs.length - 1];
    if (last && last.side === side) last.text += `\n${line}`;
    else runs.push({ side, text: line });
  }
  const cap = Math.max(2, maxRuns);
  if (runs.length <= cap) return runs;
  const old = runs.splice(0, runs.length - cap + 1);
  runs.unshift({ side: 'neutral', text: old.map((r) => r.text).join('\n') });
  return runs;
}

// ── 敵方獲得增益 ───────────────────────────────────────────────────────────

export interface EnemyBuffEntry {
  /** 已翻譯的增益名稱 */
  label: string;
  /** 部隊 id（同一隊同一增益只算一次） */
  unitId: string;
  unitName: string;
}

const BUFF_NAMES_SHOWN = 3;

/** 同一拍內的增益依名稱合併：一種增益一行，隊名最多列三個 */
export function enemyBuffLogLines(entries: readonly EnemyBuffEntry[], tr: ReadabilityTranslate): string[] {
  const byLabel = new Map<string, Map<string, string>>();
  for (const e of entries) {
    if (!e.label) continue;
    const units = byLabel.get(e.label) ?? new Map<string, string>();
    units.set(e.unitId, e.unitName);
    byLabel.set(e.label, units);
  }
  return Array.from(byLabel, ([label, units]) => {
    const names = Array.from(units.values());
    let who = names.slice(0, BUFF_NAMES_SHOWN).join(tr('battle.enemy_turn.list_sep', '、'));
    if (names.length > BUFF_NAMES_SHOWN) who = tr('battle.enemy_turn.buff_more', '{0} 等 {1} 隊', who, names.length);
    return tr('battle.enemy_turn.buff_log', '敵方獲得「{0}」：{1}', label, who);
  });
}

// ── 敵軍出兵路線 ───────────────────────────────────────────────────────────

export const ENEMY_LANE_HINT = {
  toastSec: 2,
  /** 路線箭頭停留與閃爍 */
  holdSec: 1.6,
  fadeSec: 0.3,
  pulses: 2,
} as const;

/** 路線由小到大、去重複（0 起算） */
export function enemyHintLanes(lanes: readonly number[]): number[] {
  return Array.from(new Set(lanes)).sort((a, b) => a - b);
}

/** 「敵軍從第 N 路來襲」；沒有路線回空字串 */
export function enemyLaneHintText(lanes: readonly number[], tr: ReadabilityTranslate): string {
  const sorted = enemyHintLanes(lanes);
  if (sorted.length === 0) return '';
  const names = sorted.map((l) => l + 1).join(tr('battle.enemy_turn.list_sep', '、'));
  return tr('battle.enemy_turn.lane_hint', '敵軍從第 {0} 路來襲', names);
}
