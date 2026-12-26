/**
 * 年終賞賜結算當下入帳：同年只入一次、畫面重建補開、入帳失敗可重領、不同局分開。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { collectYearEndOutcome, retryYearEndCredit, settleYearEnd, unwatchedCeremonyYear, yearEndSettlementOf } from '../assets/scripts/core/systems/YearEndSettlement';
import type { YearEndClaimOutcome } from '../assets/scripts/core/systems/YearEndCeremonyReward';
import type { YearEndRankingResult } from '../assets/scripts/core/systems/YearEndRankingService';

const result = (year: number) => ({ year, playerRank: 1 }) as unknown as YearEndRankingResult;
const outcome = (ok: boolean, silver: number): YearEndClaimOutcome => ({ ok, alreadyClaimed: false, silver, gems: 1, silverBalance: null });

export function createYearEndSettlementSuite(): TestSuite {
    const suite = new TestSuite('YearEndSettlement (年終賞賜不可消失)');

    suite.test('結算當下就入帳；收下只顯示那次結果，不重送', async () => {
        let credited = 0;
        const entry = settleYearEnd('a', 1, () => result(1), async () => { credited++; return outcome(true, 500); });
        assert.equals(1, credited);
        assert.isTrue(entry === yearEndSettlementOf('a'));
        const shown = await collectYearEndOutcome(entry, entry.result, async () => { credited++; return outcome(true, 0); });
        assert.equals(500, shown.silver);
        assert.equals(1, credited);
    });

    suite.test('讀回舊檔重跑同一年：重新算榜、重新送入帳', () => {
        let built = 0, credited = 0;
        const run = () => settleYearEnd('r', 1, () => { built++; return result(1); }, async () => { credited++; return outcome(true, 500); });
        run();
        run();
        assert.equals('2,2', [built, credited].join());
    });

    suite.test('沒看完的典禮補得開，看完就不重播；別局看不到', () => {
        const entry = settleYearEnd('b', 2, () => result(2), async () => outcome(true, 1));
        assert.equals(2, unwatchedCeremonyYear('b'));
        assert.equals(0, unwatchedCeremonyYear('other'));
        assert.isTrue(yearEndSettlementOf('other') === null);
        entry.watched = true;
        assert.equals(0, unwatchedCeremonyYear('b'));
    });

    suite.test('結算時沒全部入帳：收下時再領一次，金額合併', async () => {
        const entry = settleYearEnd('c', 3, () => result(3), async () => outcome(false, 100));
        const shown = await collectYearEndOutcome(entry, entry.result, async () => outcome(true, 40));
        assert.isTrue(shown.ok);
        assert.equals(140, shown.silver);
    });

    suite.test('接線：歲末事件就入帳、重建補開、播完記號', () => {
        const read = (file: string) => fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/scenes', file), 'utf8');
        const scene = read('LobbyScene.ts');
        assert.isTrue(scene.includes('seasonPanels.settleYearEndReward(this._seasonPanelsCtx, year)'));
        assert.isTrue(/_startLobbyWire\(\);\s*this\._bindYearEndReward\(\);/.test(scene), '入帳訂閱要在大廳就緒時掛上');
        assert.isTrue(/_keepOpeningOnTop\(\);\s*this\._reopenUnwatchedCeremony\(\);/.test(scene), '背景面板掛好後要補開');
        assert.isTrue(/year > session\.lastCeremonyYear\) return;\s*this\._pendingCeremonyYear = year;\s*this\._openYearEndCeremony\(\);/.test(scene));
        assert.isTrue(read('lobby/LobbySeasonPanels.ts').includes('settlement.watched = true'));
    });

    suite.test('進大廳重試：手上那次失敗就重送；成功過不重複發', async () => {
        let calls = 0;
        const result = { year: 1 } as never;
        const credit = async () => ({ ok: ++calls > 1, alreadyClaimed: false, silver: calls > 1 ? 100 : 0, gems: 0, silverBalance: null });
        const entry = settleYearEnd('retry-a', 1, () => result, credit);
        await retryYearEndCredit('retry-a', { year: 1, score: 10 }, 2, () => result, credit);
        assert.equals(2, calls);
        assert.isTrue((await entry.claim).ok);
        await retryYearEndCredit('retry-a', { year: 1, score: 10 }, 2, () => result, credit);
        assert.equals(2, calls);
    });

    suite.test('重開遊戲後：只補前一年；沒有典禮分數或更早的年份不補', async () => {
        const rebuilt: number[] = [];
        const credit = async () => ({ ok: true, alreadyClaimed: false, silver: 0, gems: 0, silverBalance: null });
        const rebuild = (year: number) => { rebuilt.push(year); return { year } as never; };
        await retryYearEndCredit('retry-b', null, 3, rebuild, credit);
        await retryYearEndCredit('retry-b', { year: 1, score: 10 }, 3, rebuild, credit);
        await retryYearEndCredit('retry-b', { year: 2, score: 10 }, 3, rebuild, credit);
        await retryYearEndCredit('retry-b', { year: 2, score: 10 }, 3, rebuild, credit);
        assert.equals('2', rebuilt.join());
    });

    suite.test('重開後：發過的、或紀錄滿了無法確認的，不重送', async () => {
        let calls = 0;
        const credit = async () => { calls++; return { ok: true, alreadyClaimed: false, silver: 0, gems: 0, silverBalance: null }; };
        await retryYearEndCredit('retry-c', { year: 2, score: 10 }, 3, () => ({ year: 2 }) as never, credit, () => false);
        assert.equals(0, calls);
    });

    return suite;
}
