// @spec-source → NPC台詞中台全球快取鍵與配額規格書 附錄 A（PROG-2-12015）
/**
 * DialoguePoolData.test.ts — NPC／小孩台詞池資料檢查：四語系結構一致、無空句、無重複、無禁字、
 * 小孩台詞只允許 {parent}／{name} 佔位符。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.join(__dirname, '..', 'assets', 'resources', 'data', 'dialogue');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const BANNED = /\bAI\b|系統|系统|システム|\bsystem\b|玩家/i;

function flatten(node: unknown, prefix: string, out: Map<string, string[]>): void {
    if (Array.isArray(node)) { out.set(prefix, node as string[]); return; }
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
}

function load(pool: string, locale: string): Map<string, string[]> {
    const m = new Map<string, string[]>();
    if (pool === 'npc-pool') {
        // 路人依職業拆檔（PROG-2-12457）
        const dir = path.join(ROOT, pool, locale);
        for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) flatten(JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')), name.slice(0, -5), m);
        return m;
    }
    const j = JSON.parse(fs.readFileSync(path.join(ROOT, pool, `${locale}.json`), 'utf8')) as { pool: unknown };
    flatten(j.pool, '', m);
    return m;
}

export function createDialoguePoolDataSuite(): TestSuite {
    const suite = new TestSuite("DialoguePoolData (NPC 與小孩台詞池 PROG-2-12015)");
    for (const pool of ['npc-pool', 'child-pool']) {
    suite.test(`${pool}：四語系鍵與句數一致`, () => {
        const base = load(pool, 'zh-TW');
        assert.isTrue(base.size > 0, '池不可為空');
        for (const loc of LOCALES.slice(1)) {
            const m = load(pool, loc);
            assert.equals(m.size, base.size, `${loc} 組數`);
            for (const [k, a] of base) assert.equals((m.get(k) || []).length, a.length, `${pool} ${loc} ${k} 句數`);
        }
    });
    suite.test(`${pool}：無空句、無重複、無禁字、佔位符合規`, () => {
        for (const loc of LOCALES) {
            for (const [k, a] of load(pool, loc)) {
                assert.equals(new Set(a).size, a.length, `${pool} ${loc} ${k} 有重複`);
                for (const s of a) {
                    assert.isTrue(typeof s === 'string' && s.trim().length > 0, `${pool} ${loc} ${k} 有空句`);
                    assert.isFalse(BANNED.test(s), `${pool} ${loc} ${k} 禁字：${s}`);
                    const phs = s.match(/\{[a-zA-Z_]+\}/g) || [];
                    for (const p of phs) assert.isTrue(pool === 'child-pool' && (p === '{parent}' || p === '{name}'), `${pool} ${loc} 佔位符 ${p}`);
                }
            }
        }
    });
}
    return suite;
}
