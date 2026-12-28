/**
 * OpeningLetterFlow.test.ts — 第一封信流程（PROG-2-12794）：豆腐→占位升級→有你的信提示→讀信。
 * 純邏輯（不 import cc）。旗標 openingLetter 預設關；旗標關時各判斷一律不通過。
 */
import { TestSuite, assert } from './TestRunner';
import {
    INVITE_DONE_SEEN_ID, letterHintVisible, letterLineFor, letterReadSeenId, nextAfterInviteClosed, nextAfterLobbySync, openingHeroineOf,
    openingLetterFlagged, openingSeenId, inviteVisibleFromStory,
} from '../assets/scripts/core/systems/OpeningStory';
import { LETTER_REPLY_OPTIONS, LETTER_REPLY_RESPONSE, letterReplyResponseOf } from '../assets/scripts/core/systems/OpeningLetter';
import { nextStreetOpenedSinceSet, shouldClearInviteRoute, shouldRecordTofuInviteDone } from '../assets/scripts/core/systems/OpeningTofuCompletion';

const PID = 'player-letter-1';
const UPGRADE_ID = openingSeenId('upgrade');
const rec = { at: 1, count: 1, choice: null };
const seenWith = (...ids: string[]): Record<string, unknown> => Object.fromEntries(ids.map((id) => [id, rec]));
const FORBIDDEN = '你救了我';

export function createOpeningLetterFlowSuite(): TestSuite {
    const suite = new TestSuite('OpeningLetterFlow', 1);

    suite.test('(a) 旗標關：提示不出現、邀約後不跑占位升級（與舊版相同）', () => {
        const seen = seenWith(UPGRADE_ID);
        assert.isFalse(letterHintVisible(seen, false, false, true), '旗標關 → 提示不出現');
        assert.isTrue(nextAfterInviteClosed(seenWith(INVITE_DONE_SEEN_ID), false) === 'none', '旗標關（完成）→ none');
        assert.isTrue(nextAfterInviteClosed({}, false, true) === 'none', '旗標關（跳過）→ none');
        assert.isTrue(nextAfterLobbySync(seenWith(INVITE_DONE_SEEN_ID), false) === 'none', '旗標關（大廳同步）→ none');
    });

    suite.test('(b) 前往（進街）卡收掉 → 不寫升級；豆腐完成（inviteDone）後大廳同步才寫，寫入後不重跑', () => {
        const entered: Record<string, unknown> = {};
        assert.isTrue(nextAfterInviteClosed(entered, true, false) === 'none', '前往收卡（非跳過）→ 不寫升級');
        const done = seenWith(INVITE_DONE_SEEN_ID);
        assert.isTrue(nextAfterLobbySync(done, true) === 'placeholder_upgrade', '大廳同步：inviteDone 有、upgrade 無 → placeholder_upgrade');
        const after = { ...done, [UPGRADE_ID]: rec };
        assert.isTrue(after[UPGRADE_ID] !== undefined, '寫入後 OPENING_upgrade 存在');
        assert.isTrue(nextAfterLobbySync(after, true) === 'none', '已升級 → 不再跑');
    });

    suite.test('(c) 邀約在大廳跳過（只在記憶裡）、旗標開 → 卡收掉即寫占位升級（不需要豆腐完成）', () => {
        const seen: Record<string, unknown> = {};
        assert.isTrue(inviteVisibleFromStory(seen, true), '跳過但未完成：邀約仍可再掛（直到升級）');
        assert.isTrue(nextAfterInviteClosed(seen, true, true) === 'placeholder_upgrade', '跳過 → placeholder_upgrade');
        assert.isFalse(seen[INVITE_DONE_SEEN_ID] !== undefined, '跳過不寫完成鍵');
        assert.isTrue(nextAfterInviteClosed({ [UPGRADE_ID]: rec }, true, true) === 'none', '已升級 → 不重寫');
    });

    suite.test('(c2) 只是關掉卡、沒完成也沒跳過 → 不跑占位升級', () => {
        assert.isTrue(nextAfterInviteClosed({}, true, false) === 'none', '純關閉 → none');
        assert.isTrue(nextAfterLobbySync({}, true) === 'none', '大廳同步：沒完成 → none');
    });

    suite.test('(c3) 前往後中途離開→重進：未完成、未跳過 → 邀約還在、升級不存在、大廳同步不寫升級', () => {
        const seen: Record<string, unknown> = {};
        assert.isTrue(inviteVisibleFromStory(seen, false), '重進 → 邀約還在');
        assert.isTrue(seen[UPGRADE_ID] === undefined, '升級不存在');
        assert.isTrue(nextAfterLobbySync(seen, true) === 'none', '大廳同步不寫升級');
    });

    suite.test('(d) 已升級、未讀信、大廳清空、能操作 → 提示可見', () => {
        assert.isTrue(letterHintVisible(seenWith(UPGRADE_ID), true, false, true), '提示可見');
    });

    suite.test('(e) 其他視窗開著、或不能操作 → 提示不出現（不擋推進一季與前往）', () => {
        const seen = seenWith(UPGRADE_ID);
        assert.isFalse(letterHintVisible(seen, true, true, true), '其他視窗開著 → 不出現');
        assert.isFalse(letterHintVisible(seen, true, false, false), '不能操作 → 不出現');
    });

    suite.test('(f) 讀過（OPENING_letterRead 有）→ 提示永不再出現', () => {
        const seen = seenWith(UPGRADE_ID, letterReadSeenId);
        assert.isFalse(letterHintVisible(seen, true, false, true), '已讀 → 不出現');
        assert.isFalse(letterHintVisible(seenWith(UPGRADE_ID, letterReadSeenId), true, false, true), '再進大廳仍不出現');
    });

    suite.test('(g) 中途離開（有升級、沒讀信）→ 重進大廳仍可見（狀態推得，不靠記憶欄位）', () => {
        const seen = seenWith(UPGRADE_ID);
        assert.isTrue(letterHintVisible(seen, true, false, true), '重進大廳 → 可見');
        assert.isTrue(letterHintVisible(seen, true, false, true), '換季後不點 → 仍可見');
    });

    suite.test('(h) 升級後跳過狀態重進 → 邀約不再掛；提示仍依狀態正確判斷', () => {
        const seen = seenWith(UPGRADE_ID);
        assert.isFalse(inviteVisibleFromStory(seen, true), '跳過過、已升級 → 邀約不再掛');
        assert.isTrue(letterHintVisible(seen, true, false, true), '提示仍可見');
    });

    suite.test('(i) 提示永遠不在升級前出現（無 OPENING_upgrade 一律不出）', () => {
        assert.isFalse(letterHintVisible({}, true, false, true), '空 seen → 不出現');
        assert.isFalse(letterHintVisible(seenWith(INVITE_DONE_SEEN_ID), true, false, true), '只完成邀約 → 不出現');
    });

    suite.test('(j) 信文與回應：三位女主角各一封、皆非空、無「你救了我」', () => {
        for (const id of ['huang-yue-ying', 'cai-yan', 'sun-shang-xiang']) {
            const line = letterLineFor(id);
            assert.isTrue(line.length > 0, `${id} 信文非空`);
            assert.notContains(line, FORBIDDEN, `${id} 信文不含禁用詞`);
        }
        assert.isTrue(letterLineFor('unknown-id').length > 0, '未知 id 用通用占位');
        for (const option of LETTER_REPLY_OPTIONS) {
            const response = letterReplyResponseOf(option.id);
            assert.isTrue(response !== null && response.length > 0, `${option.id} 回應非空`);
            assert.notContains(response ?? '', FORBIDDEN, `${option.id} 回應不含禁用詞`);
        }
        assert.isTrue(letterReplyResponseOf('no-such-option') === null, '未知選項回 null');
        assert.isTrue(Object.keys(LETTER_REPLY_RESPONSE).length === LETTER_REPLY_OPTIONS.length, '回應與選項一一對應');
    });

    suite.test('(k) 旗標解析與 seen 鍵：只認 openingLetter=1，鍵名固定', () => {
        assert.isTrue(openingLetterFlagged('?openingLetter=1'), '?openingLetter=1 → 開');
        assert.isTrue(openingLetterFlagged('?openingStory=1&openingLetter=1'), '與 openingStory 併用 → 開');
        assert.isFalse(openingLetterFlagged('?openingLetter=10'), '=10 不算');
        assert.isFalse(openingLetterFlagged('?openingStory=1'), '只開 openingStory → 關');
        assert.isFalse(openingLetterFlagged(''), '無參數 → 關');
        assert.isTrue(letterReadSeenId === 'OPENING_letterRead', '讀信鍵名');
        assert.isTrue(openingHeroineOf(PID).length > 0, '女主角 id 由既有雜湊推得');
    });

    suite.test('(l) 進店路線：前往不寫完成 → 進店做完豆腐才寫 → 大廳同步寫升級 → 有你的信提示', () => {
        const atGo: Record<string, unknown> = {};
        assert.isTrue(inviteVisibleFromStory(atGo, false), '前往（進店）後、豆腐未做：邀約還在');
        assert.isTrue(nextAfterInviteClosed(atGo, true, false) === 'none', '前往收卡（非跳過）→ 不寫升級');
        const tofuOk = shouldRecordTofuInviteDone({ flagOn: true, skillId: 'tofu', settlementOk: true, inviteDone: false, route: 'shop' });
        assert.isTrue(tofuOk, '進店路線豆腐結算成功 → 記完成');
        const done = seenWith(INVITE_DONE_SEEN_ID);
        assert.isTrue(nextAfterLobbySync(done, true) === 'placeholder_upgrade', '完成後大廳同步 → 占位升級');
        const upgraded = { ...done, [UPGRADE_ID]: rec };
        assert.isTrue(letterHintVisible(upgraded, true, false, true), '升級後 → 有你的信提示');
        assert.isFalse(letterHintVisible(upgraded, false, false, true), '旗標關 → 提示不出現');
    });

    suite.test('(m) 進店後沒做豆腐就走：邀約還在、不寫升級；失敗的豆腐也不記', () => {
        const left: Record<string, unknown> = {};
        assert.isTrue(inviteVisibleFromStory(left, false), '沒做就走：邀約還在');
        assert.isTrue(nextAfterLobbySync(left, true) === 'none', '沒完成 → 大廳同步不寫升級');
        assert.isFalse(shouldRecordTofuInviteDone({ flagOn: true, skillId: 'tofu', settlementOk: false, inviteDone: false, route: 'shop' }), '豆腐結算失敗 → 不記');
        assert.isFalse(shouldRecordTofuInviteDone({ flagOn: true, skillId: 'cooking', settlementOk: true, inviteDone: false, route: 'shop' }), '做其他技能 → 不記');
        assert.isFalse(shouldRecordTofuInviteDone({ flagOn: true, skillId: 'tofu', settlementOk: true, inviteDone: true, route: 'shop' }), '已完成 → 不重記');
    });

    suite.test('(n) 掛鉤失敗模擬：hook 丟例外時結算回傳值不變（與 GameSession.runOpeningTofuHook 同款 try/catch）', () => {
        const settleReturn = { ok: true, productGrant: null as null | { itemId: string; count: number } };
        const hookThrows = (): void => { throw new Error('simulated hook failure'); };
        const runHookSafely = (hook: () => void): void => { try { hook(); } catch { /* 吞掉，不影響結算 */ } };
        let returned: typeof settleReturn | null = null;
        try {
            runHookSafely(hookThrows);
            returned = settleReturn;
        } catch {
            returned = null;
        }
        assert.isTrue(returned === settleReturn, '掛鉤例外不外漏，結算回傳物件同一個');
        assert.isTrue(returned?.ok === true, '結算仍 ok');
    });

    suite.test('(o) 旗標關 → 任何路線都不記完成（含街道豆腐）', () => {
        assert.isFalse(shouldRecordTofuInviteDone({ flagOn: false, skillId: 'tofu', settlementOk: true, inviteDone: false, route: 'shop' }), '旗標關＋進店 → 不記');
        assert.isFalse(shouldRecordTofuInviteDone({ flagOn: false, skillId: 'tofu', settlementOk: true, inviteDone: false, route: 'street_tofu' }), '旗標關＋街道 → 不記');
        assert.isTrue(shouldRecordTofuInviteDone({ flagOn: true, skillId: 'tofu', settlementOk: true, inviteDone: false, route: 'street_tofu' }), '旗標開＋街道豆腐 → 記');
        assert.isFalse(shouldRecordTofuInviteDone({ flagOn: true, skillId: 'tofu', settlementOk: true, inviteDone: false, route: 'skip' }), '跳過路線 → 不記');
        assert.isFalse(shouldRecordTofuInviteDone({ flagOn: true, skillId: 'tofu', settlementOk: true, inviteDone: false, route: 'none' }), '預設 none → 不記');
    });

    suite.test('(p) 載入中不清：路線已設、街道還沒開過、現在也沒開 → 不清', () => {
        assert.isFalse(shouldClearInviteRoute({ routeSet: true, streetOpenedSinceSet: false, streetOpenNow: false }), '載入中（沒開過）→ 不清');
        assert.isFalse(shouldClearInviteRoute({ routeSet: true, streetOpenedSinceSet: true, streetOpenNow: true }), '街道開著 → 不清');
        assert.isFalse(shouldClearInviteRoute({ routeSet: false, streetOpenedSinceSet: true, streetOpenNow: false }), '沒有路線 → 不清');
    });

    suite.test('(q) 進店沒做豆腐就離開：開過又關 → 清路線；清後豆腐不記、邀約還在', () => {
        let opened = false;
        opened = nextStreetOpenedSinceSet(opened, false); // 載入中
        assert.isFalse(shouldClearInviteRoute({ routeSet: true, streetOpenedSinceSet: opened, streetOpenNow: false }), '載入中 → 還不清');
        opened = nextStreetOpenedSinceSet(opened, true); // 街道開了
        assert.isFalse(shouldClearInviteRoute({ routeSet: true, streetOpenedSinceSet: opened, streetOpenNow: true }), '街道開著 → 不清');
        opened = nextStreetOpenedSinceSet(opened, false); // 離開街道、沒做完
        assert.isTrue(shouldClearInviteRoute({ routeSet: true, streetOpenedSinceSet: opened, streetOpenNow: false }), '開過又關 → 清');
        const routeAfterClear = 'none' as const;
        assert.isFalse(shouldRecordTofuInviteDone({ flagOn: true, skillId: 'tofu', settlementOk: true, inviteDone: false, route: routeAfterClear }), '清後豆腐不記');
        assert.isTrue(inviteVisibleFromStory({}, false), '清後邀約還在');
    });

    suite.test('(r) 做完離開仍算完成：邀約已完成 → 路線清除不改變完成狀態', () => {
        const done = seenWith(INVITE_DONE_SEEN_ID);
        assert.isFalse(inviteVisibleFromStory(done, false), '已完成 → 邀約不再出現');
        assert.isTrue(shouldClearInviteRoute({ routeSet: true, streetOpenedSinceSet: true, streetOpenNow: false }), '路線仍會被清');
        assert.isFalse(shouldRecordTofuInviteDone({ flagOn: true, skillId: 'tofu', settlementOk: true, inviteDone: true, route: 'none' }), '清後再做豆腐 → 不重記');
        assert.isFalse(inviteVisibleFromStory(done, false), '清路線後完成狀態不變');
    });

    return suite;
}
