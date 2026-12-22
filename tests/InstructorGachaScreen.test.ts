/**
 * InstructorGachaScreen.test.ts — 教官池新抽卡路徑的畫面邏輯（PROG-2-12643）
 * 覆蓋：旗標預設關、旗標關時線上行為不變（埠與報價原樣）、確認／取消不扣款、內容已變重新確認、
 * 餘額不足顯示差多少、同一次操作沿用 requestId（寫入失敗重試不重複扣款）、連點防護、結果標記、天井進度、
 * 機率說明頁「還差幾抽」只讀新服務（旗標關不顯示）、錢包讀取。
 */
import { assert, TestSuite } from './TestRunner';
import { cardsInPool, type InstructorCardsFile } from '../assets/scripts/core/gacha/InstructorCardCatalog';
import type { InstructorGachaRules } from '../assets/scripts/core/gacha/InstructorGachaRules';
import { buildInstructorRatePage } from '../assets/scripts/core/gacha/InstructorRatePage';
import {
    InstructorGachaSession, composePullPort, describePulledCard, instructorGachaTestEnabled, isInstructorPullCancelled,
    pityProgressView, readInstructorWallet, parseInstructorTestParams, INSTRUCTOR_TEST_MAX, resultNoticeText, routeQuote, portCostText,
    type InstructorConfirmView, type InstructorGachaUi, type InstructorShortView,
} from '../assets/scripts/core/gacha/InstructorGachaScreen';
import { catalogCardArtGeneralId, isInstructorCatalogCardId } from '../assets/scripts/core/systems/InstructorCardArt';
import { avatarCandidates, configureGeneralArtPaths } from '../assets/scripts/core/systems/GeneralArtPaths';
import { InstructorPullPort, receiptToResults } from '../assets/scripts/core/gacha/InstructorGachaPort';
import { commercialDisplayTier, pickTopGachaResult } from '../assets/scripts/ui/core/GachaResultRanking';
import { instructorCostLine, instructorCostShort, instructorPoolView } from '../assets/scripts/ui/core/InstructorGachaPoolView';
import { GACHA_NODES, GACHA_RATE_NODES } from '../assets/scripts/ui/core/GachaScreenNodes';
import { confirmPanelScale } from '../assets/scripts/ui/components/ConfirmModalLogic';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
const DATA = path.resolve(__dirname, '../assets/resources/data');
function readJson<T>(f: string): T { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')) as T; }

export function createInstructorGachaScreenSuite(): TestSuite {
    const suite = new TestSuite('InstructorGachaScreen');
    const cards = readJson<InstructorCardsFile>('instructor-cards.json');
    const rules = readJson<InstructorGachaRules>('instructor-gacha-rules.json');
    const pool = cardsInPool(rules.pool, cards);
    const jade = rules.cost.jadePerPull;
    /** 十連每一抽靈玉（暫定 1350÷10＝135） */
    const tenJade = rules.cost.jadeTen / rules.pullCount.ten;

    let idSeq = 0;
    function make(wallet: { mentorTickets?: number; gems?: number }, rng: () => number = () => 0.99) {
        idSeq = 0;
        return new InstructorGachaSession({ rules, pool, wallet, rng, newRequestId: () => `req-${++idSeq}` });
    }
    function ui(answers: boolean[], log: { confirms: InstructorConfirmView[]; shorts: InstructorShortView[] }, onConfirm?: () => void): InstructorGachaUi {
        return {
            confirm: async (v) => { log.confirms.push(v); onConfirm?.(); return answers.length ? (answers.shift() as boolean) : true; },
            insufficient: async (v) => { log.shorts.push(v); },
        };
    }
    const newLog = () => ({ confirms: [] as InstructorConfirmView[], shorts: [] as InstructorShortView[] });

    suite.test('旗標預設關；只有網址 instructorGachaTest=1 才開', () => {
        assert.isFalse(instructorGachaTestEnabled(''));
        assert.isFalse(instructorGachaTestEnabled(undefined));
        assert.isFalse(instructorGachaTestEnabled('?x=1'));
        assert.isTrue(instructorGachaTestEnabled('?instructorGachaTest=1'));
        assert.isFalse(instructorGachaTestEnabled('?instructorGachaTest=0', '1'));
    });

    suite.test('旗標關：抽卡埠與報價原樣交回，線上行為不變', () => {
        const base = { handles: (id: string): boolean => id === 'mentor-pool', pull: () => 'old' };
        assert.isTrue(composePullPort(base, null) === base);
        assert.isTrue(composePullPort(null, null) === null);
        let called = 0;
        const quote = (_p: string, _n: number) => { called++; return Promise.resolve({ currency: 'gems', cost: 7 }); };
        return routeQuote('mentor-pool', 1, null, { currency: 'gems', cost: 0 }, quote).then((q) => {
            assert.equals(7, q.cost);
            assert.equals(1, called);
        });
    });

    suite.test('旗標開：只攔教官池，其他池仍走原埠與原報價', async () => {
        const base = { handles: (id: string): boolean => id === 'general-pool', pull: () => 'old' };
        const extra = { handles: (id: string): boolean => id === 'mentor-pool', pull: () => 'new' };
        const port = composePullPort(base, extra) as unknown as { handles(id: string): boolean; pull(a: { poolId: string }): string };
        assert.isTrue(port.handles('mentor-pool'));
        assert.isTrue(port.handles('general-pool'));
        assert.equals('new', port.pull({ poolId: 'mentor-pool' }));
        assert.equals('old', port.pull({ poolId: 'general-pool' }));
        let called = 0;
        const quote = () => { called++; return Promise.resolve({ cost: 7 }); };
        assert.equals(0, (await routeQuote('mentor-pool', 1, extra, { cost: 0 }, quote)).cost);
        assert.equals(7, (await routeQuote('general-pool', 1, extra, { cost: 0 }, quote)).cost);
        assert.equals(1, called);
    });

    suite.test('錢包讀取：教官券 mentorTickets、靈玉 gems，壞值當 0', () => {
        assert.equals(3, readInstructorWallet({ mentorTickets: 3, gems: 1000 }).tickets);
        assert.equals(1000, readInstructorWallet({ mentorTickets: 3, gems: 1000 }).jade);
        const bad = readInstructorWallet({ mentorTickets: -1, gems: Number.NaN });
        assert.equals(0, bad.tickets);
        assert.equals(0, bad.jade);
        assert.equals(0, readInstructorWallet(null).jade);
    });

    suite.test('券足：不跳確認、直接完成', async () => {
        const s = make({ mentorTickets: 1, gems: 0 });
        const log = newLog();
        const r = await s.run(1, ui([], log));
        assert.equals('done', r.status);
        assert.equals(0, log.confirms.length);
        assert.equals(0, s.balances().tickets);
    });

    suite.test('要花靈玉：跳確認列明用幾張券、幾靈玉；取消就不扣', async () => {
        const s = make({ mentorTickets: 4, gems: 10 * tenJade });
        const log = newLog();
        const r = await s.run(10, ui([false], log));
        assert.equals('cancelled', r.status);
        assert.equals(1, log.confirms.length);
        assert.equals(4, log.confirms[0].breakdown.ticketsUsed);
        assert.equals(6 * tenJade, log.confirms[0].breakdown.jadeUsed);
        assert.isFalse(log.confirms[0].changed);
        assert.equals(4, s.balances().tickets);
        assert.equals(10 * tenJade, s.balances().jade);
        assert.equals(0, s.store.receiptCount());
        assert.isTrue(s.pendingRequestId === null);
    });

    suite.test('確認後才扣；結果列出十張', async () => {
        const s = make({ mentorTickets: 4, gems: 10 * tenJade });
        const r = await s.run(10, ui([true], newLog()));
        assert.equals('done', r.status);
        if (r.status !== 'done') return;
        assert.equals(10, r.receipt.cards.length);
        assert.equals(0, s.balances().tickets);
        // 4 張券＋6 抽靈玉（每抽 135）：靈玉剩 10 抽價減 6 抽價
        assert.equals(4 * tenJade, s.balances().jade);
    });

    suite.test('確認視窗開著時餘額變了：提示內容已變並重新確認', async () => {
        const s = make({ mentorTickets: 0, gems: 5 * jade });
        const log = newLog();
        let first = true;
        const r = await s.run(2, ui([true, true], log, () => { if (first) { first = false; s.store.setBalances({ tickets: 1 }); } }));
        assert.equals('done', r.status);
        assert.equals(2, log.confirms.length);
        assert.isFalse(log.confirms[0].changed);
        assert.isTrue(log.confirms[1].changed);
    });

    suite.test('餘額不足：只提示差多少，不扣、不留回執', async () => {
        const s = make({ mentorTickets: 0, gems: jade });
        const log = newLog();
        const r = await s.run(3, ui([], log));
        assert.equals('insufficient', r.status);
        assert.equals(1, log.shorts.length);
        assert.equals(2 * jade, log.shorts[0].shortBy);
        assert.equals(jade, s.balances().jade);
        assert.equals(0, s.store.receiptCount());
    });

    suite.test('同一次操作沿用 requestId：寫入失敗重試不重複扣款', async () => {
        const s = make({ mentorTickets: 0, gems: 5 * jade });
        s.store.failNextCommit = true;
        const log = newLog();
        const r1 = await s.run(1, ui([true, true], log));
        assert.equals('failed', r1.status);
        assert.equals('req-1', s.pendingRequestId);
        assert.equals(5 * jade, s.balances().jade);
        const r2 = await s.run(1, ui([true, true], log));
        assert.equals('done', r2.status);
        assert.equals(1, idSeq);
        assert.equals(4 * jade, s.balances().jade);
        assert.equals(1, s.store.receiptCount());
        assert.isTrue(s.pendingRequestId === null);
        // 下一次新操作才換新編號
        await s.run(1, ui([true], log));
        assert.equals(2, idSeq);
    });

    suite.test('連點防護：處理中再按一次回 busy，只扣一次', async () => {
        const s = make({ mentorTickets: 0, gems: 5 * jade });
        let release: (v: boolean) => void = () => undefined;
        const slow: InstructorGachaUi = {
            confirm: () => new Promise<boolean>((res) => { release = res; }),
            insufficient: async () => undefined,
        };
        const p1 = s.run(1, slow);
        const r2 = await s.run(1, slow);
        assert.equals('busy', r2.status);
        release(true);
        assert.equals('done', (await p1).status);
        assert.equals(4 * jade, s.balances().jade);
        assert.equals(1, idSeq);
    });

    suite.test('抽卡埠：取消丟靜默取消、成功回結果畫面資料', async () => {
        const s = make({ mentorTickets: 0, gems: 5 * jade });
        const log = newLog();
        const answers = [false, true];
        const port = new InstructorPullPort({ session: s, pool, poolId: 'mentor-pool', ui: ui(answers, log) });
        assert.isTrue(port.handles('mentor-pool'));
        assert.isFalse(port.handles('general-pool'));
        let cancelled = false;
        try { await port.pull({ poolId: 'mentor-pool', count: 1 }); } catch (e) { cancelled = isInstructorPullCancelled(e); }
        assert.isTrue(cancelled);
        const out = await port.pull({ poolId: 'mentor-pool', count: 1 });
        assert.equals(1, out.results.length);
        assert.equals(jade, out.spent);
    });

    suite.test('結果標記：新卡、升星前→後、滿星碎片、天井', () => {
        const base = { cardId: 'x', rarity: 'R' as const, byPity: false };
        assert.equals('新', describePulledCard({ ...base, isNew: true, starBefore: null, starAfter: 1, shardsGained: 0 }));
        assert.equals('★2→★3', describePulledCard({ ...base, isNew: false, starBefore: 2, starAfter: 3, shardsGained: 0 }));
        assert.equals('滿星 碎片+15', describePulledCard({ ...base, isNew: false, starBefore: 5, starAfter: 5, shardsGained: 15 }));
        assert.equals('新・天井', describePulledCard({ ...base, isNew: true, starBefore: null, starAfter: 1, shardsGained: 0, byPity: true }));
    });

    suite.test('結果轉成既有結果畫面資料；告知列標明測試與碎片', async () => {
        const s = make({ mentorTickets: 10, gems: 0 }, () => 0.5);
        const r = await s.run(10, ui([], newLog()));
        if (r.status !== 'done') throw new Error('應完成');
        const results = receiptToResults(r.receipt, pool);
        assert.equals(10, results.length);
        assert.isTrue(results.every((e) => e.poolId === 'instructor-gacha-test' && e.general.id.startsWith('ICARD_')));
        assert.isTrue(resultNoticeText(r.receipt).includes('測試'));
    });

    suite.test('結果頁稀有度照抽到的卡，不用武將五維重算（12/22 截圖：SR 卡全標成 R）', async () => {
        const s = make({ mentorTickets: 10, gems: 0 }, () => 0.99); // 全 R，最後一抽保底 SR
        const r = await s.run(10, ui([], newLog()));
        if (r.status !== 'done') throw new Error('should be done');
        const results = receiptToResults(r.receipt, pool);
        const tier: Record<string, string> = { SSR: 'legendary', SR: 'epic', R: 'rare' };
        results.forEach((e, i) => assert.equals(tier[r.receipt.cards[i].rarity], commercialDisplayTier(e)));
        assert.equals('epic', commercialDisplayTier(pickTopGachaResult(results)!));
        assert.equals('epic', commercialDisplayTier(results[9]));
        assert.isTrue(results.every((e) => ((e.general as unknown as { description?: string }).description ?? '') !== ''));
    });

    suite.test('卡池頁欄位改填新規則：50 抽、十連 1350、無 UP；用券混付照報價', () => {
        const base = { texts: { [GACHA_NODES.pityRemain]: '90', chip: '★ 教官系列 · 本期 UP' }, actives: {}, pityRatio: 0, mainCurrency: 'mentorTickets' } as unknown as Parameters<typeof instructorPoolView>[0];
        const line = (c: number, m: number): string => `${c}/${m}`;
        const at = (tickets: number, gems: number, n = 0) => ({ rules, pity: { pullsSinceTop: n }, balances: { tickets, jade: gems } });
        const v = instructorPoolView(base, { guarantee: 'g', eventChip: 'chip' }, at(0, 5000, 5), line, '教官系列');
        const max = rules.pity.hardPity;
        assert.equals(String(max - 5), v.texts[GACHA_NODES.pityRemain]);
        assert.equals(`5/${max}`, v.texts.g);
        assert.equals('教官系列', v.texts.chip);
        assert.equals(String(rules.cost.jadeTen), v.texts[GACHA_NODES.pullTenCost]);
        assert.equals(String(jade), v.texts[GACHA_NODES.pullSingleCost]);
        assert.equals('3%', v.texts[GACHA_RATE_NODES(0).pct]);
        assert.isFalse(v.actives[GACHA_RATE_NODES(3).item]);
        assert.equals(`${6 * tenJade}＋券4`, instructorCostShort(10, at(4, 3000)));
        assert.equals('券10', instructorCostShort(10, at(12, 0)));
        // 靈玉不夠也照寫需要多少，不能變空白
        assert.equals(`${6 * tenJade}＋券4`, instructorCostShort(10, at(4, 0)));
        assert.equals(`教官券 ×4　靈玉 ×${6 * tenJade}`, instructorCostLine(10, at(4, 3000)));
    });

    suite.test('再抽鈕花費：只有教官池走新文字，其他池照原本算', () => {
        const extra = { handles: (id: string) => id === 'mentor-pool', costText: (n: number) => `x${n}`, pull: () => null };
        const port = composePullPort({ handles: (id: string) => id === 'other' } as { handles(id: string): boolean; costText?(n: number, id: string): string | null }, extra);
        assert.equals('x10', portCostText(port, 'mentor-pool', 10));
        assert.equals(null, portCostText(port, 'other', 10));
        assert.equals(null, portCostText(null, 'mentor-pool', 10));
    });

    suite.test('確認視窗放大：不超出畫面，沒指定就維持 1', () => {
        assert.equals(1, confirmPanelScale(undefined, 560, 240, 1080, 2337));
        assert.equals(1.7, confirmPanelScale(1.7, 560, 240, 1080, 2337));
        assert.isTrue(confirmPanelScale(3, 560, 240, 1080, 2337) * 560 <= 1040);
        assert.equals(1, confirmPanelScale(1.7, 335, 240, 375, 667));
    });

    suite.test('天井進度：再 N 抽必出 SSR，隨抽數減少', async () => {
        const s = make({ mentorTickets: 3, gems: 0 }, () => 0.99);
        const before = pityProgressView(s.pity, rules);
        assert.equals(rules.pity.hardPity, before.remaining);
        assert.equals(`再 ${rules.pity.hardPity} 抽必出 SSR`, before.text);
        await s.run(3, ui([], newLog()));
        const after = pityProgressView(s.pity, rules);
        assert.equals(rules.pity.hardPity - 3, after.remaining);
        assert.isTrue(after.ratio > before.ratio);
    });

    suite.test('機率說明頁「還差幾抽」：服務旗標關（null）不顯示；開啟時讀服務天井', async () => {
        const text = (key: string, ...args: string[]): string => (key === 'instructor.gacha.pity.remain' ? `還差${args[0]}` : key);
        const off = buildInstructorRatePage(rules, pool, null, text);
        assert.isFalse(off.rows.some((r) => r.detail.startsWith('還差')));
        const s = make({ mentorTickets: 4, gems: 0 });
        await s.run(4, ui([], newLog()));
        const on = buildInstructorRatePage(rules, pool, s.pity.pullsSinceTop, text);
        assert.isTrue(on.rows.some((r) => r.detail === `還差${rules.pity.hardPity - 4}`));
    });

    suite.test('測試參數：旗標沒開一律忽略；非數字、負數、小數、過大值被擋或夾住', () => {
        assert.equals(0, Object.keys(parseInstructorTestParams('?testGems=500', rules)).length);
        const on = (q: string) => parseInstructorTestParams(`?instructorGachaTest=1&${q}`, rules);
        assert.equals(500, on('testGems=500').gems);
        assert.isTrue(on('testGems=abc').gems === undefined);
        assert.isTrue(on('testGems=-5').gems === undefined);
        assert.isTrue(on('testGems=1.5').gems === undefined);
        assert.isTrue(on('testGems=').gems === undefined);
        assert.equals(INSTRUCTOR_TEST_MAX, on('testGems=99999999').gems);
        assert.isTrue(on('testGems=9999999999999').gems === undefined);
        assert.equals(rules.pity.hardPity - 1, on('testPity=999').pity);
        assert.equals(rules.star.maxStar, on('testStar=99').star);
        assert.equals(3, on('testTickets=3&testStar=0').tickets);
    });

    suite.test('測試參數：testGems 與 testTickets 覆蓋錢包，只進記憶體', () => {
        idSeq = 0;
        const s = new InstructorGachaSession({ rules, pool, wallet: { mentorTickets: 9, gems: 9 }, test: { tickets: 0, gems: 3 * jade }, rng: () => 0.99, newRequestId: () => 'r' });
        assert.equals(0, s.balances().tickets);
        assert.equals(3 * jade, s.balances().jade);
    });

    suite.test('測試參數：testPity 讓天井只差一抽，下一抽必出 SSR 並標天井', async () => {
        const s = new InstructorGachaSession({ rules, pool, wallet: null, test: { tickets: 5, pity: rules.pity.hardPity - 1 }, rng: () => 0.99, newRequestId: () => 'r1' });
        assert.equals(1, pityProgressView(s.pity, rules).remaining);
        const r = await s.run(1, ui([], newLog()));
        if (r.status !== 'done') throw new Error('應完成');
        assert.equals('SSR', r.receipt.cards[0].rarity);
        assert.isTrue(r.receipt.cards[0].byPity);
    });

    suite.test('測試參數：testStar 讓每張卡已持有——中間星等升星、滿星轉碎片', async () => {
        const mk = (star: number) => new InstructorGachaSession({ rules, pool, wallet: null, test: { tickets: 1, star }, rng: () => 0.5, newRequestId: () => 'r' });
        const up = await mk(2).run(1, ui([], newLog()));
        if (up.status !== 'done') throw new Error('應完成');
        assert.equals(2, up.receipt.cards[0].starBefore);
        assert.equals(3, up.receipt.cards[0].starAfter);
        const full = await mk(rules.star.maxStar).run(1, ui([], newLog()));
        if (full.status !== 'done') throw new Error('應完成');
        assert.isTrue(full.receipt.cards[0].shardsGained > 0);
        assert.isTrue(full.receipt.shardsGained > 0);
    });

    suite.test('結果頭像：ICARD_* 換成 personId 去載圖；列出每張卡是否有現成頭像檔', () => {
        const root = path.resolve(__dirname, '..');
        configureGeneralArtPaths(readJson('general-art-paths.json'));
        const missing: string[] = [];
        for (const c of cards.cards) {
            assert.isTrue(isInstructorCatalogCardId(c.cardId), c.cardId);
            const artId = catalogCardArtGeneralId(c.cardId, cards.cards);
            assert.equals(c.personId ?? c.cardId, artId);
            const has = avatarCandidates(artId).some((rel) => fs.existsSync(path.join(root, 'assets/resources', `${rel}.png`)));
            if (!has) missing.push(`${c.cardId}(${c.name})`);
        }
        // eslint-disable-next-line no-console
        console.log(`      [頭像] 沒有現成頭像檔（走剪影）${missing.length} 張：${missing.join('、')}`);
        for (const must of ['ICARD_ZHAO_YUN', 'ICARD_ZHEN_MI', 'ICARD_CAI_WENJI', 'ICARD_HUANG_YUEYING']) {
            assert.isFalse(missing.some((m) => m.startsWith(must + '(')), `${must} 應有頭像`);
        }
        assert.equals('ICARD_UNKNOWN', catalogCardArtGeneralId('ICARD_UNKNOWN', cards.cards));
        assert.equals('zhao-yun', catalogCardArtGeneralId('zhao-yun', cards.cards));
    });

    return suite;
}
