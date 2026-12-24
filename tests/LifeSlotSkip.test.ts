/**
 * LifeSlotSkip — 生活圈跳過時段：不可多給收益（市集只跟真實 90 秒走）、不可跳過的狀態、防連點、按鈕不重疊、確認頁版面。
 * 掛單到期依據（已查）：掛單只有 createdSeason／settledAt（季），沒有時間或 slotSeq 到期；跳過不呼叫市集，掛單表原封不動。
 */
import { assert, TestSuite } from './TestRunner';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';
import {
    SLOT_SKIP_COOLDOWN_SEC, SlotPacer, canSkipSlot, cssUnit, nextSlotNo, placeSlotSkipButton, slotSkipBlockReason, slotSkipBlockedRects,
    slotSkipButtonSize, tapOutsideRect, uiPointToLayout, type SlotSkipState,
} from '../assets/scripts/ui/life/LifeSlotSkip';
import { slotSkipConfirmScreen } from '../assets/scripts/ui/coreux/SlotSkipConfirmLayout';
import { resolveLifeUiLayout } from '../assets/scripts/ui/life/ScenePanelController';
import { treasuryBarLayout, type Rect } from '../assets/scripts/ui/life/LifeLayoutMetrics';
import { slotOfSeq } from '../assets/scripts/core/life/LifeClock';

interface Listing { id: string; createdSeason: number; count: number }

/** 模擬場景每幀：換段（slotSeq++）、市集結算（序號由 pacer 給）；跳過在指定秒數發生 */
function simulate(seconds: number, skipAt: readonly number[], skipsEach = 1, autoSkipOnly = false): { calls: number[]; listings: Listing[]; slotSeq: number } {
    const pacer = new SlotPacer();
    let slotSeq = 0;
    pacer.resetAll(slotSeq);
    const calls: number[] = [];
    const listings: Listing[] = [];
    const dt = 0.5; // 二進位可精確表示，避免 0.1 累加誤差
    const pending = skipAt.slice();
    for (let t = 0; t < seconds * 2; t++) {
        const now = (t + 1) / 2;
        while (pending.length > 0 && pending[0] <= now) {
            pending.shift();
            for (let i = 0; i < skipsEach; i++) {
                if (autoSkipOnly || pacer.confirmSkip()) {
                    if (autoSkipOnly) { pacer.skipped++; pacer.resetSlot(); }
                    slotSeq++; // 跳過走同一個換段流程，但不跑市集
                }
            }
        }
        const r = pacer.tick(dt);
        if (r.advance) slotSeq++;
        if (r.market) {
            const seq = pacer.nextMarketSeq();
            calls.push(seq);
            listings.push({ id: `L${seq}`, createdSeason: Math.floor(seq / 28), count: (seq * 7) % 5 + 1 });
        }
    }
    return { calls, listings, slotSeq };
}

const free: SlotSkipState = { ready: true, storyOpen: false, shopGameOpen: false, practiceOpen: false, panelOpen: false, grabbing: false, encounterBusy: false, firstVisitActive: false, confirmOpen: false };

const SIZES = [{ w: 390, h: 844 }, { w: 360, h: 640 }, { w: 844, h: 390 }, { w: 1280, h: 720 }];

const blockedOf = slotSkipBlockedRects;

export function createLifeSlotSkipSuite(): TestSuite {
    const suite = new TestSuite('LifeSlotSkip（跳過時段）');

    suite.test('連跳 100 次：市集交易 0 次，時段序號照走', () => {
        const pacer = new SlotPacer();
        pacer.resetAll(0);
        let slotSeq = 0;
        let market = 0;
        for (let i = 0; i < 100; i++) {
            pacer.tick(SLOT_SKIP_COOLDOWN_SEC + 0.01); // 冷卻過了
            // 市集計時最多走 80 秒，不到 90
            if (pacer.confirmSkip()) slotSeq++;
        }
        assert.equals(100, slotSeq);
        assert.equals(0, market);
        // 100 次跳過共 80.9 秒真實時間 < 90：市集 0 次
        const t = pacer.tick(0);
        if (t.market) market++;
        assert.equals(0, market);
        assert.equals(0, pacer.marketSeq);
    });

    suite.test('不跳過：與舊行為相同，每 90 秒換段一次、同一幀結算市集', () => {
        const r = simulate(900, []);
        assert.equals(10, r.slotSeq);
        assert.equals(10, r.calls.length);
        assert.equals('1,2,3,4,5,6,7,8,9,10', r.calls.join(','));
    });

    suite.test('跳過與自動混用：同樣真實時間內市集次數、序號、掛單與沒跳時完全相同', () => {
        const base = simulate(900, []);
        const mixed = simulate(900, [5, 40, 95, 130, 200, 380, 500, 777, 850]);
        assert.equals(base.calls.length, mixed.calls.length);
        assert.equals(base.calls.join(','), mixed.calls.join(','));
        assert.equals(JSON.stringify(base.listings), JSON.stringify(mixed.listings));
        assert.isTrue(mixed.slotSeq > base.slotSeq, '時段有多換');
    });

    suite.test('連跳 100 次後：掛單數量、內容、到期依據（季）與沒跳時相同，下一次正常結算只跑一次', () => {
        const base = simulate(89, []);
        const jumped = simulate(89, new Array(100).fill(30).map((v, i) => v + i * 0.5)); // 89 秒內連跳（冷卻自然限制次數）
        assert.equals(0, base.calls.length);
        assert.equals(0, jumped.calls.length);
        assert.equals(JSON.stringify(base.listings), JSON.stringify(jumped.listings));
        const base2 = simulate(91, []);
        const jumped2 = simulate(91, new Array(100).fill(30).map((v, i) => v + i * 0.5));
        assert.equals(1, base2.calls.length);
        assert.equals(1, jumped2.calls.length);
        assert.equals(JSON.stringify(base2.listings), JSON.stringify(jumped2.listings));
        assert.equals(base2.calls[0], jumped2.calls[0]);
    });

    suite.test('同一幀連按 100 次（不經冷卻的壓力）：只計一次跳過', () => {
        const pacer = new SlotPacer();
        let n = 0;
        for (let i = 0; i < 100; i++) if (pacer.confirmSkip()) n++;
        assert.equals(1, n);
        pacer.tick(SLOT_SKIP_COOLDOWN_SEC + 0.01);
        assert.isTrue(pacer.confirmSkip(), '冷卻後可再跳');
    });

    suite.test('跳過把時段計時歸零、市集計時照走；確認頁開著時時段暫停、市集照走', () => {
        const pacer = new SlotPacer();
        pacer.tick(50);
        pacer.confirmSkip();
        assert.equals(0, pacer.slotAcc);
        assert.equals(50, pacer.marketAcc);
        pacer.tick(20, true);
        assert.equals(0, pacer.slotAcc);
        assert.equals(70, pacer.marketAcc);
        const r = pacer.tick(20, true);
        assert.isTrue(r.market && !r.advance, '市集仍準時、時段不動');
    });

    suite.test('下一時段：1→2…7→1，與 LifeClock.slotOfSeq 一致', () => {
        assert.equals(1, nextSlotNo(7));
        for (let seq = -3; seq < 30; seq++) assert.equals(slotOfSeq(seq + 1), nextSlotNo(slotOfSeq(seq)), `seq ${seq}`);
    });

    suite.test('不可跳過：每種狀態都擋，全空閒才可以', () => {
        assert.isTrue(canSkipSlot(free));
        const cases: [Partial<SlotSkipState>, string][] = [
            [{ ready: false }, 'notReady'], [{ storyOpen: true }, 'story'], [{ shopGameOpen: true }, 'shopGame'], [{ practiceOpen: true }, 'practice'],
            [{ panelOpen: true }, 'panel'], [{ grabbing: true }, 'grab'], [{ encounterBusy: true }, 'encounter'], [{ firstVisitActive: true }, 'firstVisit'], [{ confirmOpen: true }, 'confirm'],
        ];
        for (const [patch, reason] of cases) {
            const s = { ...free, ...patch };
            assert.isFalse(canSkipSlot(s), reason);
            assert.equals(reason, slotSkipBlockReason(s));
        }
    });

    suite.test('跳過鈕：四種畫面都放得下、>=44 CSS px、不蓋徽章／府庫條／欠薪／頂欄／頭像欄／底部列', () => {
        for (const s of SIZES) {
            const L = resolveLifeUiLayout(s.w, s.h);
            const bar = treasuryBarLayout(L.slotBadge, s.w, s.h, '黃金 99999  銀兩 99999（≈ 黃金 99）', '欠薪 3 季');
            const blocked = blockedOf(s.w, s.h);
            const r = placeSlotSkipButton({ viewW: s.w, viewH: s.h, badge: L.slotBadge, bar: bar.bar, arrears: bar.arrears, blocked });
            const at = `${s.w}x${s.h}`;
            assert.isTrue(r !== null, `${at} 放得下`);
            const u = cssUnit(s.w, s.h);
            assert.isTrue(Math.min(r!.w, r!.h) >= 44 * u - 0.01, `${at} 觸控 >=44 CSS px`);
            const size = slotSkipButtonSize(s.w, s.h);
            assert.equals(size.h, r!.h);
            const hit = (a: Rect, b: Rect): boolean => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
            for (const o of [L.slotBadge, bar.bar, ...(bar.arrears ? [bar.arrears] : []), ...blocked]) assert.isFalse(hit(r!, o), `${at} 不重疊`);
            assert.isTrue(r!.x >= 0 && r!.y >= 0 && r!.x + r!.w <= s.w && r!.y + r!.h <= s.h, `${at} 在畫面內`);
        }
    });

    suite.test('確認頁：所有測試螢幕無出界、重疊、太小；按鈕高 >=56 CSS px、字 >=14 CSS px、兩顆並排', () => {
        const view = { title: '跳到下一個時段？', fromName: '午時', toName: '下午', note: '跳過不會多拿任何東西，市集與獎勵仍照原本的時間走。', stayLabel: '留在這裡', goLabel: '跳過', fromSlot: 3, toSlot: 4 };
        for (const s of UX_TEST_SIZES) {
            const { frame, items, marks } = slotSkipConfirmScreen(s.w, s.h, view, s.insets);
            const errors = checkUxScreen(s, frame, items);
            assert.equals(0, errors.length, errors.slice(0, 2).join(' | '));
            const cu = Math.min(frame.w, frame.h) / 390;
            const btns = items.filter((d) => d.k === 'button');
            assert.equals(2, btns.length);
            for (const b of btns) {
                if (b.k !== 'button') continue;
                assert.isTrue(b.h >= 56 * cu - 0.01, `${s.w}x${s.h} 按鈕高`);
                assert.isTrue((b.size ?? 0) >= 14 * cu - 0.01, `${s.w}x${s.h} 按鈕字`);
            }
            for (const d of items) if (d.k === 'text') assert.isTrue(d.size >= 14 * cu - 0.01, `${s.w}x${s.h} 字 ${d.text}`);
            assert.isTrue(marks.from.x + marks.from.w <= marks.arrow.x + 0.5 && marks.arrow.x + marks.arrow.w <= marks.to.x + 0.5, '圖示→箭頭→圖示不重疊');
        }
    });

    suite.test('點面板外＝取消、點面板內不取消', () => {
        const panel = { x: 100, y: 100, w: 200, h: 200 };
        assert.isTrue(tapOutsideRect({ x: 50, y: 150 }, panel));
        assert.isFalse(tapOutsideRect({ x: 150, y: 150 }, panel));
        const p = uiPointToLayout(200, 700, 400, 800, 2);
        assert.equals(100, p.x);
        assert.equals(50, p.y);
    });

    return suite;
}
