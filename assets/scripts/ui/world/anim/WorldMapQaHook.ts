/**
 * WorldMapQaHook — 天下大地圖動畫的 QA 掛鉤（7456 console 手動送入 AnimJob 看動畫）。
 *
 * 模組載入時（WorldMapPanel.ts）註冊到 globalThis.__worldMapQa：
 *   __worldMapQa.open()            開啟大地圖（Canvas 上沒有面板就建立）
 *   __worldMapQa.close()           關閉
 *   __worldMapQa.sample('army' | 'duel' | 'flag')   送一件樣本動畫並回傳該 job
 *   __worldMapQa.play(job)         送任一 AnimJob（會先開啟面板）
 *
 * 本檔不 import 面板，避免循環依賴；面板由 mount 函式傳入。
 */
import type { AnimJob, AnimKind } from './WorldMapContracts';

export interface WorldMapQaTarget {
    open(): void;
    close(): void;
    play(job: AnimJob): boolean;
}

/** 樣本動畫（座標 0..1；顏色為暫定勢力色）。 */
export function makeSampleJob(kind: AnimKind): AnimJob {
    switch (kind) {
        case 'army':
            return {
                id: 'qa_army',
                kind: 'army',
                durationSec: 4,
                path: [
                    { x: 0.3, y: 0.45 },
                    { x: 0.42, y: 0.42 },
                    { x: 0.55, y: 0.4 },
                ],
                colorHex: '#c0392b',
                count: 6,
            };
        case 'duel':
            return {
                id: 'qa_duel',
                kind: 'duel',
                durationSec: 2.4,
                path: [{ x: 0.5, y: 0.4 }],
                colorHex: '#c0392b',
                fromColorHex: '#2e86c1',
                rulerA: 'qa_ruler_a',
                rulerB: 'qa_ruler_b',
            };
        case 'flag':
            return {
                id: 'qa_flag',
                kind: 'flag',
                durationSec: 1.6,
                path: [{ x: 0.55, y: 0.36 }],
                colorHex: '#c0392b',
                fromColorHex: '#2e86c1',
                cityId: 'qa_city',
            };
        case 'frontier':
            return {
                id: 'qa_frontier',
                kind: 'frontier',
                durationSec: 4,
                path: [
                    { x: 0.5, y: 0.04 },
                    { x: 0.52, y: 0.2 },
                    { x: 0.55, y: 0.36 },
                ],
                colorHex: '#7a3b2e',
                frontier: { tribeId: 'xiongnu', act: 'invade' },
            };
    }
}

type QaGlobal = {
    __worldMapQa?: {
        open(): boolean;
        close(): boolean;
        sample(kind: AnimKind): AnimJob;
        play(job: AnimJob): boolean;
    };
};

/** 註冊 QA 掛鉤；mount 回傳面板（沒有就回 null）。重複呼叫會覆蓋舊的註冊。 */
export function installWorldMapQaHook(mount: () => WorldMapQaTarget | null): void {
    const g = globalThis as unknown as QaGlobal;
    if (typeof g !== 'object' || g === null) return;
    g.__worldMapQa = {
        open(): boolean {
            const t = mount();
            if (!t) return false;
            t.open();
            return true;
        },
        close(): boolean {
            const t = mount();
            if (!t) return false;
            t.close();
            return true;
        },
        sample(kind: AnimKind): AnimJob {
            const job = makeSampleJob(kind);
            this.play(job);
            return job;
        },
        play(job: AnimJob): boolean {
            const t = mount();
            if (!t) return false;
            t.open();
            return t.play(job);
        },
    };
}
