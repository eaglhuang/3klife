/**
 * Worker 主模組匯出（PROG-2-12496）：workerd 載入主模組時，每個具名匯出都必須是函式（含 DO 類別）或 handler 物件，
 * 匯出字串常數會讓 Worker 整個起不來（本機 wrangler dev 與正式部署都會失敗；deploy --dry-run 只打包抓不到）。
 */
import { describe, expect, it } from 'vitest';
import * as workerModule from '../src/worker';

describe('Worker 主模組匯出', () => {
    it('每個匯出都是 workerd 接受的型別（函式、類別或含 fetch／scheduled 的物件）', () => {
        const bad: string[] = [];
        for (const [name, value] of Object.entries(workerModule)) {
            if (typeof value === 'function') continue;
            if (value !== null && typeof value === 'object' && ('fetch' in value || 'scheduled' in value)) continue;
            bad.push(`${name}: ${typeof value}`);
        }
        expect(bad).toEqual([]);
    });

    it('PlayerAuthority 類別從主模組匯出（wrangler.toml 的 DO 綁定要找得到）', () => {
        expect(typeof (workerModule as Record<string, unknown>).PlayerAuthority).toBe('function');
    });
});
