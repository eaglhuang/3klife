const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
process.env.TS_NODE_PROJECT = path.resolve(__dirname, '../tsconfig.test.json');
require('ts-node/register/transpile-only');
const source = require('../assets/scripts/core/systems/BattleRoster');
const root = path.resolve(__dirname, '..');
function loadBuiltModule(bundlePath) {
    const definitions = new Map();
    const modules = new Map();
    const context = vm.createContext({
        System: { register(name, dependencies, factory) {
            if (Array.isArray(name)) {
                dependencies(() => {}, { meta: {} }).execute();
            } else definitions.set(name, { dependencies, factory });
        } },
    });
    const helpers = path.resolve(path.dirname(bundlePath), '../../src/chunks/bundle.js');
    for (const file of [helpers, bundlePath]) {
        vm.runInContext(fs.readFileSync(file, 'utf8'), context, { timeout: 10000 });
    }
    function load(name) {
        if (name === 'cc') return { cclegacy: { _RF: { push() {}, pop() {} } } };
        if (modules.has(name)) return modules.get(name);
        const definition = definitions.get(name);
        assert.ok(definition, `Missing built module: ${name}`);
        const exports = {};
        modules.set(name, exports);
        const declaration = definition.factory((key, value) => {
            if (typeof key === 'string') exports[key] = value;
            else Object.assign(exports, key);
            return value;
        });
        definition.dependencies.forEach((dependency, index) => {
            const resolved = dependency.startsWith('./') ? `chunks:///_virtual/${dependency.slice(2)}` : dependency;
            declaration.setters[index](load(resolved));
        });
        declaration.execute();
        return exports;
    }
    return load('chunks:///_virtual/BattleRoster.ts');
}


function cases(label,getApi,options={}){
 // 槽位數依智力（PROG-2-0532／0536）：90 以上才有 4 槽，沒給智力只剩 1 槽
 const make=learnedTactics=>({id:'graduate',name:'Graduate',faction:'player',hp:100,str:40,int:90,lea:40,learnedTactics});
 // 玩家方一律補一招通用計謀，排最後、不佔槽位上限；敵方不補（PROG-2-10107，bec30b1a3）
 const COMMON='tactic-insp-haste';
 const ids=config=>config.tacticSlots.map(x=>x.tacticId).join(',');
 test(`${label}: empty learned list creates no phantom slot`,options,()=>{
  assert.equal(getApi().buildBattleConfig(make([]),'enemy').tacticSlots.length,0);
  assert.equal(ids(getApi().buildBattleConfig(make([]),'player')),COMMON);
 });
 test(`${label}: learned tactics deduplicate while preserving order and cap`,options,()=>{
  const general=make(['one','one','two','three','four','five']);
  const result=getApi().buildBattleConfig(general,'player');
  assert.equal(ids(result),`one,two,three,four,${COMMON}`);
  assert.equal(ids(getApi().buildBattleConfig(general,'enemy')),'one,two,three,four');
  assert.equal(general.learnedTactics.length,6);
 });
 test(`${label}: explicit slots retain existing precedence`,options,()=>{
  const general={...make(['learned']),tacticSlots:[{slotId:'explicit',tacticId:'equipped',source:'learned'}]};
  const result=getApi().buildBattleConfig(general,'player');
  assert.equal(result.tacticSlots[0].tacticId,'equipped');
 });
}
cases('TypeScript source',()=>source);
const bundle=process.env.COCOS_FACTOR_BUNDLE || path.join(root,'build/web-desktop/assets/main/index.js');
let compiled;
cases('Actual Cocos Web bundle',()=>compiled || (compiled=loadBuiltModule(bundle)),fs.existsSync(bundle)?{}:{skip:'Build Web first; compiled checks have not run.'});
