"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Config = void 0;
const resolveTcpBridgeSettings_1 = require("./resolveTcpBridgeSettings");
const tcpSettings = (0, resolveTcpBridgeSettings_1.resolveTcpBridgeSettings)(process.env, process.argv);
if (tcpSettings.warning) {
    console.warn(tcpSettings.warning);
}
class Config {
}
exports.Config = Config;
// TCP服务器配置
// port 可由環境變數 COCOS_MCP_TCP_PORT 覆寫；設為 off 或 --build 模式時不啟動 bridge
Config.TCP_HOST = 'localhost';
Config.TCP_ENABLED = tcpSettings.enabled;
Config.TCP_PORT = tcpSettings.port; // 預設 6400，與 Unity MCP 相同端口
// Logging settings
Config.LOG_LEVEL = 'info';
Config.LOG_FORMAT = '[%s] %s';
