/**
 * OpeningInvite.test.ts — 開場版豆腐（TofuPlay openingVersion）（PROG-2-12792）
 * 驗收：預設版壓過頭仍失敗；開場版壓過頭不失敗且出台詞；開場版時間到為成功；結果形狀與預設相同（獎勵直通）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { TofuInstance, TOFU_GREEN, TOFU_OPENING_LINE_KEY } from '../assets/scripts/core/life/skillplay/games/TofuPlay';
import type { PartState, PlayResult, SkillPlayInstance } from '../assets/scripts/core/life/skillplay/SkillPlayTypes';
import { withPlayFallback } from '../assets/scripts/core/life/skillplay/SkillPlayZhFallback';
import {
    INVITE_DONE_SEEN_ID, INVITE_VENUE_ID, OPENING_STORY_STAGE_ID, canGoFromTaskList, goInvite, inviteDoneFromSeen, inviteDoneSeenRecord,
    inviteModelOf, inviteModelOfHeroine, inviteOutcomeOf, inviteRetryAllowed, inviteVisibleFromStory, invitePopupOpen, nextInviteEvent, openingHeroineOf, openingLineZh, openingSeenId, planInviteEntry, canEnterShopForInvite, inviteDoneAfterTofu, canOpenTofuLayer,
    dismissInvite, freshInviteVisit, shouldClearInviteVisitAfterAdvance,
    type InviteInput, type OpeningFacts,
} from '../assets/scripts/core/systems/OpeningStory';
import { normalizeStoryMeta } from '../assets/scripts/shared/story/StoryRules';

const DT = 0.02;

// ── 開場邀約小卡（OpeningStory 純邏輯）──
const INVITE_PID = 'player-invite-1';
const WIN_FACTS: Pick<OpeningFacts, 'clearedStageIds' | 'lostOpeningBattle'> = { clearedStageIds: [OPENING_STORY_STAGE_ID], lostOpeningBattle: false };
const LOSE_FACTS: Pick<OpeningFacts, 'clearedStageIds' | 'lostOpeningBattle'> = { clearedStageIds: [], lostOpeningBattle: true };
function inviteInput(over: Partial<InviteInput> = {}): InviteInput {
    return { flagOn: true, playerId: INVITE_PID, outcome: 'rescued', completed: false, dismissed: false, openTofuVenueIds: [INVITE_VENUE_ID], ...over };
}

function part(inst: SkillPlayInstance, id: string): PartState {
    return inst.view().parts.find((p) => p.id === id)!;
}
/** 逐格推進：每格先讓 bot 操作一次再 tick；到達上限秒數仍未結束就回傳 null */
function run(inst: SkillPlayInstance, bot: (i: SkillPlayInstance) => void, dt = DT, maxSec = 40): PlayResult | null {
    for (let t = 0; t < maxSec && !inst.finished(); t += dt) { bot(inst); inst.tick(dt); }
    return inst.result();
}
/** 一直按住壓板，直到出現台詞或結束 */
function holdUntilLine(inst: SkillPlayInstance): boolean {
    let seen = false;
    for (let k = 0; k < 2000 && !seen && !inst.finished(); k++) {
        inst.press('press', true);
        inst.tick(DT);
        seen = inst.view().statusKey === TOFU_OPENING_LINE_KEY;
    }
    return seen;
}
/** 與既有豆腐測試相同的腳本玩家：水量到綠區就成型 */
const tofuBot = (i: SkillPlayInstance): void => {
    const w = part(i, 'water').value!;
    if (w >= TOFU_GREEN[0] && w <= TOFU_GREEN[1]) i.press('set', true);
    else i.press('press', w < TOFU_GREEN[0]);
};

export function createOpeningInviteSuite(): TestSuite {
    const suite = new TestSuite('OpeningInvite 開場版豆腐 (PROG-2-12792)');

    suite.test('預設版：壓過頭仍是崩碎失敗（不受開場版影響）', () => {
        const inst = new TofuInstance(makeRng('op-a'));
        holdUntilLine(inst);
        assert.isTrue(inst.finished(), '預設版壓過頭會結束');
        assert.equals('fail', inst.result()!.outcome, '預設版壓過頭為失敗');
        assert.equals('crushed', inst.result()!.endedBy, '預設版壓過頭為崩碎');
    });

    suite.test('開場版：壓過頭不失敗、出現台詞並回填，遊戲繼續', () => {
        const inst = new TofuInstance(makeRng('op-b'), true);
        assert.isTrue(holdUntilLine(inst), '壓過頭時出現台詞');
        assert.isFalse(inst.finished(), '壓過頭不結束');
        assert.isTrue(part(inst, 'water').value! < TOFU_GREEN[1], '水量已回填');
    });

    suite.test('開場版：時間到一律成功（timeout 結果為 success）', () => {
        const res = run(new TofuInstance(makeRng('op-c'), true), () => undefined);
        assert.equals('success', res!.outcome, '開場版時間到為成功');
        assert.equals('timeout', res!.endedBy, '結束原因仍是 timeout');
    });

    suite.test('開場版：結果形狀與預設相同，成型獎勵直通不變', () => {
        const dflt = run(new TofuInstance(makeRng('op-d')), tofuBot)!;
        const open = run(new TofuInstance(makeRng('op-d'), true), tofuBot)!;
        assert.equals(JSON.stringify(Object.keys(dflt).sort()), JSON.stringify(Object.keys(open).sort()), '結果欄位相同');
        assert.equals(JSON.stringify(dflt), JSON.stringify(open), '同種子綠區成型結果完全相同');
        const timeoutOpen = run(new TofuInstance(makeRng('op-e'), true), () => undefined)!;
        const timeoutDflt = run(new TofuInstance(makeRng('op-e')), () => undefined)!;
        assert.equals(JSON.stringify(Object.keys(timeoutDflt).sort()), JSON.stringify(Object.keys(timeoutOpen).sort()), '逾時結果欄位相同');
    });

    suite.test('開場版台詞鍵在中文備援表有正確文字（缺漏即失敗）', () => {
        const zh = withPlayFallback((k) => k)(TOFU_OPENING_LINE_KEY);
        assert.equals('哎呀，水太多，快變成豆花了！', zh, '台詞鍵備援中文');
    });

    suite.test('邀約：獲救 → shown，女主角固定、avatarMode 為 name、只用中性台詞鍵', () => {
        const m = inviteModelOf(inviteInput({ outcome: inviteOutcomeOf(WIN_FACTS) }));
        assert.equals('shown', m.state, '獲救後邀約出現');
        assert.equals(openingHeroineOf(INVITE_PID), m.heroineId, '女主角同存檔同一位');
        assert.equals('name', m.avatarMode, '未成年：顯示名字');
        const p = `story.opening.${m.heroineId}`;
        assert.equals(JSON.stringify([`${p}.invite.1`, `${p}.invite.2.m`]), JSON.stringify(m.lineKeys), '獲救用既有邀約台詞（中性版）');
        assert.isFalse(m.lineKeys.some((k) => k.endsWith('.f')), '不用 .f');
    });

    suite.test('邀約：脫身 → shown，走脫身版鍵，不含「救」字', () => {
        const m = inviteModelOf(inviteInput({ outcome: inviteOutcomeOf(LOSE_FACTS) }));
        assert.equals<string | null>('escaped', m.outcome, '脫身結果');
        assert.equals('shown', m.state, '脫身後邀約也出現');
        assert.isFalse(m.lineKeys.some((k) => k.endsWith('.invite.1') || k.endsWith('.invite.2.m')), '不用獲救版鍵');
        assert.isFalse(m.lineKeys.some((k) => openingLineZh(k).includes('救')), '脫身版不含「救」');
    });

    suite.test('邀約：黃巾關還沒分勝負 → hidden，正事清單不能前往', () => {
        const m = inviteModelOf(inviteInput({ outcome: inviteOutcomeOf({ clearedStageIds: [], lostOpeningBattle: false }) }));
        assert.equals('hidden', m.state, '還沒到邀約步');
        assert.isFalse(canGoFromTaskList(m), '沒有邀約就不能前往');
    });

    suite.test('邀約 invitePopupOpen：只有 shown 且節點有效且在層級中才佔格', () => {
        assert.isTrue(invitePopupOpen('shown', true, true), '三條件齊全才佔格');
        assert.isFalse(invitePopupOpen('shown', false, true), '節點失效不佔格');
        assert.isFalse(invitePopupOpen('shown', true, false), '不在層級中不佔格');
        assert.isFalse(invitePopupOpen('gone', true, true), '已關閉不佔格');
        assert.isFalse(invitePopupOpen('hidden', true, true), '未出現不佔格');
    });

    suite.test('邀約 前往：完成前可從正事清單前往，goInvite 回場所並變 completed', () => {
        const m = inviteModelOf(inviteInput({ outcome: 'rescued' }));
        assert.isTrue(canGoFromTaskList(m), '完成前可前往');
        const r = goInvite(m);
        assert.equals(INVITE_VENUE_ID, r.venueId, '場所 id 為單一來源');
        assert.isTrue(r.model.completed, '完成旗標為真');
        assert.equals('gone', r.model.state, '完成後卡片不再出現');
        assert.isFalse(canGoFromTaskList(r.model), '完成後正事清單不能再前往');
        assert.equals<string | null>(null, goInvite(r.model).venueId, '重複前往不再開場所');
    });

    suite.test('邀約：關掉卡片後為 gone，但正事清單仍可前往', () => {
        const m = inviteModelOf(inviteInput({ dismissed: true }));
        assert.equals('gone', m.state, '關閉後卡片 gone');
        assert.isTrue(canGoFromTaskList(m), '關閉不影響正事清單前往');
    });

    suite.test('邀約 場所：單一來源為雜貨舖（能玩豆腐），不依人物分店', () => {
        assert.equals('mkt_grocery', INVITE_VENUE_ID, '場所 id 單一來源');
        const venues = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((pid) => inviteModelOf(inviteInput({ playerId: pid })).venueId);
        assert.isTrue(venues.every((v) => v === 'mkt_grocery'), '不依人物分店，全部同一家');
    });

    suite.test('邀約 場所：雜貨舖沒開就退到另一家開著的豆腐店；都沒有 → gone 且不能前往', () => {
        const fallback = inviteModelOf(inviteInput({ openTofuVenueIds: ['mkt_other'] }));
        assert.equals<string | null>('mkt_other', fallback.venueId, '退到任一家開著的豆腐店');
        assert.isTrue(canGoFromTaskList(fallback), '有替代店可前往');
        const none = inviteModelOf(inviteInput({ openTofuVenueIds: [] }));
        assert.equals<string | null>(null, none.venueId, '沒有開著的豆腐店');
        assert.equals('gone', none.state, '沒有場所不顯示卡片，步驟不擋');
        assert.isFalse(canGoFromTaskList(none), '沒有場所不能前往');
    });

    suite.test('邀約 中途離開再回來：同樣輸入得到同樣狀態（不靠新存檔欄位）', () => {
        const input = inviteInput({ outcome: 'escaped' });
        assert.equals(JSON.stringify(inviteModelOf(input)), JSON.stringify(inviteModelOf(input)), '同輸入同結果');
        assert.equals('shown', inviteModelOf(input).state, '未完成 → 再顯示');
    });

    suite.test('邀約 重開遊戲：同一 playerId 同一位女主角；完成後不再出現', () => {
        const a = inviteModelOf(inviteInput({ outcome: 'rescued', completed: true }));
        const b = inviteModelOf(inviteInput({ outcome: 'rescued', completed: true }));
        assert.equals(a.heroineId, b.heroineId, '同 playerId 同女主角');
        assert.equals(openingHeroineOf(INVITE_PID), b.heroineId, '與 openingHeroineOf 一致');
        assert.equals('gone', b.state, '已完成不再出現');
    });

    suite.test('邀約 旗標關：hidden，正事清單也不出現前往', () => {
        const m = inviteModelOf(inviteInput({ flagOn: false, outcome: 'rescued' }));
        assert.equals('hidden', m.state, '旗標關無邀約');
        assert.isFalse(canGoFromTaskList(m), '旗標關不能前往');
    });

    suite.test('開場流程 (a) 前往成功：店開 → shop，場所為單一來源，之後 city_upgrade', () => {
        const e = planInviteEntry({ shopOpen: true, tofuLoadable: true });
        assert.equals('shop', e.kind, '店開 → 進店');
        assert.equals<string | null>(INVITE_VENUE_ID, e.kind === 'shop' ? e.venueId : null, '進店場所等於 INVITE_VENUE_ID');
        assert.equals('city_upgrade', nextInviteEvent('shop'), '進店後接城市升級');
    });

    suite.test('開場流程 (b) 店沒開：開大街直接叫小遊戲 street_tofu，之後 city_upgrade', () => {
        const e = planInviteEntry({ shopOpen: false, tofuLoadable: true });
        assert.equals('street_tofu', e.kind, '店沒開 → 大街叫小遊戲');
        assert.equals('city_upgrade', nextInviteEvent('street_tofu'), '小遊戲後接城市升級');
    });

    suite.test('開場流程 (c) 載入失敗：店沒開且小遊戲載不進 → skip，之後 city_upgrade', () => {
        const e = planInviteEntry({ shopOpen: false, tofuLoadable: false });
        assert.equals('skip', e.kind, '都不行 → 跳過');
        assert.equals('city_upgrade', nextInviteEvent('skip'), '跳過後接城市升級');
    });

    suite.test('開場流程 (d) 未知路徑回 invalid', () => {
        assert.equals('invalid', nextInviteEvent('bogus'), '未知路徑為 invalid');
    });

    suite.test('邀約完成 (a) 完成→存檔→讀檔→不再出現', () => {
        const seen = { [INVITE_DONE_SEEN_ID]: inviteDoneSeenRecord(1234) };
        // 走存檔的正規化路徑（JSON 往返 + normalizeStoryMeta），再判定
        const meta = normalizeStoryMeta(JSON.parse(JSON.stringify({ v: 1, seq: 0, flags: {}, seen, queue: [], done: [] })));
        assert.isTrue(inviteDoneFromSeen(meta.seen), '讀檔後看得到完成鍵');
        const m = inviteModelOf(inviteInput({ outcome: 'rescued', completed: inviteDoneFromSeen(meta.seen) }));
        assert.equals('gone', m.state, '已完成的邀約不顯示');
        assert.isFalse(invitePopupOpen(m.state, true, true), '不佔大廳視窗格');
    });

    suite.test('邀約完成 (b) 中途離開→讀檔→還會出現', () => {
        const seen = { [openingSeenId('invite')]: { at: 1, count: 1, choice: null } };
        const meta = normalizeStoryMeta(JSON.parse(JSON.stringify({ v: 1, seq: 0, flags: {}, seen, queue: [], done: [] })));
        assert.isFalse(inviteDoneFromSeen(meta.seen), '沒有完成鍵 → 未完成');
        const m = inviteModelOf(inviteInput({ outcome: 'rescued', completed: inviteDoneFromSeen(meta.seen) }));
        assert.equals('shown', m.state, '未完成還會出現');
        assert.isTrue(invitePopupOpen(m.state, true, true), '佔大廳視窗格');
    });

    suite.test('邀約完成 (c) 寫入的鍵名為 OPENING_inviteDone', () => {
        assert.equals('OPENING_inviteDone', INVITE_DONE_SEEN_ID, '完成鍵固定為 OPENING_inviteDone');
    });

    suite.test('跳過後再出現 (i) 跳過且未過城市升級 → 允許再出現（shown）', () => {
        assert.isTrue(inviteRetryAllowed({ skipped: true, pastCityUpgrade: false }), '未過城市升級可再出現');
        const m = inviteModelOf(inviteInput({ outcome: 'rescued', skipped: true, pastCityUpgrade: false }));
        assert.equals('shown', m.state, '跳過後未過城市升級 → 再顯示');
        assert.isTrue(canGoFromTaskList(m), '再顯示時可前往');
    });

    suite.test('跳過後再出現 (ii) 跳過且已過城市升級 → 不再出現、不允許重試', () => {
        assert.isFalse(inviteRetryAllowed({ skipped: true, pastCityUpgrade: true }), '過了城市升級不允許重試');
        const m = inviteModelOf(inviteInput({ outcome: 'rescued', skipped: true, pastCityUpgrade: true }));
        assert.equals('gone', m.state, '過了城市升級 → 不顯示');
        assert.isFalse(invitePopupOpen(m.state, true, true), '不佔大廳視窗格');
    });

    suite.test('跳過後再出現 (iii) 沒跳過 → 行為不變（過了城市升級仍 shown）', () => {
        const m = inviteModelOf(inviteInput({ outcome: 'rescued', skipped: false, pastCityUpgrade: true }));
        assert.equals('shown', m.state, '沒跳過不受城市升級規則影響');
        const d = inviteModelOf(inviteInput({ outcome: 'rescued' }));
        assert.equals('shown', d.state, '預設欄位缺省行為不變');
    });

    // 呼叫端層：seen 依 storyMeta.seen 的存檔形狀（JSON 往返 + normalizeStoryMeta）組出，再丟進 inviteVisibleFromStory
    const seenOf = (seen: Record<string, unknown>): Record<string, unknown> =>
        normalizeStoryMeta(JSON.parse(JSON.stringify({ v: 1, seq: 0, flags: {}, seen, queue: [], done: [] }))).seen as Record<string, unknown>;
    const UPGRADE_SEEN = { [openingSeenId('upgrade')]: { at: 1, count: 1, choice: null } };

    suite.test('呼叫端 (a) 沒跳過、沒過城市升級、沒完成 → 可見', () => {
        assert.isTrue(inviteVisibleFromStory(seenOf({ [openingSeenId('invite')]: { at: 1, count: 1, choice: null } }), false), '一般未完成 → 掛卡');
    });

    suite.test('呼叫端 (b) 跳過但還沒過城市升級 → 允許再出現（可見）', () => {
        assert.isTrue(inviteVisibleFromStory(seenOf({ [openingSeenId('invite')]: { at: 1, count: 1, choice: null } }), true), '跳過未過城市升級 → 可再掛');
    });

    suite.test('呼叫端 (c) 跳過且已過城市升級 → 不再出現', () => {
        assert.isFalse(inviteVisibleFromStory(seenOf(UPGRADE_SEEN), true), '跳過後過了城市升級 → 不掛');
    });

    suite.test('呼叫端 (d) 邀約已完成 → 不再出現（不論跳過與否）', () => {
        const done = seenOf({ [INVITE_DONE_SEEN_ID]: inviteDoneSeenRecord(1234) });
        assert.isFalse(inviteVisibleFromStory(done, false), '完成 → 不掛');
        assert.isFalse(inviteVisibleFromStory(done, true), '完成且跳過過 → 不掛');
    });

    suite.test('呼叫端 (e) 沒跳過但已過城市升級 → 不再出現（已升級一律不約）', () => {
        assert.isFalse(inviteVisibleFromStory(seenOf(UPGRADE_SEEN), false), '已升級 → 不掛（不論跳過與否）');
    });

    // 跳過即關卡並釋放：卡收掉後大廳視窗格不再佔用，本次不再掛
    suite.test('呼叫端 (f) 跳過 → 卡收掉（gone），大廳視窗格釋放，本次不再掛', () => {
        const shown = inviteModelOfHeroine('heroine-x', 'escaped', INVITE_VENUE_ID);
        assert.isTrue(invitePopupOpen(shown.state, true, true), '跳過前佔格');
        const after = dismissInvite(shown, freshInviteVisit(), true);
        assert.equals('gone', after.model.state, '跳過後卡已關');
        assert.isFalse(invitePopupOpen(after.model.state, true, true), '跳過後不佔大廳視窗格');
        assert.isTrue(after.memory.skipped, '記下跳過');
        assert.isTrue(after.memory.settled, '本次大廳內已收過（呼叫端以 settled 擋，不再掛）');
    });

    // 回大廳（戰後／季推進／重開）清記憶：跳過後清掉，同一存檔再掛得出來
    suite.test('呼叫端 (g) 跳過後回大廳清記憶 → 沒完成沒升級時可再掛', () => {
        const after = dismissInvite(inviteModelOfHeroine('heroine-x', 'escaped', INVITE_VENUE_ID), freshInviteVisit(), true);
        const cleared = freshInviteVisit();
        assert.isFalse(cleared.skipped, '記憶的跳過旗標已清');
        assert.isFalse(cleared.settled, '記憶的已收過已清');
        assert.isTrue(inviteVisibleFromStory(seenOf({}), cleared.skipped), '清後空 seen → 可再掛');
        assert.isTrue(after.memory.settled, '清前本次已收過');
    });

    // 城市升級已看：記憶清掉也不再掛（OPENING_upgrade 在 seen 即不掛）
    suite.test('呼叫端 (h) 城市升級已看 → 記憶清掉也不掛', () => {
        assert.isFalse(inviteVisibleFromStory(seenOf(UPGRADE_SEEN), freshInviteVisit().skipped), '過城市升級 → 不掛（不論跳過與否）');
    });

    // 跳過 → 換季推進成功才清（ok true）→ 清後可再掛（呼叫端 LobbyScene 在推進成功處呼叫）
    suite.test('呼叫端 (a) 跳過 → 換季推進成功 → 清記憶 → 可再掛', () => {
        const after = dismissInvite(inviteModelOfHeroine('heroine-x', 'escaped', INVITE_VENUE_ID), freshInviteVisit(), true);
        assert.isTrue(after.memory.skipped, '跳過已記下');
        assert.isTrue(shouldClearInviteVisitAfterAdvance({ ok: true }), '推進成功 → 清');
        const cleared = freshInviteVisit();
        assert.isFalse(cleared.skipped, '跳過旗標已清');
        assert.isFalse(cleared.settled, '已收過已清');
        assert.isTrue(inviteVisibleFromStory(seenOf({}), cleared.skipped), '清後空 seen → 可再掛');
    });

    // 推進失敗 → 不清：跳過旗標與已收過都留著，本次大廳不再掛
    suite.test('呼叫端 (b) 跳過 → 換季推進失敗 → 不清，本次不再掛', () => {
        const after = dismissInvite(inviteModelOfHeroine('heroine-x', 'escaped', INVITE_VENUE_ID), freshInviteVisit(), true);
        assert.isFalse(shouldClearInviteVisitAfterAdvance({ ok: false }), '推進失敗 → 不清');
        assert.isTrue(after.memory.skipped, '跳過旗標留著');
        assert.isTrue(after.memory.settled, '本次仍已收過，不再掛');
    });

    // 快進換季與正常換季共用同一收尾判斷：成功（至少推進一季）清、失敗不清
    suite.test('呼叫端 (c) 跳過 → 快進換季成功清、失敗不清（共用收尾判斷）', () => {
        const fastForwardOk = shouldClearInviteVisitAfterAdvance({ ok: true });
        const fastForwardFailed = shouldClearInviteVisitAfterAdvance({ ok: false });
        assert.isTrue(fastForwardOk, '快進推進成功 → 清');
        assert.isFalse(fastForwardFailed, '快進首季即丟 → 不清');
        assert.isTrue(shouldClearInviteVisitAfterAdvance({ ok: true }) === fastForwardOk, '與正常換季同一判斷');
    });


    // 修正 1：店開著但進店資料查不到 → 不進、不收卡
    suite.test('修正1 (a) 店開、進店資料不存在 → 不進（卡留著）', () => {
        assert.isFalse(canEnterShopForInvite({ shopOpen: true, entryExists: false }), '資料缺 → 不進');
    });

    // 修正 1：店沒開 → 不進
    suite.test('修正1 (b) 店沒開、資料存在 → 不進', () => {
        assert.isFalse(canEnterShopForInvite({ shopOpen: false, entryExists: true }), '店沒開 → 不進');
    });

    // 修正 1：店開且資料存在 → 進
    suite.test('修正1 (c) 店開且資料存在 → 進', () => {
        assert.isTrue(canEnterShopForInvite({ shopOpen: true, entryExists: true }), '都成立 → 進');
    });

    // 修正 2：豆腐玩完 → 記邀約完成
    suite.test('修正2 (a) 開場豆腐玩完 → inviteDone 記下', () => {
        assert.isTrue(inviteDoneAfterTofu({ finished: true, leftEarly: false }), '玩完 → 記');
    });

    // 修正 2：中途離開（跳過）→ 沿用既有跳過規則，不記
    suite.test('修正2 (b) 開場豆腐中途離開（跳過）→ 不記（沿用跳過規則）', () => {
        assert.isFalse(inviteDoneAfterTofu({ finished: false, leftEarly: true }), '跳過 → 不記');
        assert.isFalse(inviteDoneAfterTofu({ finished: true, leftEarly: true }), '離開後即使結束也不記');
    });

    // 修正 2：還沒結束就不記
    suite.test('修正2 (c) 還沒結束 → 不記', () => {
        assert.isFalse(inviteDoneAfterTofu({ finished: false, leftEarly: false }), '未結束 → 不記');
    });

    // 修正 3：暗幕擋點擊（cc 元件無法純測，檢查原始碼：匯入 BlockInputEvents，卡片與豆腐層兩處暗幕都掛上）
    suite.test('修正3 結構：卡片與豆腐層暗幕都掛 BlockInputEvents', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/life/cocos/OpeningInviteCard.ts'), 'utf8');
        assert.isTrue(/import \{[^}]*BlockInputEvents[^}]*\} from 'cc'/.test(src), '從 cc 匯入 BlockInputEvents');
        const n = (src.match(/scrim\.addComponent\(BlockInputEvents\)/g) ?? []).length;
        assert.isTrue(n >= 2, `兩處暗幕都掛 BlockInputEvents（實得 ${n}）`);
    });

    // 修正 4：豆腐層有離開鈕（cc 元件無法純測，檢查原始碼：建 LeaveButton、用既有鍵、點了拆層）
    suite.test('修正4 結構：豆腐層有離開鈕（既有 i18n 鍵，點了拆層）', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/life/cocos/OpeningInviteCard.ts'), 'utf8');
        assert.isTrue(src.includes("makeBox(overlay, 'LeaveButton'"), '豆腐層建離開鈕');
        assert.isTrue(src.includes("s.i18n.t('life.shop_roster.leave')"), '沿用既有「離開」鍵');
        assert.isTrue(/onTapButton\(leaveBtn, \(\) => stop\(\)\)/.test(src), '點離開 → 拆層（不呼叫 onFinish）');
    });

    // 修正 5：進行中再按「前往」→ 不再開第二層
    suite.test('修正5 (a) 已在進行中（pending）→ 不再開層', () => {
        assert.isFalse(canOpenTofuLayer({ pending: true }), '進行中 → 不開');
    });

    // 修正 5：沒有進行中 → 可開；拆層或等不到大街時會清回 false
    suite.test('修正5 (b) 沒有進行中 → 可開一層', () => {
        assert.isTrue(canOpenTofuLayer({ pending: false }), '閒置 → 可開');
    });

    return suite;
}
