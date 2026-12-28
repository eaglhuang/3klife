/**
 * OpeningTofuCompletion.test.ts — 開場邀約「豆腐完成記錄」判斷（純函式，不依賴 cc）測試。
 */
import { TestSuite, assert } from './TestRunner';
import {
    InviteRoute,
    TofuCompletionInput,
    TOFU_INVITE_ROUTES_RECORDING,
    shouldRecordTofuInviteDone,
} from '../assets/scripts/core/systems/OpeningTofuCompletion';

function base(overrides: Partial<TofuCompletionInput> = {}): TofuCompletionInput {
    return {
        flagOn: true,
        skillId: 'tofu',
        settlementOk: true,
        inviteDone: false,
        route: 'shop',
        ...overrides,
    };
}

export function createOpeningTofuCompletionSuite(): TestSuite {
    const suite = new TestSuite('OpeningTofuCompletion');

    suite.test('(a) flag 關閉 → 不記', () => {
        assert.isFalse(shouldRecordTofuInviteDone(base({ flagOn: false })), 'flag off 不應記錄');
        assert.isFalse(shouldRecordTofuInviteDone(base({ flagOn: false, route: 'street_tofu' })), 'flag off + street_tofu 不應記錄');
    });

    suite.test('(b) 結算失敗 → 不記', () => {
        assert.isFalse(shouldRecordTofuInviteDone(base({ settlementOk: false })), '失敗結算不應記錄');
        assert.isFalse(shouldRecordTofuInviteDone(base({ settlementOk: false, route: 'street_tofu' })), '失敗結算 + street_tofu 不應記錄');
    });

    suite.test('(c) 技能不是 tofu → 不記', () => {
        assert.isFalse(shouldRecordTofuInviteDone(base({ skillId: 'cooking' })), '非 tofu 技能不應記錄');
        assert.isFalse(shouldRecordTofuInviteDone(base({ skillId: '' })), '空技能不應記錄');
    });

    suite.test('(d) 邀約已完成 → 不記（重複結算防護）', () => {
        assert.isFalse(shouldRecordTofuInviteDone(base({ inviteDone: true })), '已完成不應重複記錄');
        assert.isFalse(shouldRecordTofuInviteDone(base({ inviteDone: true, route: 'street_tofu' })), '已完成 + street_tofu 不應記錄');
    });

    suite.test('(e) route 為 skip 或 none → 不記', () => {
        assert.isFalse(shouldRecordTofuInviteDone(base({ route: 'skip' })), 'skip 路線不應記錄');
        assert.isFalse(shouldRecordTofuInviteDone(base({ route: 'none' })), 'none 路線不應記錄');
    });

    suite.test('(f) shop + tofu + ok + 未完成 + flag 開 → 記', () => {
        assert.isTrue(shouldRecordTofuInviteDone(base({ route: 'shop' })), 'shop 路線應記錄');
    });

    suite.test('(g) street_tofu 同條件 → 記', () => {
        assert.isTrue(shouldRecordTofuInviteDone(base({ route: 'street_tofu' })), 'street_tofu 路線應記錄');
        assert.equals(2, TOFU_INVITE_ROUTES_RECORDING.length, '可記錄路線應為 shop 與 street_tofu');
    });

    suite.test('(h) 全組合回傳 boolean，且僅 shop/street_tofu 在其餘條件全通過時為 true', () => {
        const routes: InviteRoute[] = ['shop', 'street_tofu', 'skip', 'none'];
        const flags = [true, false];
        const oks = [true, false];
        const skills = ['tofu', 'cooking'];
        const dones = [true, false];
        for (const flagOn of flags)
            for (const settlementOk of oks)
                for (const skillId of skills)
                    for (const inviteDone of dones)
                        for (const route of routes) {
                            const input: TofuCompletionInput = { flagOn, settlementOk, skillId, inviteDone, route };
                            const r = shouldRecordTofuInviteDone(input);
                            assert.isTrue(typeof r === 'boolean', `回傳應為 boolean：${JSON.stringify(input)}`);
                            const expected = flagOn && settlementOk && skillId === 'tofu' && !inviteDone
                                && (route === 'shop' || route === 'street_tofu');
                            assert.equals(expected, r, `組合結果不符：${JSON.stringify(input)}`);
                        }
    });

    return suite;
}
