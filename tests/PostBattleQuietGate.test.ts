// @spec-source → 總 PM 裁決 12/16：戰後回大廳靜默閘
/**
 * PostBattleQuietGate.test.ts — 戰後首次回大廳只留俘虜處置；日報／季報／紅顏來信進信箱；紅顏池展示略過。
 * Unity 對照：EditMode Test，純邏輯。
 */
import { assert, TestSuite } from './TestRunner';
import { entryPopupAction,
    LOBBY_ENTRY_ORDER, clearReturnFromBattle, decideLobbyEntry, isReturnFromBattle, markReturnFromBattle, planLobbyEntry, type LobbyEntryPopup,
} from '../assets/scripts/core/systems/PostBattleQuietGate';
import { appendSeasonDigest, buildDailyDigestNote, buildOfferDigestNote, normalizeSeasonDigest } from '../assets/scripts/core/systems/SeasonDigest';
import { buildDigestRows } from '../assets/scripts/ui/components/mind/SeasonDigestView';

function assertSame(actual: unknown, expected: unknown): void {
    assert.equals(JSON.stringify(expected), JSON.stringify(actual));
}

export function createPostBattleQuietGateSuite(): TestSuite {
    const suite = new TestSuite('PostBattleQuietGate (戰後靜默閘)');
    const all: LobbyEntryPopup[] = [...LOBBY_ENTRY_ORDER];

    suite.test('不是剛打完：五個彈窗全部照舊依序開，不進信箱不略過', () => {
        const plan = planLobbyEntry(all, false);
        assertSame(plan.openNow, ['dailyReport', 'seasonChronicle', 'openingOffer', 'redFaceShowcase', 'prisoner']);
        assert.equals(plan.mailbox.length, 0);
        assert.equals(plan.skip.length, 0);
    });

    suite.test('剛打完：只留俘虜處置；日報／季報／來信進信箱；紅顏池展示略過', () => {
        const plan = planLobbyEntry(all, true);
        assertSame(plan.openNow, ['prisoner']);
        assertSame(plan.mailbox, ['dailyReport', 'seasonChronicle', 'openingOffer']);
        assertSame(plan.skip, ['redFaceShowcase']);
    });

    suite.test('沒有俘虜時剛打完不留任何彈窗；待彈清單有重複或亂序也依固定順序去重', () => {
        const plan = planLobbyEntry(['openingOffer', 'dailyReport', 'dailyReport'], true);
        assert.equals(plan.openNow.length, 0);
        assertSame(plan.mailbox, ['dailyReport', 'openingOffer']);
        assert.equals(decideLobbyEntry('prisoner', true), 'openNow');
    });

    suite.test('進大廳日報／來信：戰後收信箱優先；轉向重載略過；其餘照舊彈', () => {
        assert.equals('mailbox', entryPopupAction(true, false));
        assert.equals('mailbox', entryPopupAction(true, true));
        assert.equals('skip', entryPopupAction(false, true));
        assert.equals('openNow', entryPopupAction(false, false));
    });

    suite.test('戰後旗標：mark 後可重複查詢、clear 後恢復；預設不是戰後', () => {
        clearReturnFromBattle();
        assert.isFalse(isReturnFromBattle());
        markReturnFromBattle();
        assert.isTrue(isReturnFromBattle());
        assert.isTrue(isReturnFromBattle(), '查詢不清旗標，季報／日報／來信各自查詢都要一致');
        clearReturnFromBattle();
        assert.isFalse(isReturnFromBattle());
    });

    suite.test('信箱紀要：日報、來信可寫入、同 id 不重複、讀檔正規化保留、行列可開', () => {
        const daily = buildDailyDigestNote(1, '2026-12-16');
        const offer = buildOfferDigestNote(1);
        let list = appendSeasonDigest([], daily);
        list = appendSeasonDigest(list, daily);
        list = appendSeasonDigest(list, offer);
        assert.equals(list.length, 2, '同一天日報只一則');
        const back = normalizeSeasonDigest(JSON.parse(JSON.stringify(list)));
        assertSame(back.map((n) => n.kind), ['daily', 'offer']);
        const rows = buildDigestRows(back);
        assert.isTrue(rows.every((r) => r.canOpen), '日報與來信都能點「去看看」');
        assert.isTrue(rows.find((r) => r.id === daily.id)!.text.includes('2026-12-16'));
    });

    return suite;
}
