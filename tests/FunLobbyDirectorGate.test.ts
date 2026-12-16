/**
 * FunLobbyDirectorGate.test.ts — 大廳有面板開著時，武將登場小劇場延後、關掉後補播（PROG-2-12383）
 *
 * 導播會連到 cc 畫面元件，這裡轉譯原始碼、依賴給空殼，只驗排程閘門。
 */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { assert, TestSuite } from './TestRunner';

interface Director {
    startFunLobbyDirector: (host: unknown, isBlocked?: () => boolean) => () => void;
    runFunLobbyTick: () => Promise<void>;
}

function loadDirector(calls: { lines: number }): Director {
    const file = path.resolve(__dirname, '../assets/scripts/ui/fun/FunLobbyDirector.ts');
    const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const shell: unknown = new Proxy(function stub() { /* 空殼 */ }, {
        get: (_t, key) => {
            if (key === 'then') return undefined;
            if (key === 'getStageLines') return () => null;
            if (key === 'loadJson') return async () => { calls.lines += 1; return null; };
            if (key === Symbol.toPrimitive) return () => '';
            return shell;
        },
        apply: () => shell,
    });
    const mod = { exports: {} as Record<string, unknown> };
    new Function('require', 'module', 'exports', js)(() => shell, mod, mod.exports);
    return mod.exports as unknown as Director;
}

export function createFunLobbyDirectorGateSuite(): TestSuite {
    const suite = new TestSuite('FunLobbyDirectorGate');

    suite.test('轉蛋開著不播；關掉後才播', async () => {
        const calls = { lines: 0 };
        const director = loadDirector(calls);
        let open = true;
        const stop = director.startFunLobbyDirector({ isValid: true, name: 'LobbyScene' }, () => open);
        try {
            await director.runFunLobbyTick();
            assert.equals(0, calls.lines);
            open = false;
            await director.runFunLobbyTick();
            assert.equals(1, calls.lines);
        } finally {
            stop();
        }
    });

    return suite;
}
