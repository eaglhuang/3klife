/**
 * CampaignConfirmGuard.test.ts — 出征／宣戰確認窗：不疊在主鈕上；開窗 0.5 秒內不收確定
 */
import { assert, TestSuite } from './TestRunner';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { campaignBoard, type CampaignBoardState } from '../assets/scripts/ui/coreux/CampaignLayout';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { UX_TEST_SIZES } from './coreux/uxScreenCheck';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

const t = rivalText();
const nations = createRivalWorld().nations;
const state = (over: Partial<CampaignBoardState>): CampaignBoardState => ({
    nations, leader: () => ({ id: 'cao-cao', name: '曹操' }), selected: nations[0].id, scroll: 0, gold: 0,
    squad: [{ id: 'g', name: '甲', str: 90, int: 90, lea: 90 }], left: null, wanted: null, confirming: false, note: '', ...over,
});
type Button = Extract<UxItem, { k: 'button' }>;
const find = (items: UxItem[], name: string): Button => items.find((i): i is Button => i.k === 'button' && i.name === name)!;
const hits = (a: Button, b: Button): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function page() {
    const { CampaignPage } = require('../assets/scripts/ui/coreux/CampaignPage');
    const { ConfirmGate } = require('../assets/scripts/core/systems/ConfirmGate');
    const clock = { now: 1000 };
    let sorties = 0;
    const p: any = Object.create(CampaignPage.prototype);
    Object.assign(p, {
        _confirmGate: new ConfirmGate({ minGapMs: 500, now: () => clock.now }),
        _busy: false, _drag: { dragged: false }, _confirming: false, _page: { render: () => undefined },
        _pick: () => 'sortie', _sortie: async () => { sorties++; }, _run: (step: () => Promise<void>) => step(),
    });
    const act = (action: string, afterMs: number): void => { clock.now += afterMs; p._act(action); };
    return { p, act, sorties: () => sorties };
}

export function createCampaignConfirmGuardSuite(): TestSuite {
    const suite = new TestSuite('征伐確認窗防誤按');

    suite.test('各比例、含安全區：確認窗兩顆鈕都不疊主鈕，且沒跑出畫面上緣', () => {
        const sizes: Array<{ w: number; h: number; insets?: any }> = [...UX_TEST_SIZES];
        for (let w = 1440; w <= 2640; w += 30) sizes.push({ w, h: 1080 });
        for (let h = 1440; h <= 2640; h += 60) sizes.push({ w: 1080, h });
        const bad: string[] = [];
        for (const size of sizes) {
            for (const wanted of [null, 'war'] as const) {
                const allied = nations.map((n, i) => (i ? n : { ...n, allied: true }));
                const { frame, items } = campaignBoard(size.w, size.h, state({ nations: allied, wanted, confirming: true }), t, size.insets);
                const main = find(items, 'BtnRivalMain');
                for (const name of ['BtnConfirmYes', 'BtnConfirmNo']) {
                    if (hits(main, find(items, name))) bad.push(`${size.w}x${size.h} ${wanted ?? 'sortie'} ${name}`);
                }
                const box = items.filter((i) => i.k === 'box' && i.style === 'row').pop() as { y: number };
                if (box.y < frame.safe.y) bad.push(`${size.w}x${size.h} ${wanted ?? 'sortie'} 超出上緣`);
            }
        }
        assert.equals('', bad.join(' | '));
    });

    suite.test('窗子讓位後，出征頭像那塊還放得下（高度至少留原本的一半）', () => {
        const short: string[] = [];
        for (let w = 1440; w <= 2640; w += 30) {
            const { items } = campaignBoard(w, 1080, state({ confirming: true }), t);
            const box = items.filter((i) => i.k === 'box' && i.style === 'row').pop() as { h: number };
            // 頭像那塊＝視窗高度減掉固定的上下內容（96＋68＋兩行 108＋40＋116）
            if (box.h - 428 < 100) short.push(`${w}: ${box.h - 428}`);
        }
        assert.equals('', short.join(' | '));
    });

    suite.test('開窗後連點「確定」10 下（每 150ms）不出征；停手 900ms 再按才 1 次', () => {
        const r = page();
        r.act('main', 0);
        for (let i = 0; i < 10; i++) r.act('yes', 150);
        assert.equals(0, r.sorties());
        r.act('yes', 900);
        assert.equals(1, r.sorties());
    });

    suite.test('關掉確認窗再開，0.5 秒重新起算；「再想想」隨時收', () => {
        const r = page();
        r.act('main', 0);
        r.act('no', 0);
        assert.equals(false, r.p._confirming);
        r.act('main', 900);
        r.act('yes', 100);
        assert.equals(0, r.sorties());
    });

    return suite;
}
