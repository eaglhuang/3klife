// 守門：assets/scripts 每個檔案用到的識別字若沒宣告也沒 import，就失敗（TS2304／TS2552）。
// 用法：node tools_node/check-undeclared-names.js [tsconfigPath]
// 範圍由 tsconfig.cc-check.json 決定（涵蓋 assets/scripts/**/*.ts 全部檔案）。
const path = require('path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const cfgPath = path.resolve(root, process.argv[2] || 'tsconfig.cc-check.json');
const cfgFile = ts.readConfigFile(cfgPath, ts.sys.readFile);
if (cfgFile.error) { console.error('讀 tsconfig 失敗'); process.exit(2); }
const parsed = ts.parseJsonConfigFileContent(cfgFile.config, ts.sys, path.dirname(cfgPath));
const program = ts.createProgram(parsed.fileNames, parsed.options);
const CODES = new Set([2304, 2552]);
const hits = [];
for (const sf of program.getSourceFiles()) {
  if (!sf.fileName.replace(/\\/g, '/').includes('/assets/scripts/')) continue;
  for (const d of program.getSemanticDiagnostics(sf)) {
    if (CODES.has(d.code)) {
      const { line, character } = sf.getLineAndCharacterOfPosition(d.start || 0);
      hits.push(`${path.relative(root, sf.fileName).replace(/\\/g, '/')}(${line + 1},${character + 1}): TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
    }
  }
}
if (hits.length) {
  console.log(hits.join('\n'));
  console.log(`FAIL：未宣告的識別字 ${hits.length} 處`);
  process.exit(1);
}
console.log('OK：assets/scripts 沒有未宣告的識別字（TS2304／TS2552）');
