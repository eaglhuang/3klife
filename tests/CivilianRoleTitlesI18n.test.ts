/**
 * CivilianRoleTitlesI18n.test.ts — 市井路人稱謂與職業鍵（P23-N02）
 *
 * 鎖住：路人稱謂（漁夫、貨郎等）、設施主理人稱謂、官差／守衛／舞女等職業鍵，
 * 在 zh-TW 基準檔都有非空譯文、鍵名不重複、文案不含「系統」「AI」字樣。
 * 四語系補齊留給 P23-I18N-01。
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');

const ZH_TW_PATH = 'assets/resources/i18n/zh-TW.json';

const PASSERBY_KEYS = [
    'life.civilian.passerby.fisher',
    'life.civilian.passerby.peddler',
    'life.civilian.passerby.farmer',
    'life.civilian.passerby.child',
    'life.civilian.passerby.scholar',
    'life.civilian.passerby.washer',
] as const;

const OWNER_KEYS = [
    'life.civilian.owner.teahouse',
    'life.civilian.owner.smithy',
    'life.civilian.owner.bookshop',
    'life.civilian.owner.apothecary',
    'life.civilian.owner.wineshop',
    'life.civilian.owner.market',
] as const;

const CAREER_KEYS = [
    'life.civilian.career.constable',
    'life.civilian.career.guard',
    'life.civilian.career.dancer',
    'life.civilian.career.storyteller',
    'life.civilian.career.merchant',
    'life.civilian.career.hawker',
] as const;

const ALL_KEYS = [...PASSERBY_KEYS, ...OWNER_KEYS, ...CAREER_KEYS];

function loadRaw(): string {
    return fs.readFileSync(ZH_TW_PATH, 'utf8') as string;
}

export function createCivilianRoleTitlesI18nSuite(): TestSuite {
    const suite = new TestSuite('CivilianRoleTitlesI18n (市井路人稱謂文案鍵 P23-N02)');

    suite.test('路人、主理人、職業共 18 個鍵在 zh-TW 都有非空譯文', () => {
        const base = JSON.parse(loadRaw()) as Record<string, string>;
        assert.equals(ALL_KEYS.length, 18);
        for (const key of ALL_KEYS) {
            assert.isTrue(typeof base[key] === 'string' && base[key].trim().length > 0, `缺譯文：${key}`);
        }
    });

    suite.test('鍵名在 zh-TW 原始檔中只出現一次（無重複定義）', () => {
        const raw = loadRaw();
        for (const key of ALL_KEYS) {
            const count = raw.split(`"${key}":`).length - 1;
            assert.equals(count, 1, `鍵重複或缺失：${key}`);
        }
    });

    suite.test('譯文不含「系統」「AI」字樣', () => {
        const base = JSON.parse(loadRaw()) as Record<string, string>;
        for (const key of ALL_KEYS) {
            assert.isTrue(!base[key].includes('系統'), `含「系統」：${key}`);
            assert.isTrue(!/AI/.test(base[key]), `含「AI」：${key}`);
        }
    });

    return suite;
}
