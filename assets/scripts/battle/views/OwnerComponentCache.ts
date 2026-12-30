/**
 * OwnerComponentCache — 依「擁有者節點」快取一個元件引用，避免每幀重複 getComponent。
 *
 * 規則：
 * - 擁有者（節點）與上次相同且快取元件仍有效（未銷毀）→ 直接回傳快取。
 * - 擁有者換了（重新綁定）或快取元件已失效 → 重新取一次並覆寫快取。
 * - 擁有者為空 → 清掉快取並回傳 undefined。
 *
 * 純邏輯、不依賴 cc，方便單元測試；實際取元件由呼叫端傳入 resolve。
 */
export class OwnerComponentCache<O extends object, C extends object> {
  private owner: O | null = null;
  private component: C | null = null;

  constructor(private readonly resolve: (owner: O) => C | null | undefined) {}

  get(owner: O | null | undefined): C | undefined {
    if (!owner) {
      this.clear();
      return undefined;
    }
    const cached = this.component;
    if (this.owner === owner && cached && isAlive(cached)) return cached;
    const fresh = this.resolve(owner) ?? null;
    this.owner = owner;
    this.component = fresh;
    return fresh ?? undefined;
  }

  clear(): void {
    this.owner = null;
    this.component = null;
  }
}

/** Cocos 元件銷毀後 isValid 會變 false；沒有該欄位的物件視為有效。 */
function isAlive(c: object): boolean {
  return (c as { isValid?: boolean }).isValid !== false;
}
