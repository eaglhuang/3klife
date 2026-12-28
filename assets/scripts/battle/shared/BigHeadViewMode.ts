// 直屏大頭版：戰場「視角」（斜角／正面）的純狀態計算。
// 開關預設關；關閉時永遠是斜角，與現行戰場相同。
// 只管看的角度，不碰兵數、傷害、結算；戰鬥狀態不經過這裡。

/** 大頭版視角開關（段①「視角鈕」；預設關，驗收前不開） */
export const BIGHEAD_VIEW_SWITCH = { enabled: false };

export type BattleViewMode = 'angled' | 'front';

/**
 * 按一下「視角」後的模式。
 * 開關關：一律斜角。演出中（busy）不切，維持原模式（試玩 L198 的規則）。
 */
export function toggleBattleViewMode(
  current: BattleViewMode,
  options: { enabled?: boolean; busy?: boolean } = {},
): BattleViewMode {
  const enabled = options.enabled ?? BIGHEAD_VIEW_SWITCH.enabled;
  if (!enabled) return 'angled';
  if (options.busy) return current;
  return current === 'angled' ? 'front' : 'angled';
}
