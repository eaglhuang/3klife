/**
 * LifePurse — 武將的私房錢（economy.personalGold，本來就會存檔）。純邏輯，不依賴 cc。
 *
 * 每個場景自己建一個，把讀寫經濟資料的方法交進來。
 *
 * 注意：第一次季度發薪之前，經濟資料還沒建立（read 回 null）。
 * 這時若由這裡先建立，府庫會少掉開局的錢，所以工錢先記在 pending，等資料出現再入帳。
 * pending 只在記憶體；離開場景時經濟資料仍未建立，這筆錢就會消失。
 */
import type { EconomySaveSlice } from '../../shared-base/SharedBaseTypes';

export interface LifePursePort {
    /** 目前的經濟資料；尚未建立回 null */
    readonly read: () => EconomySaveSlice | null;
    readonly commit: (next: EconomySaveSlice) => void;
}

export type LifePurseEarn = 'paid' | 'pending' | 'rejected';

const whole = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

export class LifePurse {
    private readonly waiting = new Map<string, number>();

    public constructor(private readonly port: LifePursePort) {}

    /** 現在能花的錢（不含 pending） */
    public balance(generalId: string): number {
        this.flush();
        return this.held(this.port.read(), generalId);
    }

    /** 已賺到、還沒入帳的錢 */
    public pending(generalId: string): number {
        return this.waiting.get(generalId) ?? 0;
    }

    /** 只給結算程式用 */
    public earn(generalId: string, amount: number): LifePurseEarn {
        const gold = whole(amount);
        if (!generalId || gold <= 0) return 'rejected';
        this.waiting.set(generalId, this.pending(generalId) + gold);
        return this.flush() ? 'paid' : 'pending';
    }

    /** 花錢；不夠就回 false，一毛都不扣 */
    public spend(generalId: string, amount: number): boolean {
        const gold = whole(amount);
        if (!generalId || gold <= 0) return false;
        this.flush();
        const now = this.port.read();
        if (!now || this.held(now, generalId) < gold) return false;
        this.write(now, { [generalId]: this.held(now, generalId) - gold });
        return true;
    }

    /** 把等著入帳的工錢記進去；經濟資料還沒建立就回 false，錢繼續留著 */
    public flush(): boolean {
        const now = this.port.read();
        if (!now) return false;
        if (this.waiting.size === 0) return true;
        const changed: Record<string, number> = {};
        this.waiting.forEach((gold, id) => { changed[id] = this.held(now, id) + gold; });
        this.write(now, changed);
        this.waiting.clear();
        return true;
    }

    private held(slice: EconomySaveSlice | null, generalId: string): number {
        return whole(slice?.personalGold[generalId] ?? 0);
    }

    private write(now: EconomySaveSlice, changed: Record<string, number>): void {
        this.port.commit({ ...now, personalGold: { ...now.personalGold, ...changed } });
    }
}
