/**
 * hardcodeTextScan.ts — scans assets/scripts for hard-coded Chinese text (AST based).
 *
 * Counts three kinds of hits per file:
 *   - literal:  a string / no-substitution template literal that contains CJK ideographs
 *   - concat:   a '+' chain that mixes a CJK literal with a dynamic operand (sentence building)
 *   - template: a template literal with substitutions whose literal parts contain CJK
 *
 * Skipped: comments (AST never sees them), console/log-style calls (whole subtree),
 * import/export module specifiers, type-level literals, and translation data files
 * (I18n / Locale / Fallback / *Zh.ts). Entries are keyed by file + kind + text, never by line.
 *
 * Pure module: imports only 'fs', 'path' and 'typescript'. Used by the guard test and the rebuild script.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

export type HardcodeKind = 'literal' | 'concat' | 'template';

export interface HardcodeEntry {
    file: string;
    kind: HardcodeKind;
    text: string;
    count: number;
}

/** Baseline file shape: files[path][kind][text] = count (no line numbers, so edits elsewhere do not churn it). */
export interface HardcodeBaselineFile {
    description: string;
    total: number;
    files: Record<string, Record<string, Record<string, number>>>;
}

export interface HardcodeDiff {
    /** current count above baseline (or not in baseline at all) */
    added: Array<HardcodeEntry & { baseCount: number }>;
    /** baseline count above current count (baseline can be shrunk) */
    stale: Array<HardcodeEntry & { currentCount: number }>;
}

export const HARDCODE_CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

/** Translation data and generated fallbacks are not hard-coded UI text. */
const EXCLUDED_FILE_RE = /(\.d\.ts$)|((I18n|Locale|Fallback)[A-Za-z]*\.ts$)|([A-Za-z]*Zh\.ts$)|(\/(i18n|locale)\/)/i;

/** Callees whose string arguments are log output, not display text. */
const LOG_CALLEE_RE = /^console\.|(^|\.)_?(log|warn|error|debug|info|trace)$|[Ll]ogger/;

export function isExcludedHardcodeFile(relPath: string): boolean {
    return EXCLUDED_FILE_RE.test(relPath.replace(/\\/g, '/'));
}

function isStringLike(node: ts.Node): node is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral {
    return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
}

function flattenPlus(node: ts.Expression, out: ts.Expression[]): void {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        flattenPlus(node.left, out);
        flattenPlus(node.right, out);
        return;
    }
    out.push(node);
}

function isPlusChainTop(node: ts.BinaryExpression): boolean {
    const parent = node.parent;
    return !(parent && ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.PlusToken);
}

/** Collects hard-coded CJK hits from one source file. Returns a map of key -> entry. */
export function collectHardcodeHits(relPath: string, sourceText: string): Map<string, HardcodeEntry> {
    const file = relPath.replace(/\\/g, '/');
    const sf = ts.createSourceFile(file, sourceText, ts.ScriptTarget.Latest, true);
    const hits = new Map<string, HardcodeEntry>();
    const consumed = new Set<ts.Node>();

    const add = (kind: HardcodeKind, text: string): void => {
        const key = `${file}\u0000${kind}\u0000${text}`;
        const hit = hits.get(key);
        if (hit) hit.count += 1;
        else hits.set(key, { file, kind, text, count: 1 });
    };

    const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node) && LOG_CALLEE_RE.test(node.expression.getText(sf))) return;
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
        if (ts.isLiteralTypeNode(node) || ts.isImportTypeNode(node)) return;

        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken && isPlusChainTop(node)) {
            const operands: ts.Expression[] = [];
            flattenPlus(node, operands);
            const hasCjkLiteral = operands.some(op => isStringLike(op) && HARDCODE_CJK_RE.test(op.text));
            const dynamic = operands.filter(op => !isStringLike(op));
            if (hasCjkLiteral && dynamic.length > 0) {
                const pattern = operands.map(op => (isStringLike(op) ? op.text : '{}')).join('');
                add('concat', pattern);
                for (const op of operands) {
                    if (isStringLike(op)) consumed.add(op);
                    else visit(op);
                }
                return;
            }
        }

        if (ts.isTemplateExpression(node)) {
            const parts = [node.head.text, ...node.templateSpans.map(span => span.literal.text)];
            if (parts.some(part => HARDCODE_CJK_RE.test(part))) {
                const pattern = node.head.text + node.templateSpans.map(span => `{}${span.literal.text}`).join('');
                add('template', pattern);
            }
            for (const span of node.templateSpans) visit(span.expression);
            return;
        }

        if (isStringLike(node) && HARDCODE_CJK_RE.test(node.text) && !consumed.has(node)) {
            add('literal', node.text);
        }
        ts.forEachChild(node, visit);
    };

    visit(sf);
    return hits;
}

/** Recursively lists .ts files under a directory (sorted, forward slashes, relative to rootDir). */
export function listScriptFiles(rootDir: string, scanDir: string): string[] {
    const out: string[] = [];
    const walk = (dir: string): void => {
        for (const name of fs.readdirSync(dir).sort()) {
            const abs = path.join(dir, name);
            const stat = fs.statSync(abs);
            if (stat.isDirectory()) walk(abs);
            else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) {
                out.push(path.relative(rootDir, abs).replace(/\\/g, '/'));
            }
        }
    };
    walk(path.join(rootDir, scanDir));
    return out;
}

/** Scans all in-scope files and returns sorted entries (translation data and excluded files skipped). */
export function scanHardcodeText(rootDir: string, scanDir = 'assets/scripts'): HardcodeEntry[] {
    const merged = new Map<string, HardcodeEntry>();
    for (const rel of listScriptFiles(rootDir, scanDir)) {
        if (isExcludedHardcodeFile(rel)) continue;
        const text = fs.readFileSync(path.join(rootDir, rel), 'utf8');
        for (const [key, hit] of collectHardcodeHits(rel, text)) {
            const prev = merged.get(key);
            if (prev) prev.count += hit.count;
            else merged.set(key, { ...hit });
        }
    }
    return [...merged.values()].sort((a, b) => {
        if (a.file !== b.file) return a.file < b.file ? -1 : 1;
        if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
        if (a.text !== b.text) return a.text < b.text ? -1 : 1;
        return 0;
    });
}

export function totalCount(entries: HardcodeEntry[]): number {
    return entries.reduce((sum, e) => sum + e.count, 0);
}

function entryKey(e: HardcodeEntry): string {
    return `${e.file}\u0000${e.kind}\u0000${e.text}`;
}

/** Compares current scan against the baseline. Keys are file + kind + text, counts are multiplicities. */
export function diffAgainstBaseline(current: HardcodeEntry[], baseline: HardcodeEntry[]): HardcodeDiff {
    const baseMap = new Map<string, HardcodeEntry>();
    for (const e of baseline) baseMap.set(entryKey(e), e);
    const curMap = new Map<string, HardcodeEntry>();
    for (const e of current) curMap.set(entryKey(e), e);

    const added: HardcodeDiff['added'] = [];
    const stale: HardcodeDiff['stale'] = [];
    for (const cur of current) {
        const base = baseMap.get(entryKey(cur));
        const baseCount = base ? base.count : 0;
        if (cur.count > baseCount) added.push({ ...cur, baseCount });
    }
    for (const base of baseline) {
        const cur = curMap.get(entryKey(base));
        const currentCount = cur ? cur.count : 0;
        if (base.count > currentCount) stale.push({ ...base, currentCount });
    }
    return { added, stale };
}

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const BASELINE_DESCRIPTION = 'Hard-coded Chinese text baseline. Only shrink; new hits fail tests/HardcodeTextGuard.test.ts. Rebuild: npm run test:hardcode-text:rebuild';

/** Converts scan entries into the baseline file shape (keys already sorted by scanHardcodeText). */
export function entriesToBaseline(entries: HardcodeEntry[]): HardcodeBaselineFile {
    const files: HardcodeBaselineFile['files'] = {};
    for (const e of entries) {
        const byKind = files[e.file] ?? (files[e.file] = {});
        const byText = byKind[e.kind] ?? (byKind[e.kind] = {});
        byText[e.text] = e.count;
    }
    return { description: BASELINE_DESCRIPTION, total: totalCount(entries), files };
}

/** Reads the baseline file back into entries. Returns null when the file is missing or malformed. */
export function readBaseline(filePath: string): { total: number; entries: HardcodeEntry[] } | null {
    if (!fs.existsSync(filePath)) return null;
    const raw: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!isRecord(raw) || !isRecord(raw['files'])) return null;
    const entries: HardcodeEntry[] = [];
    const files = raw['files'];
    for (const file of Object.keys(files)) {
        const byKind = files[file];
        if (!isRecord(byKind)) continue;
        for (const kind of Object.keys(byKind)) {
            if (kind !== 'literal' && kind !== 'concat' && kind !== 'template') continue;
            const byText = byKind[kind];
            if (!isRecord(byText)) continue;
            for (const text of Object.keys(byText)) {
                const count = byText[text];
                if (typeof count === 'number') entries.push({ file, kind, text, count });
            }
        }
    }
    const total = typeof raw['total'] === 'number' ? raw['total'] : totalCount(entries);
    return { total, entries };
}

export function formatEntry(e: HardcodeEntry): string {
    return `${e.file} [${e.kind}] ×${e.count} "${e.text.length > 60 ? e.text.slice(0, 60) + '…' : e.text}"`;
}
