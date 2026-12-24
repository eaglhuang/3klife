/**
 * BattleLogRetranslate.test.ts — 戰報行語系重譯與奧義名鍵（純邏輯）
 *
 * 1. 有來源的戰報行依鍵＋參數重譯，行尾 ×N 重複標記保留；沒有來源的行原樣。
 * 2. 奧義名鍵：連字號轉底線；缺譯時退回繁中原名。
 * 3. 奧義名申請檔與四語 sidecar 鍵一一對應。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { retranslateLogLines, type LogLineSource } from '../assets/scripts/battle/shared/BattleLogRetranslate';
import { ultimateDisplayName, ultimateNameKey } from '../assets/scripts/battle/shared/UltimateNameLabel';

const ROOT = path.resolve(__dirname, '..');

/** 假翻譯：locale 表沒有的鍵退回繁中預設，佔位符代入 */
const makeTr = (table: Record<string, string>) => (key: string, fallback: string, ...args: (string | number)[]) =>
    (table[key] ?? fallback).replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));

export function createBattleLogRetranslateSuite(): TestSuite {
    const suite = new TestSuite('BattleLogRetranslate');

    suite.test('戰報行依鍵重譯，×N 標記保留，無來源行不動', () => {
        const en = makeTr({ 'battle.log.turn_advance': 'Advancing turn', 'battle.log.turn_start': 'Turn {0} start, food {1}' });
        const lines = ['執行回合推進 ×3', '第 2 回合開始，糧草 40', '手寫行'];
        const srcs: (LogLineSource | null)[] = [
            { key: 'battle.log.turn_advance', fallback: '執行回合推進', args: [] },
            { key: 'battle.log.turn_start', fallback: '第 {0} 回合開始，糧草 {1}', args: [2, 40] },
            null,
        ];
        const changed = retranslateLogLines(lines, srcs, en);
        assert.equals(true, changed);
        assert.equals('Advancing turn ×3', lines[0]);
        assert.equals('Turn 2 start, food 40', lines[1]);
        assert.equals('手寫行', lines[2]);
    });

    suite.test('缺譯時退回繁中，重譯後文字不變則回報未改動', () => {
        const zh = makeTr({});
        const lines = ['我軍鳴金收兵，撤出戰場'];
        const srcs: (LogLineSource | null)[] = [{ key: 'battle.retreat.log', fallback: '我軍鳴金收兵，撤出戰場', args: [] }];
        assert.equals(false, retranslateLogLines(lines, srcs, zh));
        assert.equals('我軍鳴金收兵，撤出戰場', lines[0]);
    });

    suite.test('奧義名鍵：連字號轉底線，缺譯退回繁中原名', () => {
        assert.equals('ultimate.name.ult_lu_bu_5', ultimateNameKey('ult-lu-bu-5'));
        const tr = makeTr({ 'ultimate.name.ult_lu_bu_5': 'Peerless' });
        assert.equals('Peerless', ultimateDisplayName('ult-lu-bu-5', '天下無雙', tr));
        assert.equals('天下無雙', ultimateDisplayName('ult-lu-bu-9', '天下無雙', tr));
    });

    suite.test('奧義名申請檔與 sidecar 鍵一一對應，四語皆有譯文', () => {
        const req = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests/PROG-2-battle-ult-names-1224.json'), 'utf8'));
        const side = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests/PROG-2-battle-ult-names-1224.translations.json'), 'utf8'));
        const keys = req.requests.map((r: { key: string }) => r.key);
        assert.equals(100, keys.length);
        for (const lang of ['zh-CN', 'en', 'ja']) {
            const table = side.translations[lang];
            for (const k of keys) assert.equals(true, typeof table[k] === 'string' && table[k].length > 0);
            assert.equals(keys.length, Object.keys(table).length);
        }
    });

    return suite;
}
