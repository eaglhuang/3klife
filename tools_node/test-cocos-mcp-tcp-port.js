// 驗證 Cocos MCP TCP bridge 的 port 決定規則（環境變數未設／數字／off／--build）
const assert = require('assert');
const path = require('path');
const { resolveTcpBridgeSettings, DEFAULT_TCP_PORT } = require(path.join(
  __dirname, '..', 'extensions', 'cocosMCP', 'dist', 'Editor', 'config', 'resolveTcpBridgeSettings.js'
));

const editorArgv = ['Cocos.exe'];
const buildArgv = ['CocosCreator.exe', '--project', 'x', '--build', 'platform=web-desktop'];

// 1. 未設環境變數 → 預設 6400，啟動
let s = resolveTcpBridgeSettings({}, editorArgv);
assert.deepStrictEqual([s.enabled, s.port, s.reason], [true, 6400, 'default']);
assert.strictEqual(DEFAULT_TCP_PORT, 6400);

// 2. 數字 → 使用該 port
s = resolveTcpBridgeSettings({ COCOS_MCP_TCP_PORT: '6410' }, editorArgv);
assert.deepStrictEqual([s.enabled, s.port, s.reason], [true, 6410, 'env-port']);

// 2b. 無效值 → 退回 6400 並給 warning
s = resolveTcpBridgeSettings({ COCOS_MCP_TCP_PORT: 'abc' }, editorArgv);
assert.deepStrictEqual([s.enabled, s.port, s.reason], [true, 6400, 'env-invalid']);
assert.ok(s.warning && s.warning.includes('abc'));

// 3. off → 不啟動（大小寫不敏感）
s = resolveTcpBridgeSettings({ COCOS_MCP_TCP_PORT: 'off' }, editorArgv);
assert.deepStrictEqual([s.enabled, s.reason], [false, 'env-off']);
s = resolveTcpBridgeSettings({ COCOS_MCP_TCP_PORT: 'OFF' }, editorArgv);
assert.strictEqual(s.enabled, false);

// 4. --build 命令列模式 → 不啟動
s = resolveTcpBridgeSettings({}, buildArgv);
assert.deepStrictEqual([s.enabled, s.reason], [false, 'build-mode']);

console.log('test-cocos-mcp-tcp-port: all assertions passed');
