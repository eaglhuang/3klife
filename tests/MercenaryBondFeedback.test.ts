// 點數結義（傭兵結義入名冊）失敗時，玩家要看得到原因（r45）。
// 回呼在 LobbyScene 內是匿名函式，無法直接單元測；改測它呼叫的 announceBondFailure（可注入 show 與 lookup），
// 並用原始碼比對確認回呼真的有呼叫它。
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { MERCENARY_UNDERAGE_TEXT } from '../assets/scripts/core/systems/AdultGate';
import { announceBondFailure } from '../assets/scripts/ui/core/MercenaryPanelController';

const LOBBY = path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'scenes', 'LobbyScene.ts');
// 缺鍵時 i18n.tr 回原文（與正式行為相同）
const missTr = (_key: string, zhTWSource: string) => zhTWSource;

function collect(reason: string | undefined): string[] {
    const toasts: string[] = [];
    announceBondFailure(reason, (m) => toasts.push(m), missTr);
    return toasts;
}

export function createMercenaryBondFeedbackSuite(): TestSuite {
    const suite = new TestSuite('MercenaryBondFeedback (點數結義失敗要有提示)');

    suite.test('未成年（underage）：跳出未成年原因（沿用 MERCENARY_UNDERAGE 文案）', () => {
        assert.equals(MERCENARY_UNDERAGE_TEXT, collect('underage').join('|'));
    });

    suite.test('點數不足（insufficient-points）：跳出「結義點數不足」（沿用 oath.noteNoPoints 原文）', () => {
        assert.equals('結義點數不足', collect('insufficient-points').join('|'));
    });

    suite.test('名酒不足（insufficient-wine）：跳出「名酒不足，無法結義」（沿用 oath.noteNoWine 原文）', () => {
        assert.equals('名酒不足，無法結義', collect('insufficient-wine').join('|'));
    });

    suite.test('面板已有提示或屬防連點的原因（busy／affection-not-full／general-mismatch 等）：不另跳提示', () => {
        for (const reason of ['busy', 'affection-not-full', 'general-mismatch', 'not-found', 'not-trial', 'trial-incomplete', 'unknown-rarity', 'wine-path-undecided', undefined]) {
            assert.equals(0, collect(reason).length, `reason=${String(reason)} 不應跳提示`);
        }
    });

    suite.test('i18n 有譯文時優先用譯文（經 lookup）', () => {
        const toasts: string[] = [];
        announceBondFailure('insufficient-points', (m) => toasts.push(m), (key, src) => (key === 'oath.noteNoPoints' ? 'Not enough Oath Points' : src));
        assert.equals('Not enough Oath Points', toasts.join('|'));
    });

    suite.test('LobbyScene 結義回呼確實呼叫 announceBondFailure（接線檢查）', () => {
        const src = fs.readFileSync(LOBBY, 'utf8');
        assert.isTrue(src.includes('announceBondFailure(result.reason'), '回呼要在失敗時呼叫 announceBondFailure(result.reason, ...)');
    });

    return suite;
}
