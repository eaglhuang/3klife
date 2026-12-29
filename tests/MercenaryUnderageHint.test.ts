/**
 * MercenaryUnderageHint.test.ts — 試用券招募被擋（未成年）時，玩家看得到原因（v67 A 補）
 * 驗收：文案常數存在、與 i18n 申請檔的鍵與原文一致（走申請檔，不直接改四語系檔）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { MERCENARY_UNDERAGE_KEY, MERCENARY_UNDERAGE_TEXT } from '../assets/scripts/core/systems/AdultGate';

const REQUEST_FILE = path.join(__dirname, '..', 'i18n-requests', 'PROG-v67-minor-mercenary.json');

export function createMercenaryUnderageHintSuite(): TestSuite {
    const suite = new TestSuite('MercenaryUnderageHint (未成年招募被擋要有提示)');

    suite.test('文案常數：鍵為 ui.adult.* 格式、原文非空、帶一句原因', () => {
        assert.equals('ui.adult.mercenary_underage', MERCENARY_UNDERAGE_KEY);
        assert.isTrue(MERCENARY_UNDERAGE_TEXT.length > 0);
        assert.isTrue(MERCENARY_UNDERAGE_TEXT.includes('18'), '原文要說明 18 歲');
    });

    suite.test('i18n 申請檔：有同一個鍵，zhTW 與常數原文完全相同，maxWidth 足夠', () => {
        assert.isTrue(fs.existsSync(REQUEST_FILE), '申請檔須存在：i18n-requests/PROG-v67-minor-mercenary.json');
        const doc = JSON.parse(fs.readFileSync(REQUEST_FILE, 'utf8'));
        const req = (doc.requests as Array<{ key: string; zhTW: string; maxWidth: number }>).find((r) => r.key === MERCENARY_UNDERAGE_KEY);
        assert.isTrue(req !== undefined, '申請檔缺少該鍵');
        assert.equals(MERCENARY_UNDERAGE_TEXT, req!.zhTW);
        assert.isTrue(req!.maxWidth >= 16, 'maxWidth 須容得下原文（全形 16 格）');
    });

    return suite;
}
