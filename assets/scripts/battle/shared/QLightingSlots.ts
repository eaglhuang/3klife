/**
 * QLightingSlots — Q 武將 slot 與 battle-q-shader-r1（BattleLightingController）的接線介面。只定介面與純函式，不改 shader。
 * 接法：registry 取得 binding 後，載入單位時
 *   - shadowSlot 對應的 slot 用 multiply 混合（shader 內 u_shade.w 旗標），強度由 controller.onShadowStrength 回呼調整；
 *   - 其餘 slot 走一般光影；weaponSlot 可供之後做武器亮邊／特效掛點。
 */
export interface QLightingBinding {
  shadowSlot: string | null;
  weaponSlot: string | null;
  /** 其他已命名 slot（role → slot 名）。 */
  otherSlots: Record<string, string>;
  /** 騎乘單位：controller.mountedUnitRef 合併人＋馬 bounds 時使用。 */
  mounted: boolean;
}

/** 呼叫端把 shadow slot 的 alpha 乘上它（controller.onShadowStrength 的值 0～1，shader 基準 0.5）。 */
export interface QShadowSink { setShadowStrength(slotName: string, strength: number): void }

export function lightingBindingOf(slots: Record<string, string | null> | null | undefined, mounted: boolean): QLightingBinding {
  const other: Record<string, string> = {};
  for (const k of Object.keys(slots ?? {})) {
    const v = (slots as Record<string, string | null>)[k];
    if (v && k !== 'shadow' && k !== 'weapon') other[k] = v;
  }
  return { shadowSlot: slots?.shadow ?? null, weaponSlot: slots?.weapon ?? null, otherSlots: other, mounted };
}

/** 影子強度訂閱的最小介面（BattleLightingController.onShadowStrength 符合）。回傳退訂函式。 */
export interface QShadowSource { onShadowStrength(cb: (strength: number) => void): () => void }

export function bindShadow(source: QShadowSource, binding: QLightingBinding, sink: QShadowSink): () => void {
  const slot = binding.shadowSlot;
  if (!slot) return () => undefined;
  return source.onShadowStrength((s) => sink.setShadowStrength(slot, s));
}
