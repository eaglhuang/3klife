/**
 * IterableSpreadGuard.test.ts — 禁止在 assets/scripts 展開 Set / Map / 迭代器（PROG-2-1080、PROG-2-10972）
 *
 * Cocos 打包用 Babel 寬鬆模式：`[...new Set(x)]` 會被轉成 `[].concat(new Set(x))`，
 * 得到「裝著一個 Set 的陣列」。Node 跑單元測試是原生語法所以抓不到，實機卻壞掉
 * （例：宿命轉蛋永遠 pool-too-small，新玩家抽不到第一位武將）。請改用 Array.from(...)。
 *
 * 兩層檢查：
 *   1. 文字比對：抓 `[...new Set(` / `[...map.values()]` 這類寫法（不需型別）。
 *   2. 型別感知（TypeScript compiler API）：抓「展開運算式的宣告型別是 Set/Map/迭代器」，
 *      涵蓋 `[...someSet]`、`[...someMap]`、`[...arr.entries()]`、`fn(...set)`、`Math.max(...set)`。
 *      陣列、Uint8Array 等類陣列不算（保守，避免誤報）。any 型別無法判定，不計入。
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as ts from 'typescript';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.join(__dirname, '../assets/scripts');
const PATTERN = /\.\.\.(new (Set|Map)\(|[A-Za-z_$][\w$.]*\.(values|keys|entries)\(\))/;

/** 展開後會被 Babel 寬鬆模式壞掉的迭代器型別名稱（以 symbol 名稱判定）。 */
const NON_ARRAY_ITERABLE_NAMES = new Set([
    'Set', 'Map', 'Iterable', 'Iterator', 'IterableIterator', 'Generator',
    'MapIterator', 'SetIterator', 'ArrayIterator', 'StringIterator',
]);

function walk(dir: string, out: string[]): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (entry.name.endsWith('.ts')) out.push(full);
    }
    return out;
}

function isNonArrayIterableType(t: ts.Type): boolean {
    if (t.isUnion()) return t.types.some(isNonArrayIterableType);
    const name = t.getSymbol()?.name ?? t.aliasSymbol?.name;
    return name !== undefined && NON_ARRAY_ITERABLE_NAMES.has(name);
}

/**
 * 型別感知掃描：回傳 `相對 root 的路徑:行號` 清單，展開運算式的型別為 Set/Map/迭代器者。
 * 無法解析的型別會變成 any，不計入（寧可漏抓也不誤報）。
 */
export function findIterableSpreadHits(fileNames: string[], root: string): string[] {
    const program = ts.createProgram(fileNames, {
        target: ts.ScriptTarget.ES2017,
        module: ts.ModuleKind.CommonJS,
        noEmit: true,
        skipLibCheck: true,
        strict: false,
        experimentalDecorators: true,
        types: [],
    });
    const checker = program.getTypeChecker();
    const wanted = new Set(fileNames.map(f => path.resolve(f)));
    const hits: string[] = [];
    for (const sf of program.getSourceFiles()) {
        if (!wanted.has(path.resolve(sf.fileName))) continue;
        const visit = (node: ts.Node): void => {
            if (ts.isSpreadElement(node) && isNonArrayIterableType(checker.getTypeAtLocation(node.expression))) {
                const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
                hits.push(`${path.relative(root, sf.fileName)}:${line + 1}`);
            }
            ts.forEachChild(node, visit);
        };
        visit(sf);
    }
    return hits;
}

export function createIterableSpreadGuardSuite(): TestSuite {
    const suite = new TestSuite('IterableSpreadGuard');

    suite.test('assets/scripts 不直接展開 Set/Map 或 .values()/.keys()/.entries()', () => {
        const hits: string[] = [];
        for (const file of walk(ROOT, [])) {
            fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
                if (PATTERN.test(line) && !/Object\.(values|keys|entries)\(/.test(line.match(PATTERN)![0])) {
                    hits.push(`${path.relative(ROOT, file)}:${i + 1}`);
                }
            });
        }
        assert.equals('', hits.join('\n'), '改用 Array.from(...)，Cocos 寬鬆模式會把展開轉成 [].concat');
    });

    suite.test('assets/scripts 展開的變數型別不是 Set/Map/迭代器（型別感知）', () => {
        const hits = findIterableSpreadHits(walk(ROOT, []), ROOT);
        assert.equals('', hits.join('\n'), '展開運算式型別為 Set/Map/迭代器，改用 Array.from(...)');
    });

    suite.test('型別感知規則自我檢測：抓得到 Set/Map/迭代器展開，不誤報陣列與 Uint8Array', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iter-spread-guard-'));
        try {
            const file = path.join(dir, 'fixture.ts');
            fs.writeFileSync(file, [
                'declare function f(...args: number[]): void;',                       // 1
                'const s = new Set<string>(); const m = new Map<string, number>();',  // 2
                'const arr: string[] = []; const u8 = new Uint8Array(4);',            // 3
                'export const a = [...s];',                                           // 4 命中
                'export const b = [...m.values()];',                                  // 5 命中
                'export const c = [...arr];',                                         // 6 不命中
                'f(...u8);',                                                          // 7 不命中（類陣列）
                'export const d = Math.max(...new Set([1]));',                        // 8 命中
                'export const e = [...arr.entries()];',                               // 9 命中
            ].join('\n'));
            const hits = findIterableSpreadHits([file], dir);
            assert.equals('fixture.ts:4\nfixture.ts:5\nfixture.ts:8\nfixture.ts:9', hits.join('\n'), '命中行號應為 4、5、8、9');
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    return suite;
}
