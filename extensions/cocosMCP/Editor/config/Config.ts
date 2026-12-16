import { resolveTcpBridgeSettings } from './resolveTcpBridgeSettings';

const tcpSettings = resolveTcpBridgeSettings(process.env, process.argv);
if (tcpSettings.warning) {
    console.warn(tcpSettings.warning);
}

export class Config {
    // TCP服务器配置
    // port 可由環境變數 COCOS_MCP_TCP_PORT 覆寫；設為 off 或 --build 模式時不啟動 bridge
    public static readonly TCP_HOST = 'localhost';
    public static readonly TCP_ENABLED: boolean = tcpSettings.enabled;
    public static readonly TCP_PORT: number = tcpSettings.port;  // 預設 6400，與 Unity MCP 相同端口

    // Logging settings
    public static readonly LOG_LEVEL: string = 'info';
    public static readonly LOG_FORMAT: string = '[%s] %s';
}
