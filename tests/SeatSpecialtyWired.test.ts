/**
 * SeatSpecialtyWired.test.ts — 根據地特產的每個資源鍵都必須有「讀取者」（靜態檢查）。
 *
 * 規則：seat-specialty-bonus.json 每州 multipliers 的每個鍵，都要在 assets/scripts 內
 * 出現在「讀取位置」：seatBonusMultiplier(州, '鍵') 或 seatBonusMultipliers(州)['鍵']。
 * 只列在 JSON 裡、沒有讀取者的鍵視為「未接」，本測試會紅並列出清單。
 *
 * 讀／寫區分：只認上述呼叫形式、且鍵必須是字面字串；JSON 定義、物件字面量、註解都不算讀取。
 * 限制：動態鍵（變數當鍵）讀不到，會被當成未接；目前程式內沒有此寫法。
 *
 * 注意：本測試刻意不放寬。若現況有未接鍵，測試會紅，不得刪除或改成綠。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.join(__dirname, '..');
const BONUS_REL = 'assets/resources/data/hall-map/seat-specialty-bonus.json';
const SCRIPTS_REL = 'assets/scripts';

/** 去掉整行註解（// 與 * 開頭），避免註解裡的範例被當成讀取。 */
function stripCommentLines(src: string): string {
    return src
        .split(/\r?\n/)
        .filter((line) => {
            const t = line.trim();
            return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
        })
        .join('\n');
}

/** 從單一原始碼字串找出所有讀取的資源鍵（字面字串）。 */
export function findReadKeys(src: string): Set<string> {
    const keys = new Set<string>();
    const code = stripCommentLines(src);
    // seatBonusMultiplier(州, '鍵' [, table])
    const reSingle = /\bseatBonusMultiplier\(\s*[^,()]+,\s*['"]([A-Za-z_]\w*)['"]/g;
    // seatBonusMultipliers(州)['鍵']
    const reIndexed = /\bseatBonusMultipliers\([^()]*\)\s*\[\s*['"]([A-Za-z_]\w*)['"]\s*\]/g;
    for (const re of [reSingle, reIndexed]) {
        let m: RegExpExecArray | null;
        while ((m = re.exec(code)) !== null) keys.add(m[1]);
    }
    return keys;
}

/** 遞迴收集 assets/scripts 下所有 .ts 的讀取鍵（鍵 → 來源檔清單）。 */
function collectReaders(dirAbs: string, out: Map<string, string[]>): void {
    for (const name of fs.readdirSync(dirAbs).sort()) {
        const abs = path.join(dirAbs, name);
        if (fs.statSync(abs).isDirectory()) {
            collectReaders(abs, out);
            continue;
        }
        if (!name.endsWith('.ts')) continue;
        const rel = path.relative(ROOT, abs).split(path.sep).join('/');
        for (const k of findReadKeys(fs.readFileSync(abs, 'utf8'))) {
            const list = out.get(k) ?? [];
            list.push(rel);
            out.set(k, list);
        }
    }
}

export function createSeatSpecialtyWiredSuite(): TestSuite {
    const suite = new TestSuite('SeatSpecialtyWired');

    suite.test('讀取偵測能分辨「讀」與「寫」（自我檢查）', () => {
        const fixture = [
            "const def = { multipliers: { food: 1.1, fame: 1.2 } };",
            "// seatBonusMultiplier(x, 'comment_only')",
            "const a = seatBonusMultiplier(this.seat, 'gold');",
            "const b = seatBonusMultipliers(seat)['silk'];",
            "const c = seatBonusMultiplier(seat, resourceVar);",
        ].join('\n');
        const keys = findReadKeys(fixture);
        assert.isTrue(keys.has('gold'), '應讀到 gold');
        assert.isTrue(keys.has('silk'), '應讀到 silk（索引形式）');
        assert.isTrue(!keys.has('food'), 'JSON 定義式寫入不可算讀取');
        assert.isTrue(!keys.has('fame'), 'JSON 定義式寫入不可算讀取');
        assert.isTrue(!keys.has('comment_only'), '註解不可算讀取');
        assert.equals(2, keys.size, '變數鍵不算字面讀取');
    });

    suite.test('根據地 JSON 每州每個特色鍵都有程式讀取者（未接則紅，列出清單）', () => {
        const bonus = JSON.parse(fs.readFileSync(path.join(ROOT, BONUS_REL), 'utf8')) as {
            provinces: Record<string, { multipliers: Record<string, number> }>;
        };
        const readers = new Map<string, string[]>();
        collectReaders(path.join(ROOT, SCRIPTS_REL), readers);

        const unwired: string[] = [];
        for (const [seat, entry] of Object.entries(bonus.provinces)) {
            for (const key of Object.keys(entry.multipliers)) {
                if (!readers.has(key)) unwired.push(`${seat}.${key}`);
            }
        }
        const readKeys = [...readers.keys()].sort().join(', ');
        assert.isTrue(
            unwired.length === 0,
            `未接鍵 ${unwired.length} 項（已接讀取鍵：${readKeys}）：${unwired.join(', ')}`,
        );
    });

    return suite;
}
