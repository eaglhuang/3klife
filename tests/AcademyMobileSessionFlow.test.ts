/**
 * AcademyMobileSessionFlow 單元測試（純 TS，不依賴 cc）。
 * 目前涵蓋：手機版覆蓋面板（AcademyMobilePanels）。
 * 1. 商店、選單、清談手牌、外出結果、說明各自有動作、返回鈕動作同關閉動作
 * 2. 所有按鈕高 ≥ 60，且都在畫面安全區內
 * 3. 沒有覆蓋面板時回 null（走一般手機版）
 * 尚未涵蓋：第一下選取／第二下 train、演出完才換新值、演出例外不卡、離頁 dispose（需先把控制流程抽成不依賴 cc 的控制器）。
 */
import { assert, TestSuite } from './TestRunner';
import { academyMobilePanelScreen } from '../assets/scripts/ui/coreux/AcademyMobilePanels';
import type { AcademySessionExtra, AcademySessionPageView } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import type { AcademyMobileData, AcademyStatKey } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import type { MobileArt } from '../assets/scripts/ui/coreux/AcademyMobileLayout';
import type { UxButton, UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const ART: MobileArt = {
    sceneOf: (s) => [`life/scenes/${s}`],
    courseIconOf: (s) => [`icons/${s}`],
    studentHeroOf: (id) => [`hero/${id}`],
    studentShadowOf: () => 'hero/shadow',
    studentHeadOf: () => [],
};
const NO_I18N = (): undefined => undefined;
const VIEW = {} as unknown as AcademySessionPageView;
const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];

function mobile(): AcademyMobileData {
    return {
        studentId: 'da-qiao', studentName: '大喬', turnNo: 8, turnsLeft: 28, energy: 80, energyMax: 100,
        stats: STATS.map((stat, i) => ({ stat, name: stat, value: 60 + i, grade: 'D' })),
        knowledge: 284, statCap: 500,
        courses: STATS.map((stat) => ({ stat, name: stat, gain: 10, failPct: 0, bonusPct: 0, burst: false, mentors: [] })),
        mentors: [],
    };
}

/** 基本資料（每個面板測試只改自己要的欄位） */
function base(patch: Partial<AcademySessionExtra>): AcademySessionExtra {
    return {
        energyLine: '', hintLine: '', notice: '', guide: '',
        courses: STATS.map((stat) => ({ action: `course:${stat}`, label: stat, detail: '', sub: '', rainbow: false, selected: false, enabled: true, stat })),
        panel: null, shop: null, shopEntry: { label: '商店', enabled: true, visible: true },
        ...patch,
    } as AcademySessionExtra;
}

const SHOP: AcademySessionExtra['shop'] = {
    title: '技能提示', balance: '284', seasonLine: '春', tabs: [{ action: 'shoptab:a', label: '甲', on: true }],
    rows: [{ name: '技能甲', price: '40', orig: '', note: '說明', reason: '', actionLabel: '買', actionEnabled: true }],
    empty: '', pageInfo: '1/1',
    prev: { action: 'shopprev', label: '上', enabled: false },
    next: { action: 'shopnext', label: '下', enabled: false },
    close: { action: 'shopclose', label: '關閉', enabled: true },
};

function run(w: number, h: number, ex: AcademySessionExtra, helpOpen = false) {
    return academyMobilePanelScreen(w, h, { left: 0, right: 0, top: 0, bottom: 0 }, VIEW, ex, mobile(), {
        art: ART, lookup: NO_I18N, helpOpen, helpTitle: '說明', helpBody: '說明內文', helpClose: '關閉',
    });
}

function buttons(items: UxItem[]): UxButton[] {
    return items.filter((i): i is UxButton => i.k === 'button');
}

export function createAcademyMobileSessionFlowSuite(): TestSuite {
    const suite = new TestSuite('AcademyMobileSessionFlow (學府手機版覆蓋面板)');

    suite.test('商店：每列有 shopbuy:<i>，關閉與右上返回同動作，按鈕高 ≥ 60', () => {
        const s = run(390, 844, base({ shop: SHOP }));
        assert.isTrue(s !== null);
        const bs = buttons(s!.items);
        assert.isTrue(bs.some((b) => b.action === 'shopbuy:0'));
        assert.isTrue(bs.some((b) => b.action === 'shopclose'));
        const back = bs.find((b) => b.name === 'MobileBack');
        assert.equals(back?.action ?? '', 'shopclose');
        assert.isTrue(bs.every((b) => b.h >= 60));
    });

    suite.test('選單：列動作照原樣送出，關閉鈕與返回同動作', () => {
        const s = run(390, 844, base({
            menu: { title: '學識帳本', lines: ['一行'], rows: [{ action: 'outing:park', title: '公園', desc: '散步', effect: '心情+1', reason: '', enabled: true }], close: { action: 'menu', label: '關閉', enabled: true } },
        }));
        assert.isTrue(s !== null);
        const bs = buttons(s!.items);
        assert.isTrue(bs.some((b) => b.action === 'outing:park'));
        assert.equals(bs.find((b) => b.name === 'MobileBack')?.action ?? '', 'menu');
        assert.isTrue(bs.every((b) => b.h >= 60));
    });

    suite.test('清談手牌：每張牌與每顆按鈕都送原本的 action，按鈕高 ≥ 60', () => {
        const s = run(390, 844, base({
            panel: {
                title: '清談', body: '選一張', cards: [{ action: 'card:0', label: '牌甲', enabled: true, effect: '+2' }],
                buttons: [{ action: 'debate', label: '開談', enabled: true }, { action: 'skip', label: '略過', enabled: true }],
            },
        }));
        assert.isTrue(s !== null);
        const bs = buttons(s!.items);
        assert.isTrue(bs.some((b) => b.action === 'card:0'));
        assert.isTrue(bs.some((b) => b.action === 'debate'));
        assert.isTrue(bs.every((b) => b.h >= 60));
    });

    suite.test('外出結果：關閉送 outingresult，？送 outinghelp', () => {
        const s = run(390, 844, base({
            outingResult: { heading: '外出', title: '公園', line: '散步', placeIconKey: 'park', chips: [{ group: 'text', key: '', text: '+1' }], encounter: '', helpOpen: false, helpBody: '', closeLabel: '收下' },
        }));
        assert.isTrue(s !== null);
        const bs = buttons(s!.items);
        assert.isTrue(bs.some((b) => b.action === 'outingresult'));
        assert.isTrue(bs.some((b) => b.action === 'outinghelp'));
        assert.isTrue(bs.every((b) => b.h >= 60));
    });

    suite.test('說明面板開著：關閉與返回都送 help；沒有覆蓋面板回 null', () => {
        const s = run(390, 844, base({}), true);
        assert.isTrue(s !== null);
        const bs = buttons(s!.items);
        assert.equals(bs.find((b) => b.name === 'MobileHelpClose')?.action ?? '', 'help');
        assert.equals(bs.find((b) => b.name === 'MobileBack')?.action ?? '', 'help');
        assert.isTrue(run(390, 844, base({})) === null);
    });

    suite.test('覆蓋面板的按鈕都在畫面內', () => {
        const s = run(390, 844, base({ shop: SHOP }));
        assert.isTrue(s !== null);
        for (const b of buttons(s!.items)) {
            assert.isTrue(b.x >= 0 && b.y >= 0 && b.x + b.w <= 390 && b.y + b.h <= 844, `按鈕超出畫面：${b.name}`);
        }
    });

    return suite;
}
