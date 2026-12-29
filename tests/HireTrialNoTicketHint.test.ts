/**
 * HireTrialNoTicketHint.test.ts — 試用招募沒有試用券（reason 'no-ticket'）時，玩家看得到原因（r45 fix1）
 * 驗收（接線檢查）：LobbyScene 在 no-ticket 分支跳提示，鍵走既有 i18n 鍵 oath.noteNoTicket，
 * 原文與 zh-TW 既有值一致；其他拒絕原因不跳。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.join(__dirname, '..');
const LOBBY = path.join(ROOT, 'assets', 'scripts', 'ui', 'scenes', 'LobbyScene.ts');
const ZH_TW = path.join(ROOT, 'assets', 'resources', 'i18n', 'zh-TW.json');
const NO_TICKET_KEY = 'oath.noteNoTicket';
const NO_TICKET_TEXT = '試用券不足';

export function createHireTrialNoTicketHintSuite(): TestSuite {
    const suite = new TestSuite('HireTrialNoTicketHint (沒有試用券招募要有提示)');

    suite.test('既有 i18n 鍵：oath.noteNoTicket 在 zh-TW 原文為「試用券不足」', () => {
        const dict = JSON.parse(fs.readFileSync(ZH_TW, 'utf8')) as Record<string, string>;
        assert.equals(NO_TICKET_TEXT, dict[NO_TICKET_KEY]);
    });

    suite.test('LobbyScene 接線：no-ticket 分支用 _showToast + i18n.tr 顯示該鍵', () => {
        const src = fs.readFileSync(LOBBY, 'utf8');
        const line = src.split('\n').find((l) => l.includes(`'${NO_TICKET_KEY}'`));
        assert.isTrue(line !== undefined, 'LobbyScene 缺少 no-ticket 提示');
        assert.isTrue(line!.includes("result.reason === 'no-ticket'"), '提示須只在 no-ticket 時跳');
        assert.isTrue(line!.includes('this._showToast(services().i18n.tr('), '須用 _showToast 顯示');
        assert.isTrue(line!.includes(`'${NO_TICKET_TEXT}'`), '原文須與 zh-TW 既有值一致');
    });

    suite.test('LobbyScene 接線：其他拒絕原因（uid-taken、underage 等）不會跳這句', () => {
        const src = fs.readFileSync(LOBBY, 'utf8');
        const start = src.indexOf('private async _hireMercenaryFrom(');
        const end = src.indexOf('/** 面板用翻譯', start);
        assert.isTrue(start >= 0 && end > start, '找不到 _hireMercenaryFrom 定義');
        const hireBlock = src.slice(start, end);
        const noTicketCount = (hireBlock.match(/no-ticket/g) ?? []).length;
        assert.equals(1, noTicketCount, '招募函式內只能有一個 no-ticket 判斷');
    });

    return suite;
}
