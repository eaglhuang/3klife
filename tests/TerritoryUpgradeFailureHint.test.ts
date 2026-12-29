// @spec-source → 領地治理系統.md；太守府升級（GOV-08，PROG-2-12441）；r46-e2
/**
 * TerritoryUpgradeFailureHint.test.ts — 太守府升級下單被拒（ok:false）時，大廳要給一句提示，不靜默。
 *
 * Unity 對照：EditMode Test，只驗包裝函式的回呼，不開 Scene。
 */
import { assert, TestSuite } from './TestRunner';
import { territoryUpgradeOf } from '../assets/scripts/ui/scenes/lobby/LobbyRivalUpgrade';
import { GovernorHallController, UPGRADE_REJECT_KEY, UPGRADE_REJECT_TEXT } from '../assets/scripts/ui/core/GovernorHallController';
import * as fs from 'fs';
import * as path from 'path';

const readJson = (rel: string): Record<string, string> => JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8'));

type Reject = 'insufficient-gold' | 'insufficient-food' | 'max-level' | 'upgrade-pending';

function fakeSession(result: { ok: true } | { ok: false; reason?: Reject }, spend: (n: number) => boolean = () => true) {
    let saved = 0;
    const session = {
        orderTerritoryUpgrade: (spendGold: (n: number) => boolean) => {
            if (result.ok) { spendGold(1); return { ok: true, targetLevel: 2, cost: { gold: 1, food: 1 } }; }
            return { ok: false, reason: result.reason, targetLevel: 2, cost: { gold: 1, food: 1 } };
        },
        save: () => { saved++; return Promise.resolve(); },
    };
    return { session, savedOf: () => saved, spend };
}

export function createTerritoryUpgradeFailureHintSuite(): TestSuite {
    const suite = new TestSuite('TerritoryUpgradeFailureHint');

    suite.test('錢不夠（spendGold false）時回 false 並給一句提示，不靜默', () => {
        const { session, savedOf } = fakeSession({ ok: false, reason: 'insufficient-gold' });
        const toasts: string[] = [];
        assert.isFalse(territoryUpgradeOf(session as never, () => false, (m) => toasts.push(m)));
        assert.equals('黃金不足', toasts.join('|'), '提示文字沿用太守府既有的拒絕文案');
        assert.equals(0, savedOf(), '沒下單不存檔');
    });

    suite.test('糧草不足、已達最高、已有待生效：各給對應提示', () => {
        const cases: Array<[Reject, string]> = [
            ['insufficient-food', '糧草不足'],
            ['max-level', '已達最高等級'],
            ['upgrade-pending', '已有待生效的升級'],
        ];
        for (const [reason, text] of cases) {
            const { session } = fakeSession({ ok: false, reason });
            const toasts: string[] = [];
            assert.isFalse(territoryUpgradeOf(session as never, () => true, (m) => toasts.push(m)));
            assert.equals(text, toasts.join('|'), reason);
        }
    });

    suite.test('下單成功：回 true、存檔、不跳提示', () => {
        const { session, savedOf } = fakeSession({ ok: true });
        const toasts: string[] = [];
        assert.isTrue(territoryUpgradeOf(session as never, () => true, (m) => toasts.push(m)));
        assert.equals(1, savedOf());
        assert.equals(0, toasts.length);
    });

    suite.test('沒有 reason 的拒絕（舊呼叫端）不丟錯、不跳提示', () => {
        const { session } = fakeSession({ ok: false });
        const toasts: string[] = [];
        assert.isFalse(territoryUpgradeOf(session as never, () => true, (m) => toasts.push(m)));
        assert.equals(0, toasts.length);
    });

    suite.test('r47：四種原因各有鍵，鍵對應正確；zhTW 與原文逐字相同', () => {
        const zh = { ...readJson('assets/resources/i18n/zh-TW.json') };
        const reqFile = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'i18n-requests/PROG-r47-governor-upgrade.json'), 'utf8')) as { requests: Array<{ key: string; zhTW: string }> };
        const req: Record<string, string> = Object.fromEntries(reqFile.requests.map((r) => [r.key, r.zhTW]));
        const expected: Record<Reject, string> = {
            'max-level': 'ui.governor.upgrade.reject_max_level_r47',
            'upgrade-pending': 'ui.governor.upgrade.reject_pending_r47',
            'insufficient-food': 'toast.no_grain',
            'insufficient-gold': 'ui.governor.upgrade.reject_gold_r47',
        };
        for (const reason of Object.keys(expected) as Reject[]) {
            assert.equals(expected[reason], UPGRADE_REJECT_KEY[reason], `鍵 ${reason}`);
            const source = zh[expected[reason]] ?? req[expected[reason]];
            assert.equals(UPGRADE_REJECT_TEXT[reason], source, `zhTW 原文 ${reason}`);
        }
    });

    suite.test('r47：黃金不足不得用俘虜域的 prisonerDisposal 鍵，走太守府自己的獨立新鍵', () => {
        const key = UPGRADE_REJECT_KEY['insufficient-gold'];
        assert.isFalse(key.startsWith('prisonerDisposal.'), `黃金不足鍵不可為俘虜域：${key}`);
        assert.equals('ui.governor.upgrade.reject_gold_r47', key);
        const reqFile = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'i18n-requests/PROG-r47-governor-upgrade.json'), 'utf8')) as { requests: Array<{ key: string; zhTW: string }> };
        const hit = reqFile.requests.find((r) => r.key === key);
        assert.isTrue(hit !== undefined, '新鍵必須在申請檔 PROG-r47-governor-upgrade.json 內');
        assert.equals('黃金不足', hit?.zhTW ?? '');
    });

    suite.test('r47：下單被拒時走 i18n（傳入的 tr 收到鍵與原文）', () => {
        const { session } = fakeSession({ ok: false, reason: 'max-level' });
        const calls: Array<[string, string]> = [];
        const toasts: string[] = [];
        const tr = (key: string, zh: string) => { calls.push([key, zh]); return zh; };
        assert.isFalse(territoryUpgradeOf(session as never, () => true, (m) => toasts.push(m), tr));
        assert.equals(JSON.stringify([['ui.governor.upgrade.reject_max_level_r47', '已達最高等級']]), JSON.stringify(calls));
        assert.equals('已達最高等級', toasts.join('|'));
    });

    suite.test('r47：太守府按鈕文字走 deps.t；查不到鍵時退回原文', () => {
        const info = (reason: Reject) => ({
            level: 1, maxSlots: 2, pendingLevel: null,
            plan: { ok: false as const, reason, targetLevel: 2, cost: { gold: 1, food: 1 } },
        });
        const asked: string[] = [];
        const ctrlWithKeys = new GovernorHallController({
            snapshot: (() => ({})) as never,
            territory: () => info('max-level'),
            t: (key: string) => { asked.push(key); return key === 'ui.governor.upgrade.reject_max_level_r47' ? '已達頂級' : key; },
        });
        assert.equals('已達頂級', ctrlWithKeys.territoryTexts().texts.btnUpgradeLabel);
        assert.equals('ui.governor.upgrade.reject_max_level_r47', asked[0]);
        const ctrlMissing = new GovernorHallController({
            snapshot: (() => ({})) as never,
            territory: () => info('upgrade-pending'),
            t: (key: string) => key,
        });
        assert.equals('已有待生效的升級', ctrlMissing.territoryTexts().texts.btnUpgradeLabel);
    });

    return suite;
}
