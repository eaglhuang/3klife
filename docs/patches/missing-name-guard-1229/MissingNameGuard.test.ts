/**
 * 沒 import 就拿來用：執行到那一行才會炸（大廳空白、點大街進不去就是這種）。
 * 用 TypeScript 編譯器掃整個 assets/scripts，只挑「找不到名稱」，不必執行、不靠假引擎，每一行都看得到。
 */
import * as ts from 'typescript';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const CANNOT_FIND_NAME = new Set([2304, 2552, 2662, 2663, 18004]);

export function missingNames(root: string): { hits: string[]; files: string[] } {
    const config = ts.getParsedCommandLineOfConfigFile(path.join(root, 'tsconfig.test.json'), {},
        { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined })!;
    const all = ts.sys.readDirectory(path.join(root, 'assets/scripts'), ['.ts']);
    const program = ts.createProgram([...new Set([...config.fileNames, ...all])], { ...config.options, noEmit: true });
    const hits: string[] = [];
    for (const file of program.getSourceFiles()) {
        if (!file.fileName.includes('/assets/scripts/')) continue;
        for (const d of program.getSemanticDiagnostics(file)) {
            if (!CANNOT_FIND_NAME.has(d.code)) continue;
            const line = file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1;
            hits.push(`${path.relative(root, file.fileName)}:${line} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
        }
    }
    return { hits, files: all };
}

export function createMissingNameGuardSuite(): TestSuite {
    const suite = new TestSuite('MissingNameGuard (沒 import 就用)');
    suite.test('assets/scripts 沒有找不到的名稱（含學府全部檔案）', () => {
        const r = missingNames(path.resolve(__dirname, '..'));
        assert.equals(true, r.files.filter((f) => path.basename(f).startsWith('Academy')).length > 100, '有掃到學府檔案');
        assert.equals('', r.hits.join('\n').slice(0, 900), '找不到的名稱');
    });
    return suite;
}
