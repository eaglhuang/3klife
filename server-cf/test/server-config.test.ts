/**
 * 伺服器讀配表包（PROG-2-12523）：依命令紀錄的 configVer 從 R2 讀 config/<ver>/server-config.json。
 * 內容雜湊對不上版本（被改過或放錯）就當沒有；沒有的版本回 null；讀過的版本在同一個 Worker 內快取。
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearServerConfigCache, loadServerConfig } from '../src/config/ServerConfig';
import { configVerOf, serverConfigObjectKey, SERVER_CONFIG_BUNDLE_VERSION, type ServerConfigBundle } from '../../assets/scripts/shared/api/ServerConfigBundle';
import { normalizeRewardConfig } from '../../assets/scripts/shared/reward/RewardConfig';

function bundle(amount: number): ServerConfigBundle {
    return {
        v: SERVER_CONFIG_BUNDLE_VERSION,
        reward: normalizeRewardConfig({ pools: [{ id: 'POOL_A', entries: [{ id: 'c', weight: 1, effect: { kind: 'currency', id: 'bronze', amount } }], sources: ['quest'] }], bundles: [] }),
    };
}

describe('loadServerConfig（PROG-2-12523）', () => {
    beforeEach(() => clearServerConfigCache());

    it('讀得到上傳過的版本，獎池內容正確', async () => {
        const b = bundle(7);
        const ver = configVerOf(b);
        await env.CONTENT.put(serverConfigObjectKey(ver), JSON.stringify(b));
        const got = await loadServerConfig(env, ver);
        expect(got?.reward.pools.map(p => p.id)).toEqual(['POOL_A']);
    });

    it('沒有的版本與 unknown 回 null', async () => {
        expect(await loadServerConfig(env, 'cfg1-ffffffffffffffff')).toBeNull();
        expect(await loadServerConfig(env, 'unknown')).toBeNull();
    });

    it('內容被改過（雜湊對不上版本）回 null', async () => {
        const ver = configVerOf(bundle(7));
        await env.CONTENT.put(serverConfigObjectKey(ver), JSON.stringify(bundle(8)));
        expect(await loadServerConfig(env, ver)).toBeNull();
    });

    it('讀過的版本快取：R2 物件被刪也照樣回得到', async () => {
        const b = bundle(9);
        const ver = configVerOf(b);
        await env.CONTENT.put(serverConfigObjectKey(ver), JSON.stringify(b));
        expect(await loadServerConfig(env, ver)).not.toBeNull();
        await env.CONTENT.delete(serverConfigObjectKey(ver));
        expect(await loadServerConfig(env, ver)).not.toBeNull();
    });
});
