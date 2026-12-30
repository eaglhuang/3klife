/**
 * AcademyLobbyLineWiring — 學府台詞接線（PROG-2-11578）
 *
 * 紅燈規格：大廳建立 AcademyFlowController 時要傳 lineBank（學府台詞資料）與 studentPersonality（入學武將性格），
 * 台詞資料要能讀到入學情境句子，新遊戲入學後第 1 回合才會顯示一句台詞。
 *
 * Unity 對照：EditMode Test，驗接線與資料鏈，不開 Scene。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { AcademyLineBank } from '../assets/scripts/core/dialogue/AcademyLineBank';
import { academyEventContextKey } from '../assets/scripts/core/dialogue/AcademyLineSelector';

import { readLobbySceneSources } from './helpers/readLobbySceneSources';
const ROOT = path.resolve(__dirname, '..');

function mountAcademyFlowBody(): string {
    const source = readLobbySceneSources();
    const start = source.indexOf('private async _mountAcademyFlow(): Promise<void> {');
    assert.isTrue(start >= 0, '應找到 _mountAcademyFlow');
    const end = source.indexOf('\n    private ', start + 10);
    return source.slice(start, end > start ? end : undefined);
}

export function createAcademyLobbyLineWiringSuite(): TestSuite {
    const suite = new TestSuite('AcademyLobbyLineWiring (學府台詞接線 PROG-2-11578)');

    suite.test('大廳學府注入點傳 lineBank（台詞資料）', () => {
        const body = mountAcademyFlowBody();
        assert.isTrue(/\blineBank\s*:/.test(body), '_mountAcademyFlow 的 AcademyFlowController deps 要有 lineBank');
    });

    suite.test('大廳學府注入點傳 studentPersonality（入學武將性格）', () => {
        const body = mountAcademyFlowBody();
        assert.isTrue(/\bstudentPersonality\s*:/.test(body), '_mountAcademyFlow 的 AcademyFlowController deps 要有 studentPersonality');
    });

    suite.test('學府台詞資料可讀：入學情境有句子，新遊戲第 1 回合能取到一句', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/academy-lines/academy-lines.library.json'), 'utf8')) as unknown;
        const bank = new AcademyLineBank({ load: async () => raw, release: () => undefined });
        assert.isTrue(bank.load(raw), '台詞庫應可載入');
        const ctx = academyEventContextKey({ kind: 'enroll' });
        assert.isTrue(!!ctx, '入學事件應有情境鍵');
        const pick = bank.pickByContext(ctx!, 'Loyal', 'zh-TW', null);
        assert.isTrue(!!pick && pick.text.trim().length > 0, '入學情境應取到一句台詞');
    });

    return suite;
}
