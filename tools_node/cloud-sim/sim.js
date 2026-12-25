// 啟動器：套用和單元測試相同的 cc 替身與路徑設定，再跑 run.ts（模擬用，不改遊戲）
const path = require('path');
const root = path.join(__dirname, '..', '..');
process.chdir(root);
process.env.TS_NODE_TRANSPILE_ONLY = 'true';
process.env.TS_NODE_PROJECT = path.join(root, 'tsconfig.test.json');
require('ts-node/register');
require(path.join(root, 'tests', 'register-cc-test-stub.js'));
require(path.join(root, 'tests', 'register-tsconfig-test-paths.js'));
const alt = process.argv.indexOf('--script');
require(alt > 0 ? path.resolve(process.argv[alt + 1]) : path.join(__dirname, 'run.ts'));
