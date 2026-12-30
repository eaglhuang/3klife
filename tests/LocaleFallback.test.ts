/**
 * LocaleFallback — 多語系回退鏈（doc_spec_0342 §4.2；PROG-2-2027）
 */
import { assert, TestSuite } from './TestRunner';
import { localeLookupOrder, lookupLocalizedString, resolveLocalizedString, resolveLocalizedStringOr } from '../assets/scripts/core/systems/LocaleFallback';

const TABLES: Record<string, Record<string, string>> = {
    'zh-TW': { A: '白毦兵', B: '本營全場僅限調遣 1 隊' },
    'zh-CN': { A: '白毦兵', C: '出征粮耗' },
    en: { A: 'White Feather Guard', B: '' },
};
const tableOf = (l: string) => TABLES[l];

export function createLocaleFallbackSuite(): TestSuite {
    const suite = new TestSuite('LocaleFallback (多語系回退 doc_spec_0342 PROG-2-2027)');

    suite.test('查表順序：目標 → zh-TW → zh-CN，不重複', () => {
        assert.equals('ja,zh-TW,zh-CN', localeLookupOrder('ja').join(','));
        assert.equals('zh-CN,zh-TW', localeLookupOrder('zh-CN').join(','));
    });

    suite.test('§4.2 依序回退，最後回傳鍵名', () => {
        assert.equals('White Feather Guard', resolveLocalizedString('A', 'en', tableOf));
        assert.equals('本營全場僅限調遣 1 隊', resolveLocalizedString('B', 'en', tableOf));
        assert.equals('出征粮耗', resolveLocalizedString('C', 'ja', tableOf));
        assert.equals('UI_TROOP_NAME_X', resolveLocalizedString('UI_TROOP_NAME_X', 'en', tableOf));
        assert.equals('K', resolveLocalizedString('K', 'en', () => undefined));
    });

    suite.test('保底版（PROG-2-12159）：查不到時顯示 zhTW 原文，絕不顯示 key；t 的回傳 key 契約不變', () => {
        assert.equals(undefined, lookupLocalizedString('NEW.key', 'en', tableOf));
        assert.equals('新按鈕', resolveLocalizedStringOr('NEW.key', 'en', tableOf, '新按鈕'));
        assert.equals('NEW.key', resolveLocalizedString('NEW.key', 'en', tableOf));
        // 有翻譯時照回退鏈，不用保底
        assert.equals('White Feather Guard', resolveLocalizedStringOr('A', 'en', tableOf, '不該用到'));
        assert.equals('本營全場僅限調遣 1 隊', resolveLocalizedStringOr('B', 'en', tableOf, '不該用到'));
        // 語系表都沒載入也不顯示 key
        assert.equals('新按鈕', resolveLocalizedStringOr('NEW.key', 'ja', () => undefined, '新按鈕'));
    });

    return suite;
}
