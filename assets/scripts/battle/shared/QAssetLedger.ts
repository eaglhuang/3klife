/**
 * QAssetLedger — Q 戰場資產的「引用計數＋作用域釋放」純邏輯（不依賴 cc）。
 *
 * 用途：小兵骨架、獨立馬骨架、武將骨架都會被多個單位共用；每次 acquire 記一個作用域（例如戰場 id 或單位 id），
 * 作用域結束時 releaseScope 一次歸還該作用域持有的所有引用，計數歸零的路徑才回傳給呼叫端去 decRef／從快取移除。
 *
 * 接線端（QBundleLoader，尚未接）應：loadSkeleton 成功後 acquire(path, scope)；
 * 呼叫 release/releaseScope 後，把回傳的「已歸零路徑」交給 cc 端 SkeletonData.decRef()。
 * 不是 cc 物件本身，因此這裡只管字串路徑與計數，不碰 sp.SkeletonData。
 *
 * 規則：
 * - 同一作用域對同一路徑 acquire 多次 → 計數累加；release 要相同次數才算歸還。
 * - 不存在的 release 不丟例外、不讓計數變負數（回傳 'not_held'）。
 * - clearAll 清空全部持有（場景結束），回傳所有曾持有的路徑（供 decRef）。
 */

export type ReleaseOutcome = 'released_last' | 'still_held' | 'not_held';

export class QAssetLedger {
  /** path → scope → count */
  private byPath = new Map<string, Map<string, number>>();

  /** 回傳 true 表示這是該路徑第一次被任何作用域持有（呼叫端可在此時真正載入）。 */
  acquire(path: string, scope: string): boolean {
    if (!path) return false;
    let scopes = this.byPath.get(path);
    const first = !scopes || scopes.size === 0;
    if (!scopes) { scopes = new Map(); this.byPath.set(path, scopes); }
    scopes.set(scope, (scopes.get(scope) ?? 0) + 1);
    return first;
  }

  /** 歸還作用域對某路徑的一次引用。 */
  release(path: string, scope: string): ReleaseOutcome {
    const scopes = this.byPath.get(path);
    const n = scopes?.get(scope);
    if (!scopes || !n) return 'not_held';
    if (n > 1) { scopes.set(scope, n - 1); return 'still_held'; }
    scopes.delete(scope);
    if (scopes.size === 0) { this.byPath.delete(path); return 'released_last'; }
    return 'still_held';
  }

  /** 歸還作用域持有的全部引用；回傳因此計數歸零（可卸載）的路徑，已排序以利日誌比對。 */
  releaseScope(scope: string): string[] {
    const freed: string[] = [];
    for (const [path, scopes] of [...this.byPath.entries()]) {
      if (!scopes.has(scope)) continue;
      scopes.delete(scope);
      if (scopes.size === 0) { this.byPath.delete(path); freed.push(path); }
    }
    return freed.sort();
  }

  /** 全部清空（場景結束）；回傳清空前持有的路徑。 */
  clearAll(): string[] {
    const paths = [...this.byPath.keys()].sort();
    this.byPath.clear();
    return paths;
  }

  /** 某路徑目前的總引用數（所有作用域加總）。 */
  count(path: string): number {
    const scopes = this.byPath.get(path);
    if (!scopes) return 0;
    let total = 0;
    for (const n of scopes.values()) total += n;
    return total;
  }

  /** 目前仍持有至少一個引用的路徑數。 */
  size(): number {
    return this.byPath.size;
  }
}
