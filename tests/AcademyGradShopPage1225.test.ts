/**
 * AcademyGradShopPage1225.test.ts — 學府結業「期末加點」手機版子頁：全清單、已買打勾變淡、底列剩餘點數與完成鈕、
 * 已買不可重複扣點（扣點照舊存帳本）。
 */
import { TestSuite, assert } from './TestRunner';
import { academyGradScreen, type AcademyGradShopItem, type AcademyGradView } from '../assets/scripts/ui/coreux/AcademyGradLayout';
import type { UxButton, UxItem, UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { academyGraduationShopItems } from '../assets/scripts/ui/core/AcademyGraduationView';
import { AcademyGraduationController } from '../assets/scripts/ui/core/AcademyGraduationController';
import { previewSeasonBuyFromSnapshot } from '../assets/scripts/core/systems/nurture/AcademySkillBuyEntry';
import { createKnowledgeLedger, earnKnowledge, type AcademyKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { SnapshotSeasonBuyRow } from '../assets/scripts/core/systems/nurture/AcademySkillBuyEntry';

const BASE_VIEW: AcademyGradView = {
    title: '學府・結業',
    subtitle: '小曹',
    heroName: '小曹',
    heroId: 'xiao-cao',
    grade: 'A',
    scoreLabel: '結業評級分 700（A）',
    stats: [
        { label: '武力', value: 70, pct: 70, key: 'str' },
        { label: '統率', value: 64, pct: 64, key: 'lea' },
        { label: '智力', value: 88, pct: 88, key: 'int' },
        { label: '政治', value: 52, pct: 52, key: 'pol' },
        { label: '魅力', value: 91, pct: 91, key: 'cha' },
    ],
    tactics: [],
    tacticsLimit: '',
    factors: [],
    factorsLimit: '',
    closeLabel: '收下',
    backLabel: '返回',
};

function shopItems(n: number, boughtIdx: number[]): AcademyGradShopItem[] {
    return Array.from({ length: n }, (_, i) => ({
        idx: i,
        name: `戰法${i}`,
        price: `學費 ${10 + i}`,
        note: i % 2 === 0 ? '折扣 20%' : '',
        bought: boughtIdx.includes(i),
        affordable: true,
    }));
}

function shopView(items: AcademyGradShopItem[], page = 0): AcademyGradView {
    return {
        ...BASE_VIEW,
        result: {
            lines: [],
            recapLabel: '回顧與典禮',
            recap: [],
            gainsLabel: '本年收穫',
            moreLabel: '看全部',
            shop: { label: '買戰法', balance: '剩餘學識點 500', rows: [], empty: '', items, doneLabel: '完成' },
            panel: 'shop',
            page,
        },
    };
}

function buttonsOf(items: UxItem[]): UxButton[] { return items.filter((i): i is UxButton => i.k === 'button'); }
function textsOf(items: UxItem[]): UxText[] { return items.filter((i): i is UxText => i.k === 'text'); }

function fakeRow(id: string, over: Partial<SnapshotSeasonBuyRow>): SnapshotSeasonBuyRow {
    return {
        id, tier: 'small', price: 40, affordable: true, blockedReason: 'none',
        previewPrice: 40, seasonDiscountPct: 0, hintLevel: 0, ...over,
    } as SnapshotSeasonBuyRow;
}

const CANDIDATES = [
    { id: 'TAC_BUY_A', tier: 'small' as const, hintLevel: 0 },
    { id: 'TAC_BUY_B', tier: 'small' as const, hintLevel: 0 },
    { id: 'TAC_LEARNED', tier: 'small' as const, hintLevel: 0 },
];

function ledgerOf(points: number): AcademyKnowledgeLedger {
    const r = earnKnowledge(createKnowledgeLedger(), 'course', points);
    if (!r.ok) throw new Error('入帳失敗');
    return r.ledger;
}

function priceOf(snapshot: AcademyStateSnapshot, id: string): number {
    const rows = previewSeasonBuyFromSnapshot(snapshot, null, () => null, { purchasesThisSeason: 0, candidates: CANDIDATES, secretIds: [] });
    return rows.find((r) => r.id === id)?.price ?? -1;
}

export function createAcademyGradShopPageSuite(): TestSuite {
    const suite = new TestSuite('AcademyGradShopPage (期末加點手機版子頁)');

    suite.test('清單：已買列不可按、變淡有打勾；可買列按鈕高 ≥ 56 且序號對應 buy:N', () => {
        const s = academyGradScreen(390, 844, shopView(shopItems(6, [1, 3])));
        const names = buttonsOf(s.items).map((b) => b.name);
        assert.isFalse(names.includes('GradBuy1'), '已買列不應可按');
        assert.isFalse(names.includes('GradBuy3'), '已買列不應可按');
        assert.isTrue(names.includes('GradBuy0') && names.includes('GradBuy2'));
        for (const b of buttonsOf(s.items).filter((x) => x.name.startsWith('GradBuy'))) {
            assert.isTrue(b.h >= 56, `列高不足：${b.name} ${b.h}`);
            assert.isTrue(b.action === `buy:${b.name.replace('GradBuy', '')}`, `動作對不上：${b.name} ${b.action}`);
        }
        const checks = s.items.filter((i) => i.k === 'shape');
        assert.isTrue(checks.length >= 2, '已買列要畫勾（程式畫的 shape）');
    });

    suite.test('底列：左剩餘學識點、右下大鈕「完成」（高 ≥ 44）、返回在右上', () => {
        const s = academyGradScreen(390, 844, shopView(shopItems(3, [])));
        const fw = s.frame.w;
        const fh = s.frame.h;
        const done = buttonsOf(s.items).find((b) => b.name === 'GradShopDone');
        assert.isTrue(!!done, '缺完成鈕');
        if (!done) return;
        assert.equals('完成', done.label ?? '');
        assert.isTrue(done.h >= 44, `完成鈕太矮：${done.h}`);
        assert.isTrue(fw - (done.x + done.w) <= 16 && fh - (done.y + done.h) <= 16, '完成鈕要貼右下');
        const balance = textsOf(s.items).find((t) => t.text.includes('剩餘學識點'));
        assert.isTrue(!!balance, '缺剩餘學識點');
        if (balance) {
            assert.isTrue(balance.x < done.x, '剩餘點數應在左側');
            assert.isTrue(balance.y > fh / 2, '剩餘點數應在底列');
        }
        const back = buttonsOf(s.items).find((b) => b.name === 'GradBack');
        assert.isTrue(!!back && back.x > fw / 2 && back.y < 100, '返回要在右上');
    });

    suite.test('清單可翻頁：項目多時出現下一頁鈕；文字不出畫面、字不小於 16', () => {
        const s = academyGradScreen(390, 844, shopView(shopItems(14, [0])));
        assert.isTrue(buttonsOf(s.items).some((b) => b.name === 'GradPageNext'), '缺下一頁');
        const { w: fw, h: fh } = s.frame;
        for (const t of textsOf(s.items)) {
            assert.isTrue(t.x >= -0.5 && t.y >= -0.5 && t.x + t.w <= fw + 0.5 && t.y + t.h <= fh + 0.5, `出界：${t.text}`);
            assert.isTrue(t.size >= 16, `字太小：${t.text} ${t.size}`);
        }
    });

    suite.test('期末加點列：折扣提示與學費來自列資料，已學會列不含折扣字', () => {
        const items = academyGraduationShopItems([
            fakeRow('TAC_T1', { seasonDiscountPct: 20, hintLevel: 2, price: 32 }),
            fakeRow('TAC_T2', { blockedReason: 'learned', affordable: false, price: 0 }),
            fakeRow('TAC_T3', { affordable: false, blockedReason: 'insufficient', price: 90 }),
        ]);
        assert.equals(3, items.length);
        assert.isTrue(items[0].note.includes('提示 Lv2') && items[0].note.includes('折扣 20%'), items[0].note);
        assert.isTrue(items[0].price.includes('32'), items[0].price);
        assert.isTrue(items[1].bought && items[1].note === '', '已學會列應標已買、無折扣字');
        assert.isFalse(items[2].affordable);
        assert.equals(2, items[2].idx);
    });

    suite.test('控制器：已買不可重複扣點；扣點照舊寫回帳本；剩餘點數顯示隨之更新', async () => {
        let view: AcademyGradView | null = null;
        const granted: string[] = [];
        const saved: AcademyKnowledgeLedger[] = [];
        const snapshot = { graduated: true, childId: 'g1', knowledgeLedger: ledgerOf(500), learnedTactics: ['TAC_LEARNED'] } as unknown as AcademyStateSnapshot;
        const ctrl = new AcademyGraduationController({
            mountHost: async () => { throw new Error('測試不掛載'); },
            graduate: async () => ({
                general: { id: 'g1', name: '小曹', learnedTactics: [] },
                grade: 'A', statTotal: 700, newTactics: [], traits: [], careerMark: undefined,
            } as never),
            view: () => ({ tacticName: (id: string) => `名:${id}` }),
            toast: () => undefined,
            shop: {
                candidates: () => CANDIDATES,
                grantTactic: async (_g, id) => { granted.push(id); return true; },
                saveLedger: async (_g, l) => { saved.push(l); },
            },
            mobilePage: (v) => { view = v; },
        });
        await ctrl.show('g1', snapshot);
        const first = view as AcademyGradView | null;
        const items = first?.result?.shop?.items ?? [];
        assert.equals(3, items.length, '全清單應含所有候選（含已學會）');
        assert.isTrue(items[2].bought && !items[0].bought, '已學會列應標已買');
        assert.contains(first?.result?.shop?.balance ?? '', '500');

        assert.isFalse(await ctrl.buyRow(2), '已學會列不可買');
        assert.equals(0, granted.length);

        const price = priceOf(snapshot, 'TAC_BUY_A');
        assert.isTrue(price > 0 && price <= 500, `價格異常：${price}`);
        assert.isTrue(await ctrl.buyRow(0), '第一次買應成功');
        assert.equals(1, granted.length);
        assert.equals(1, saved.length, '應寫回一次帳本');
        assert.equals(500 - price, saved[0].balance, '扣點數要等於學費');
        const afterFirst = view as AcademyGradView | null;
        assert.contains(afterFirst?.result?.shop?.balance ?? '', String(500 - price), '剩餘點數顯示要更新');
        assert.isTrue(afterFirst?.result?.shop?.items?.[0].bought === true, '買過的列要打勾');

        assert.isFalse(await ctrl.buyRow(0), '同一戰法第二次不可再買');
        assert.equals(1, granted.length, '不應再授予');
        assert.equals(1, saved.length, '不應再扣點、存檔');
        assert.equals(500 - price, saved[0].balance);
    });

    return suite;
}
