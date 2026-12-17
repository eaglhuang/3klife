import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { bondingPairScreen } from '../assets/scripts/ui/coreux/BondingPairLayout';
import {
    ANCESTOR_SEATS, BONDING_PAIR_SWITCH, detailSections, freshBondingPairState, paginateSections, stepPage, tabAfter, togglesPotential,
    type BondingPairState,
} from '../assets/scripts/ui/coreux/BondingPairModel';
import { bondingPairText } from '../assets/scripts/ui/coreux/BondingPairText';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import type { BondingView } from '../assets/scripts/ui/core/BondingSetupController';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = bondingPairText();

/** 一份接近真實的 getView() 結果（文字、開關、按鈕可按狀態都照控制器的 key 命名） */
const view = (more: Partial<BondingView> = {}, texts: Record<string, string> = {}): BondingView => ({
    fatherId: 'g1', motherId: 'g2', mode: 'Standard', sageIds: ['s1'],
    texts: {
        bondTitle: '結緣配置', bondNotice: '', fatherName: '父方：趙雲', fatherInfo: '28 歲 · 精力 80 / 100 · 親傳 1 / 3', fatherPager: '1 / 2',
        motherName: '母方：孫尚香', motherInfo: '24 歲 · 精力 90 / 100 · 親傳 0 / 3', motherPager: '1 / 1',
        rumorRouteLabel: '路線：不限', yuedanFilterLabel: '只看月旦評', modeChip: '標準結緣', epEstimate: '評價 中上', epDetail: '基礎 50 · 人脈 +4',
        conceptionLabel: '受孕率 42%', eligibilityLabel: '可結緣', inbreedingLabel: '血緣：3 代內無共同祖先', costLabel: '花費 黃金 300、趙雲精力 20、孫尚香精力 20',
        confirmBondLabel: '確認結緣', pedigreeProbeLine: '', probePedigreeLabel: '譜牒密考（2 券）', probeHiddenLabel: '隱藏血脈（3 券）',
        cycleProbeStatLabel: '細查維度：武', probeFatherStatLabel: '細查', probeMotherStatLabel: '細查', compactLabel: '合譜：不用', factorCapLabel: '',
        sageRemarkLines: '名士說：此人可託大事', sageLine0: '「先看血脈再看將才。」', kinshipLampLine: '血緣燈：綠', oracleTokenLabel: '求籤令 ×0',
        fatherFactors: '因子：勇、謀', motherFactors: '因子：仁', factorStage: '發現度 2',
        fatherPotentialHead: '趙雲 的潛力', motherPotentialHead: '孫尚香 的潛力',
        fatherPotentialName0: '武', fatherPotentialValue0: '第 3 階', motherPotentialName0: '智', motherPotentialValue0: '第 2 階',
        fatherTree0: '趙雲之父', fatherTree1: '趙雲之母', fatherTree2: '趙父之父', motherTree0: '孫堅', motherTree1: '吳夫人',
        ...texts,
    },
    fills: { fatherPotentialP0: 0.6, fatherPotentialA0: 0.2, motherPotentialP0: 0.4, motherPotentialA0: 0 },
    actives: {
        bondPanel: true, bondEmptyHint: false, btnGoBeautyGacha: false, potentialPanel: true, estimateBox: true, statProbeLine: true,
        btnPotential: true, btnCompact: true, btnYuedanFilter: true, btnCycleProbeStat: true, btnProbeFatherStat: true, btnProbeMotherStat: true,
        sageRow0: true, fatherTree0: true, fatherTree1: true, fatherTree2: true, fatherTreeFrame0: true, motherTree0: true, motherTree1: true,
        fatherPotentialP0: true, motherPotentialP0: true,
    },
    enabled: { btnConfirmBond: true, btnProbePedigree: true, btnProbeHidden: true, btnRumorRoute: true, btnPrevFather: true, btnNextFather: true, btnPrevMother: false, btnNextMother: false },
    ...more,
});

const buttons = (items: readonly UxItem[]) => items.filter((d): d is Extract<UxItem, { k: 'button' }> => d.k === 'button');

function makePage(log: string[], v: BondingView) {
    const { BondingPairPage } = require('../assets/scripts/ui/coreux/BondingPairPage');
    const page = Object.create(BondingPairPage.prototype);
    page._t = t;
    page._view = v;
    page._state = freshBondingPairState();
    page._handlers = { onButton: (id: string) => { log.push(id); } };
    page._page = { node: { active: true, isValid: true }, show() { }, hide() { log.push('hide'); }, render() { } };
    return page as { act(action: string): void; state: BondingPairState; setView(v: BondingView): void };
}

export function createCoreUxBondingPairSuite(): TestSuite {
    const suite = new TestSuite('CoreUxBondingPair（結緣新畫面 PROG-2-12476）');

    suite.test('開關預設關；舊的結緣小窗仍是預設入口', () => {
        assert.isFalse(BONDING_PAIR_SWITCH.enabled);
    });

    suite.test('父母各 14 格祖先（2＋4＋8）；分頁與潛力切換的規則', () => {
        assert.equals(14, ANCESTOR_SEATS);
        assert.equals('detail', tabAfter('main', 'detail'));
        assert.equals('main', tabAfter('detail', 'detail'));
        assert.equals('ancestors', tabAfter('detail', 'ancestors'));
        assert.isTrue(togglesPotential('main', 'potential'));
        assert.isTrue(togglesPotential('potential', 'detail'));
        assert.isFalse(togglesPotential('detail', 'ancestors'));
    });

    suite.test('細看段落：空段落不列；分頁不拆段，單段過高自成一頁', () => {
        const secs = detailSections([{ title: '因子', lines: ['', '  '] }, { title: '血緣', lines: ['血緣：無'] }]);
        assert.equals(1, secs.length);
        assert.equals('血緣', secs[0].title);
        assert.equals('0,1|2', paginateSections([40, 40, 300], 100).map((p) => p.join(',')).join('|'));
        assert.equals(0, stepPage(1, 1, 2));
        assert.equals(1, stepPage(0, -1, 2));
    });

    suite.test('直屏與橫屏、各分頁、確認視窗、空名單，全部通過畫面檢查', () => {
        const states: [BondingPairState, BondingView][] = [
            [{ tab: 'main', page: 0, pages: 1, confirm: false }, view()],
            [{ tab: 'detail', page: 0, pages: 1, confirm: false }, view()],
            [{ tab: 'ancestors', page: 0, pages: 1, confirm: false }, view()],
            [{ tab: 'potential', page: 0, pages: 1, confirm: false }, view()],
            [{ tab: 'main', page: 0, pages: 1, confirm: false }, view({ fatherId: null, motherId: null, actives: { bondEmptyHint: true, btnGoBeautyGacha: true }, enabled: { btnConfirmBond: false, btnGoBeautyGacha: true } }, { bondEmptyHint: '目前沒有可結緣的武將', btnGoBeautyGachaLabel: '前往【紅顏天香】延攬' })],
        ];
        const errors: string[] = [];
        for (const size of UX_TEST_SIZES) states.forEach(([s, v], i) => {
            const { frame, items } = bondingPairScreen(size.w, size.h, v, { ...s }, t, size.insets);
            errors.push(...checkUxScreen(size, frame, items).map((e) => `[${i}] ${e}`));
        });
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('確認視窗：有是／否兩顆鈕，費用句照控制器的 costLabel', () => {
        const { items } = bondingPairScreen(390, 844, view(), { tab: 'main', page: 0, pages: 1, confirm: true }, t);
        const names = buttons(items).map((b) => b.action);
        assert.isTrue(names.includes('yes') && names.includes('no'));
        assert.isTrue(items.some((d) => d.k === 'text' && d.text.includes('花費 黃金 300')));
    });

    suite.test('空名單：有提示與前往延攬鈕；沒有父母的頭像', () => {
        const v = view({ fatherId: null, motherId: null, actives: { bondEmptyHint: true, btnGoBeautyGacha: true }, enabled: { btnConfirmBond: false, btnGoBeautyGacha: true } }, { bondEmptyHint: '目前沒有可結緣的武將', btnGoBeautyGachaLabel: '前往【紅顏天香】延攬' });
        const { items } = bondingPairScreen(1920, 886, v, freshBondingPairState(), t);
        assert.isTrue(buttons(items).some((b) => b.action === 'btn:btnGoBeautyGacha'));
        assert.equals(0, items.filter((d) => d.k === 'head').length);
    });

    suite.test('確認結緣：控制器不可按時不開確認；確認後才交給宿主 btnConfirmBond', () => {
        const log: string[] = [];
        const page = makePage(log, view({ enabled: { btnConfirmBond: false } }));
        page.act('confirm:open');
        assert.equals(false, page.state.confirm);
        page.setView(view());
        page.act('confirm:open');
        assert.isTrue(page.state.confirm);
        page.act('no');
        assert.isFalse(page.state.confirm);
        assert.equals('', log.join(','));
        page.act('confirm:open');
        page.act('yes');
        assert.equals('btnConfirmBond', log.join(','));
    });

    suite.test('看潛力進出各叫一次控制器的 btnPotential；返回鍵先回主畫面，主畫面才關閉', () => {
        const log: string[] = [];
        const page = makePage(log, view());
        page.act('tab:potential');
        page.act('tab:detail');
        assert.equals('btnPotential,btnPotential', log.join(','));
        log.length = 0;
        page.act('tab:ancestors');
        page.act('back');
        assert.equals('', log.join(','));
        page.act('back');
        assert.equals('btnCloseBond', log.join(','));
    });

    suite.test('按鈕動作照控制器原 id 交回；名士占卜與提親機率也走原鈕', () => {
        const log: string[] = [];
        const page = makePage(log, view());
        page.act('btn:btnOpenOracle');
        page.act('btn:btnProposalOdds');
        page.act('btn:btnPrevFather');
        assert.equals('btnOpenOracle,btnProposalOdds,btnPrevFather', log.join(','));
    });

    suite.test('文字與按鈕來源：頁面只讀 view，不寫開發說明字，不在程式裡寫死數值', () => {
        const src = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/coreux/BondingPairLayout.ts'), 'utf8');
        assert.isFalse(/TODO|FIXME|開發用|僅供測試/.test(src));
        assert.isFalse(/黃金\s*\d|精力\s*-?\d/.test(src));
    });
    return suite;
}
