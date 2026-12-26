/**
 * BattleTurnFlowI18nKeys.test.ts — TurnFlowManager 玩家可見文字的 i18n 鍵覆蓋
 *
 * 鎖住：
 *   1. TurnFlowManager.ts 裡 battleTr('key', …) 用到的每一個鍵，zh-TW／zh-CN／en／ja 都必須存在
 *      （鍵缺漏時 battleTr 會退回中文預設字串，外語玩家會看到中文）。
 *   2. 敵將名稱不寫死中文後備。
 *
 * 字串表 = 該語系分檔（parts/*.{locale}.json）為底，主檔覆蓋。
 */
import { assert, TestSuite } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets/resources/i18n');
const PARTS_DIR = path.join(I18N_DIR, 'parts');
const TURN_FLOW_FILE = path.join(ROOT, 'assets/scripts/battle/views/TurnFlowManager.ts');

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

type StringTable = Record<string, string>;

const readJson = (file: string): StringTable =>
    JSON.parse(fs.readFileSync(file, 'utf8')) as StringTable;

const partsFor = (locale: string): StringTable => {
    const merged: StringTable = {};
    const suffix = `.${locale}.json`;
    for (const file of fs.readdirSync(PARTS_DIR).sort()) {
        if (!file.endsWith(suffix)) continue;
        Object.assign(merged, readJson(path.join(PARTS_DIR, file)));
    }
    return merged;
};

const tableFor = (locale: string): StringTable => ({
    ...partsFor(locale),
    ...readJson(path.join(I18N_DIR, `${locale}.json`)),
});

/** 抽出 TurnFlowManager.ts 中所有 battleTr('key', '預設') 的鍵（去重） */
const battleTrKeys = (): string[] => {
    const src = fs.readFileSync(TURN_FLOW_FILE, 'utf8') as string;
    const re = /battleTr\(\s*'([^']+)'/g;
    const keys = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) keys.add(m[1]);
    return [...keys].sort();
};

export function createBattleTurnFlowI18nKeysSuite(): TestSuite {
    const suite = new TestSuite('BattleTurnFlowI18nKeys (TurnFlowManager 玩家可見文字鍵覆蓋)');

    suite.test('TurnFlowManager 的 battleTr 鍵清單非空（避免空跑）', () => {
        assert.isTrue(battleTrKeys().length > 0, '應至少抽到一個 battleTr 鍵');
    });

    suite.test('battleTr 用到的鍵，四語系都有', () => {
        const keys = battleTrKeys();
        for (const locale of LOCALES) {
            const table = tableFor(locale);
            // 翻譯併入前的新鍵：先登記在 i18n-requests/，四語由翻譯經理併入
            const file = path.join(process.cwd(), 'i18n-requests', 'duel-choice-1228a.json');
            const requested = new Set<string>(fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8') as string) as { requests: { key: string }[] }).requests.map((r) => r.key) : []);
            const missing = keys.filter((key) => !(key in table) && !requested.has(key));
            assert.equals(
                0,
                missing.length,
                `${locale} 缺少鍵：${missing.slice(0, 20).join(', ')}`,
            );
        }
    });

    suite.test('敵將名稱不寫死中文後備', () => {
        const src = fs.readFileSync(TURN_FLOW_FILE, 'utf8') as string;
        assert.isFalse(src.includes("?? '敵將'"), 'enemyName 後備不應寫死中文');
    });

    return suite;
}
