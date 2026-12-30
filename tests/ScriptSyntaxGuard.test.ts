/**
 * ScriptSyntaxGuard — assets/scripts 全部 .ts 不得有語法錯誤與同檔頂層重複宣告（PROG-2-12364）
 * 背景：LobbyHallScreenBinder.ts 曾重複 import 同一個名字，CI 全綠卻編不過；tests 的 tsc 只涵蓋測試可達的檔案。
 * 做法：用 TypeScript 解析器（只解析、不做型別檢查，全專案數秒內完成）：
 *   1. 語法錯誤：sourceFile.parseDiagnostics
 *   2. 頂層重複宣告：import 綁定、const/let、class、有函式本體的 function、type alias；
 *      （var、interface、enum、函式多載、namespace 合併屬合法，不列入）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

const ROOT = path.join(__dirname, '..', 'assets', 'scripts');

function listTs(dir: string): string[] {
    const out: string[] = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...listTs(p));
        else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) out.push(p);
    }
    return out;
}

export interface ScanIssue { file: string; line: number; message: string }

/** 掃單一檔案內容，回傳語法錯誤與頂層重複宣告（匯出供測試自證） */
export function scanSource(fileName: string, text: string): ScanIssue[] {
    const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.ES2020, true, ts.ScriptKind.TS);
    const issues: ScanIssue[] = [];
    const lineOf = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;
    const diags = (sf as unknown as { parseDiagnostics?: ts.Diagnostic[] }).parseDiagnostics || [];
    for (const d of diags) {
        issues.push({ file: fileName, line: lineOf(d.start || 0), message: '語法錯誤：' + ts.flattenDiagnosticMessageText(d.messageText, ' ') });
    }
    const seen = new Map<string, string>(); // 名稱 → 種類
    const declare = (name: string, kind: string, pos: number) => {
        const prev = seen.get(name);
        if (prev) issues.push({ file: fileName, line: lineOf(pos), message: `重複宣告 ${name}（${prev} 與 ${kind}）` });
        else seen.set(name, kind);
    };
    for (const st of sf.statements) {
        if (ts.isImportDeclaration(st) && st.importClause) {
            const c = st.importClause;
            if (c.name) declare(c.name.text, 'import', c.name.getStart(sf));
            const nb = c.namedBindings;
            if (nb && ts.isNamespaceImport(nb)) declare(nb.name.text, 'import', nb.name.getStart(sf));
            else if (nb && ts.isNamedImports(nb)) for (const el of nb.elements) declare(el.name.text, 'import', el.name.getStart(sf));
        } else if (ts.isImportEqualsDeclaration(st)) {
            declare(st.name.text, 'import', st.name.getStart(sf));
        } else if (ts.isVariableStatement(st)) {
            const isVar = !(st.declarationList.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const));
            if (isVar) continue;
            for (const d of st.declarationList.declarations) collectNames(d.name, (n, pos) => declare(n, 'const/let', pos), sf);
        } else if (ts.isClassDeclaration(st) && st.name) {
            declare(st.name.text, 'class', st.name.getStart(sf));
        } else if (ts.isFunctionDeclaration(st) && st.name && st.body) {
            declare(st.name.text, 'function', st.name.getStart(sf));
        } else if (ts.isTypeAliasDeclaration(st)) {
            declare(st.name.text, 'type', st.name.getStart(sf));
        }
    }
    return issues;
}

function collectNames(n: ts.BindingName, cb: (name: string, pos: number) => void, sf: ts.SourceFile): void {
    if (ts.isIdentifier(n)) { cb(n.text, n.getStart(sf)); return; }
    for (const el of n.elements) if (ts.isBindingElement(el)) collectNames(el.name, cb, sf);
}

export function createScriptSyntaxGuardSuite(): TestSuite {
    const suite = new TestSuite('ScriptSyntaxGuard');

    suite.test('自證：重複 import、重複 const、語法錯誤都抓得到；合法寫法不誤報', () => {
        const dupImport = scanSource('a.ts', "import { A, B } from './x';\nimport { A } from './y';\n");
        assert.isTrue(dupImport.length === 1 && /重複宣告 A/.test(dupImport[0].message), '重複 import 要抓到');
        const dupConst = scanSource('b.ts', 'const a = 1;\nconst a = 2;\n');
        assert.isTrue(dupConst.length === 1, '重複 const 要抓到');
        const bad = scanSource('c.ts', 'const a = ;\nclass {\n');
        assert.isTrue(bad.some((i) => /語法錯誤/.test(i.message)), '語法錯誤要抓到');
        const ok = scanSource('d.ts', "import * as ns from './x';\nimport type { T } from './t';\nvar v = 1; var v = 2;\ninterface I { a: number }\ninterface I { b: number }\nfunction f(a: number): void;\nfunction f(a: string): void;\nfunction f(a: any): void {}\nenum E { A }\nenum E { }\nconst { p, q } = { p: 1, q: 2 };\nexport const z = 1;\n");
        assert.isTrue(ok.length === 0, '合法寫法不可誤報：' + JSON.stringify(ok));
    });

    suite.test('assets/scripts 全部 .ts 無語法錯誤、無同檔頂層重複宣告', () => {
        const files = listTs(ROOT);
        assert.greaterOrEqual(100, files.length, '應掃到大量檔案');
        const all: string[] = [];
        for (const f of files) {
            for (const i of scanSource(f, fs.readFileSync(f, 'utf8'))) {
                all.push(`${path.relative(path.join(__dirname, '..'), i.file)}:${i.line} ${i.message}`);
            }
        }
        assert.isTrue(all.length === 0, '發現問題：\n' + all.join('\n'));
    });

    return suite;
}
