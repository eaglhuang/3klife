/**
 * 全部腳本語法守門：逐一解析 git 追蹤的 assets/scripts 底下每個 .ts，有語法錯誤就紅。
 * 原因：tsconfig.test.json 只涵蓋被測試引用的檔案（約 2613／2929），其餘檔案的語法錯誤（例如少了引號的
 * `template.replace({0}, …)`）tsc 不會報，要到 Cocos 打包才爆。本測試不看型別，只看語法，速度快。
 */
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import * as ts from 'typescript';
import { assert, TestSuite } from './TestRunner';

/** 掃到的檔案數低於這個值就紅（目前約 2929），避免路徑或清單壞掉變成「掃零個檔也綠」 */
export const MIN_SCANNED_SCRIPT_FILES = 2900;

const ROOT = path.resolve(__dirname, '..');

function listTrackedScripts(): string[] {
    const out = execSync('git ls-files -- assets/scripts', { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }).toString();
    return out.split(/\r?\n/).filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts'));
}

/** 回傳一段原始碼的語法錯誤（行號:訊息）；只看語法，不看型別 */
export function syntaxErrorsOf(fileName: string, source: string): string[] {
    const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2017, true);
    const diags = (sf as unknown as { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ?? [];
    return diags.map((d) => `${sf.getLineAndCharacterOfPosition(d.start ?? 0).line + 1}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
}

export function createAllScriptsSyntaxGuardSuite(): TestSuite {
    const suite = new TestSuite('AllScriptsSyntaxGuard（全部腳本語法）');
    suite.test('解析器抓得到少了引號的 replace({0}, …)，正常程式不誤報', () => {
        assert.equals(1, syntaxErrorsOf('a.ts', 'const s = t.replace({0}, String(1));').length > 0 ? 1 : 0);
        assert.equals(0, syntaxErrorsOf('b.ts', "const s = t.replace('{0}', String(1));").length);
    });
    suite.test('git 追蹤的 assets/scripts 每個 .ts 都沒有語法錯誤，且掃到的檔案數不少於下限', () => {
        const files = listTrackedScripts();
        const bad: string[] = [];
        for (const f of files) {
            const abs = path.join(ROOT, f);
            if (!fs.existsSync(abs)) continue;
            for (const e of syntaxErrorsOf(f, fs.readFileSync(abs, 'utf8'))) bad.push(`${f}:${e}`);
        }
        console.log(`[AllScriptsSyntaxGuard] 掃了 ${files.length} 個檔，語法錯誤 ${bad.length} 個`);
        assert.equals('', bad.join('\n'));
        assert.isTrue(files.length >= MIN_SCANNED_SCRIPT_FILES, `只掃到 ${files.length} 個檔，少於下限 ${MIN_SCANNED_SCRIPT_FILES}`);
    });
    return suite;
}
