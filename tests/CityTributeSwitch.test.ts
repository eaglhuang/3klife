/**
 * cityTribute 正式開關（V66Switches）：預設關；網址 ?cityTribute=1 開、=0 關，網址優先於預設；
 * 全專案讀這個旗標只能走 cityTributeFlagged（靜態檢查守住，不准直接讀網址字串）。
 */
import fs from 'fs';
import path from 'path';
import { cityTributeFlagged } from '../assets/scripts/core/systems/CityTribute';
import { setV66Switch, V66_DEFAULTS, v66On } from '../assets/scripts/core/systems/V66Switches';
import { assert, TestSuite } from './TestRunner';

const ALLOWED = new Set(['CityTribute.ts', 'V66Switches.ts']);

/** 掃 assets/scripts：非註解行不得直接讀 cityTribute 網址參數（?cityTribute=、get('cityTribute') 之類），只能走 cityTributeFlagged／v66On */
function directReadsOutside(dir: string, out: string[] = []): string[] {
    for (const name of fs.readdirSync(dir)) {
        const abs = path.join(dir, name);
        if (fs.statSync(abs).isDirectory()) { directReadsOutside(abs, out); continue; }
        if (!name.endsWith('.ts') || ALLOWED.has(name)) continue;
        fs.readFileSync(abs, 'utf8').split('\n').forEach((line, i) => {
            const code = line.trim();
            if (code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')) return;
            if (/cityTribute=|[(,]\s*['"`]cityTribute['"`]/.test(code)) out.push(`${abs}:${i + 1}`);
        });
    }
    return out;
}

export function createCityTributeSwitchSuite(): TestSuite {
    const suite = new TestSuite('CityTributeSwitch (cityTribute 正式開關)');

    suite.test('預設關：沒有網址參數時關；?cityTribute=1 開；?cityTribute=0 關（網址優先）', () => {
        setV66Switch('cityTribute', null);
        assert.equals(false, V66_DEFAULTS.cityTribute, '正式預設關');
        assert.equals(false, cityTributeFlagged(''), '沒網址＝關');
        assert.equals(true, cityTributeFlagged('?cityTribute=1'), '=1 開');
        assert.equals(true, cityTributeFlagged('?x=1&cityTribute=1'), '多參數中的 =1 開');
        assert.equals(false, cityTributeFlagged('?cityTribute=0'), '=0 關');
        assert.equals(false, cityTributeFlagged('?cityTribute=10'), '不是 1 也不是 0 的值不算開');
    });

    suite.test('正式開關打開（覆寫）＝與網址 ?cityTribute=1 的結果相同；還原後回到預設', () => {
        setV66Switch('cityTribute', true);
        try {
            assert.equals(true, cityTributeFlagged(''), '正式開關開＝開');
            assert.equals(cityTributeFlagged('?cityTribute=1'), cityTributeFlagged(''), '與網址打開相同');
        } finally { setV66Switch('cityTribute', null); }
        assert.equals(false, cityTributeFlagged(''), '還原後關');
    });

    suite.test('與其他 v66 開關的語意不變：網址 =0 關、=1 開，預設仍是關', () => {
        assert.equals(false, v66On('rumorHold', '?rumorHold=0'), '=0 等同關');
        assert.equals(true, v66On('rumorHold', '?rumorHold=1'), '=1 仍開');
        assert.equals(false, v66On('rumorHold', ''), '預設關');
    });

    suite.test('靜態守住：assets/scripts 內（非註解）沒有直接讀 cityTribute 網址或鍵名的地方，都走 cityTributeFlagged', () => {
        const root = path.resolve(__dirname, '../assets/scripts');
        const hits = directReadsOutside(root);
        assert.equals(0, hits.length, `直接讀取處：${hits.join(', ')}`);
    });

    return suite;
}
