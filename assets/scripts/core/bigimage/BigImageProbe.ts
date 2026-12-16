// @spec-source → 場景大圖共用載入器；PROG-2-12215
/**
 * BigImageProbe — 記憶體實測開發旗標（只有預覽模式且網址帶 ?lifeProto 才啟用）。
 *
 * 用法（7456 預覽）：網址加 ?lifeProto=street&open=bigimage[&imgs=路徑1,路徑2,...][&rounds=20]
 * 或在 console 呼叫 window.__bigImageProbe(['life/scenes/edu_academy', ...], 20)。
 * 連續進出（acquire → 等載完 → 0.3 秒 → release）N 個場景大圖，每輪 console.log 一行：
 *   [BigImageProbe] i=7 path=... entries=2 bytes=33.6MB hits=.. misses=.. evictions=.. heap=123MB
 * 結束後 window.__bigImageLog 有完整陣列。bytes 與 entries 不應隨輪數上漲。
 */
import { PREVIEW } from 'cc/env';
import { bigImageProbeEnabled } from './BigImageDevFlag';
import { getBigImageCache } from './BigImageLoaderCc';

const DEFAULT_IMGS = [
    'life/scenes/edu_academy', 'life/scenes/edu_chess', 'life/scenes/edu_music', 'life/scenes/edu_tutor',
    'life/scenes/gov_dais', 'life/scenes/gov_hall', 'life/scenes/gov_library', 'life/scenes/gov_office',
];

export interface BigImageProbeRow { i: number; path: string; entries: number; bytes: number; hits: number; misses: number; evictions: number; heapMB: number | null }

export async function runBigImageProbe(paths: string[] = DEFAULT_IMGS, rounds = 20): Promise<BigImageProbeRow[]> {
    const cache = getBigImageCache();
    const rows: BigImageProbeRow[] = [];
    for (let i = 0; i < rounds; i++) {
        const path = paths[i % paths.length];
        await new Promise<void>((resolve) => {
            const h = cache.acquire(path, { onFull: () => setTimeout(() => { h.release(); resolve(); }, 300), onError: () => { h.release(); resolve(); } });
        });
        const s = cache.stats();
        const perf = (typeof performance !== 'undefined' ? (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory : undefined);
        const row: BigImageProbeRow = { i, path, entries: s.entries, bytes: s.bytes, hits: s.hits, misses: s.misses, evictions: s.evictions, heapMB: perf ? Math.round(perf.usedJSHeapSize / 1048576) : null };
        rows.push(row);
        console.warn(`[BigImageProbe] i=${i} path=${path} entries=${s.entries} bytes=${(s.bytes / 1048576).toFixed(1)}MB hits=${s.hits} misses=${s.misses} evictions=${s.evictions} heap=${row.heapMB ?? 'n/a'}MB`);
    }
    (globalThis as unknown as { __bigImageLog?: BigImageProbeRow[] }).__bigImageLog = rows;
    return rows;
}

/** 由 LifeDevOpen 呼叫：回傳 ?open=bigimage 的啟動函式（未啟用時回傳 null）。 */
export function installBigImageProbe(): (() => boolean) | null {
    const search = typeof location !== 'undefined' ? location.search : '';
    if (!bigImageProbeEnabled(PREVIEW, search)) return null;
    (globalThis as unknown as { __bigImageProbe?: typeof runBigImageProbe }).__bigImageProbe = runBigImageProbe;
    return () => {
        const q = new URLSearchParams(search);
        const imgs = q.get('imgs');
        void runBigImageProbe(imgs ? imgs.split(',') : DEFAULT_IMGS, Number(q.get('rounds')) || 20);
        return true;
    };
}
