/**
 * 伺服器讀配表包（PROG-2-12523）：依命令紀錄的 configVer 從 R2 讀 config/<ver>/server-config.json。
 * 內容雜湊對不上版本就當沒有（回 null，該命令不重演、只套上限）；讀過的版本在同一個 Worker 內快取，配表發布後不會改。
 */
import { parseServerConfigBundle, serverConfigObjectKey, type ServerConfigBundle } from '../../../assets/scripts/shared/api/ServerConfigBundle';

const cache = new Map<string, ServerConfigBundle>();
const CONFIG_VER_RE = /^cfg1-[0-9a-f]{16}$/;

export async function loadServerConfig(env: { CONTENT: R2Bucket }, configVer: string): Promise<ServerConfigBundle | null> {
    if (!CONFIG_VER_RE.test(configVer)) return null;
    const hit = cache.get(configVer);
    if (hit) return hit;
    const obj = await env.CONTENT.get(serverConfigObjectKey(configVer));
    if (!obj) return null;
    const bundle = parseServerConfigBundle(await obj.text(), configVer);
    if (bundle) cache.set(configVer, bundle);
    return bundle;
}

/** 測試用：清快取 */
export function clearServerConfigCache(): void {
    cache.clear();
}
