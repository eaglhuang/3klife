/**
 * LifePurse — 武將的私房錢（economy.personalGold，本來就會存檔）。純邏輯，不依賴 cc。
 *
 * 每個場景自己建一個，把讀寫經濟資料的方法交進來。
 *
 * 注意：第一次季度發薪之前，經濟資料還沒建立（read 回 null）。
 * 這時若由這裡先建立，府庫會少掉開局的錢，所以 ready 為 false 時一律不收也不付。
 */
import type { EconomySaveSlice } from '../../shared-base/SharedBaseTypes';

export interface LifePursePort {
    /** 目前的經濟資料；尚未建立回 null */
    readonly read: () => EconomySaveSlice | null;
    readonly commit: (next: EconomySaveSlice) => void;
}

const whole = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

export class LifePurse {
    public constructor(private readonly port: LifePursePort) {}

    /** 能不能進出帳；第一次發薪後才會是 true */
    public get ready(): boolean {
        return this.port.read() !== null;
    }

    public balance(generalId: string): number {
        return this.held(this.port.read(), generalId);
    }

    /** 只給結算程式用 */
    public earn(generalId: string, amount: number): boolean {
        return this.move(generalId, whole(amount), 1);
    }

    /** 花錢；不夠就回 false，一毛都不扣 */
    public spend(generalId: string, amount: number): boolean {
        return this.move(generalId, whole(amount), -1);
    }

    private move(generalId: string, gold: number, sign: 1 | -1): boolean {
        const now = this.port.read();
        if (!now || !generalId || gold <= 0) return false;
        const after = this.held(now, generalId) + sign * gold;
        if (after < 0) return false;
        this.port.commit({ ...now, personalGold: { ...now.personalGold, [generalId]: after } });
        return true;
    }

    private held(slice: EconomySaveSlice | null, generalId: string): number {
        return whole(slice?.personalGold[generalId] ?? 0);
    }
}
