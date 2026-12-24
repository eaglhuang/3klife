/**
 * CccDecoratorPlacement.test.ts - every @ccclass must sit on a class declaration.
 * Anything else in between (for example an inserted function) breaks the Cocos build.
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

function scripts(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return scripts(full);
        return entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') ? [full] : [];
    });
}

/** Line numbers (1-based) of @ccclass decorators not followed by a class. */
function misplacedCcclass(source: string): number[] {
    // Blank out comments but keep line numbers.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/^\s*\/\/.*$/gm, '');
    const out: number[] = [];
    const decorator = /^[ \t]*@ccclass\b/gm;
    for (let match = decorator.exec(code); match; match = decorator.exec(code)) {
        let rest = code.slice(match.index).trimStart();
        // Skip this and any further decorators, with up to two levels of parentheses.
        const one = /^@[\w.]+(\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?\s*/;
        while (one.test(rest)) rest = rest.replace(one, '');
        if (!/^(export\s+)?(default\s+)?(abstract\s+)?class\b/.test(rest)) {
            out.push(code.slice(0, match.index).split('\n').length);
        }
    }
    return out;
}

export function createCccDecoratorPlacementSuite(): TestSuite {
    const suite = new TestSuite('CccDecoratorPlacement');

    suite.test('the scan flags a decorator detached from its class', () => {
        assert.lengthEquals(0, misplacedCcclass("@ccclass('A')\n// note\n@menu('x(1)')\n/** doc */\nexport class A {}\n"));
        assert.equals(1, misplacedCcclass("@ccclass('A')\n/** doc */\nexport function f() {}\nexport class A {}\n")[0]);
    });

    suite.test('every @ccclass in assets/scripts is followed by a class', () => {
        const root = path.join(__dirname, '..', 'assets', 'scripts');
        const bad = scripts(root).flatMap((file) =>
            misplacedCcclass(fs.readFileSync(file, 'utf8')).map((line) => `${path.relative(root, file)}:${line}`));
        assert.equals('', bad.join(', '));
    });

    return suite;
}
