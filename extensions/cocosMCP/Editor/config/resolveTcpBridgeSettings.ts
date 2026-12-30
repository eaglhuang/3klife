/**
 * 決定 TCP bridge 要不要啟動、用哪個 port。
 *
 * 規則：
 * 1. 環境變數 COCOS_MCP_TCP_PORT = "off" → 完全不啟動。
 * 2. 命令列帶 --build（CocosCreator --build 打包模式）→ 完全不啟動。
 * 3. 環境變數未設 → 使用預設 6400。
 * 4. 環境變數是 1～65535 的數字 → 使用該 port。
 * 5. 其他無效值 → 退回預設 6400，並回傳 warning 字串供呼叫端只記一行。
 */
export const DEFAULT_TCP_PORT = 6400;

export interface TcpBridgeSettings {
    enabled: boolean;
    port: number;
    reason: 'env-off' | 'build-mode' | 'default' | 'env-port' | 'env-invalid';
    warning?: string;
}

export function resolveTcpBridgeSettings(
    env: { [key: string]: string | undefined },
    argv: string[]
): TcpBridgeSettings {
    const raw = (env.COCOS_MCP_TCP_PORT ?? '').trim();

    if (raw.toLowerCase() === 'off') {
        return { enabled: false, port: DEFAULT_TCP_PORT, reason: 'env-off' };
    }

    if (argv.includes('--build')) {
        return { enabled: false, port: DEFAULT_TCP_PORT, reason: 'build-mode' };
    }

    if (raw === '') {
        return { enabled: true, port: DEFAULT_TCP_PORT, reason: 'default' };
    }

    if (/^\d+$/.test(raw)) {
        const port = Number(raw);
        if (port >= 1 && port <= 65535) {
            return { enabled: true, port, reason: 'env-port' };
        }
    }

    return {
        enabled: true,
        port: DEFAULT_TCP_PORT,
        reason: 'env-invalid',
        warning: `[cocos-mcp] COCOS_MCP_TCP_PORT="${raw}" 不是有效 port，改用預設 ${DEFAULT_TCP_PORT}`,
    };
}
