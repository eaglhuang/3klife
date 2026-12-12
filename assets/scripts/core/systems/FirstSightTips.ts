/** 新鮮感提示（PROG-2-11601）：敵方新兵種／敵將招式第一次出場時跳一句白話提示；一生一次、純邏輯；不改任何戰場規則。 */
import tipsJson from '../../../resources/data/battle-first-sight-tips.json';
import type { OperationHint } from './FirstBattleOperationGuide';
import { firstSightStorage } from './BattleSettingsView';

export interface FirstSightTipDef { id: string; kind: 'troop' | 'skill'; ref: string; key: string; message: string }
export interface FirstSightConfig { autoDismissMs: number; tips: FirstSightTipDef[] }
export const FIRST_SIGHT_CONFIG: FirstSightConfig = tipsJson as unknown as FirstSightConfig;

/** 「已看過」清單的本機鍵（clientOwned 的提示偏好；儲存空間統一由 BattleSettingsView.firstSightStorage 取，與戰場設定同屬本機） */
export const FIRST_SIGHT_STORAGE_KEY = '3klife.firstSightSeen.v1';
export interface SightStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }

/** 讀「已看過」：缺值、壞資料一律當沒看過 */
export function loadFirstSightSeen(storage: SightStorage | null | undefined = defaultStorage()): string[] {
    try {
        const parsed: unknown = JSON.parse(storage?.getItem(FIRST_SIGHT_STORAGE_KEY) ?? '[]');
        return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch { return []; }
}
export function saveFirstSightSeen(ids: readonly string[], storage: SightStorage | null | undefined = defaultStorage()): void {
    try { storage?.setItem(FIRST_SIGHT_STORAGE_KEY, JSON.stringify([...ids])); } catch { /* 儲存不可用：只影響下次重複出現，不影響戰鬥 */ }
}
const defaultStorage = (): SightStorage | null => firstSightStorage();

export class FirstSightTips {
    private readonly _seen: Set<string>;
    private readonly _queue: FirstSightTipDef[] = [];
    private _current: FirstSightTipDef | null = null;
    private _muted = false;
    constructor(
        private readonly _tips: readonly FirstSightTipDef[] = FIRST_SIGHT_CONFIG.tips,
        seen: Iterable<string> = loadFirstSightSeen(),
        private readonly _persist: (ids: readonly string[]) => void = saveFirstSightSeen,
    ) { this._seen = new Set(seen); }

    /** 敵方部署了某兵種；回傳是否有新提示變成目前提示 */
    onEnemyTroop(type: string): boolean { return this._offer('troop', type); }
    /** 敵將放招；回傳是否有新提示變成目前提示 */
    onEnemySkill(skillId: string): boolean { return this._offer('skill', skillId); }

    /** 目前提示收掉（下一頁／上一頁／自動收起）；有排隊的就換上。回傳是否有變化 */
    dismiss(): boolean {
        if (!this._current) return false;
        this._current = null;
        this._promote();
        return true;
    }

    /** 跳過：目前提示收掉，本場不再出；沒顯示過的項目下次仍算第一次 */
    skipAll(): void { this._muted = true; this._current = null; this._queue.length = 0; }

    get current(): FirstSightTipDef | null { return this._current; }
    get pending(): number { return this._queue.length; }
    has(id: string): boolean { return this._seen.has(id); }

    get hint(): OperationHint | null {
        const tip = this._current;
        return tip ? { message: tip.message, key: tip.key, target: '' } : null;
    }

    private _offer(kind: FirstSightTipDef['kind'], ref: string): boolean {
        if (this._muted) return false;
        const tip = this._tips.find(t => t.kind === kind && t.ref === ref);
        if (!tip || this._seen.has(tip.id) || this._current === tip || this._queue.includes(tip)) return false;
        this._queue.push(tip);
        return this._promote();
    }

    /** 一顯示就算看過並寫入本機（一生一次） */
    private _promote(): boolean {
        if (this._current) return false;
        const next = this._queue.shift();
        if (!next) return false;
        this._current = next;
        this._seen.add(next.id);
        this._persist(Array.from(this._seen));
        return true;
    }
}
