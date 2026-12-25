/**
 * AcademyShopMobileLayout 單元測試（純 TS，不依賴 cc）。學府商店直式版面。
 * 1. 直式（390×844、412×892、360×640、實際 1080×1920）：5 列全部放得下，每列都有 shopbuy:<i>
 * 2. 字級：標題 ≥ 20、其餘文字 ≥ 17；按鈕高 ≥ 60；所有節點不出框
 * 3. 返回鈕（右上）與關閉鈕同動作（shopclose）；翻頁、分頁鈕照原動作送出
 * 4. 價格與購買規則不動：價格字串、原價、購買鈕停用狀態原樣顯示
 * 5. 空列時顯示空白文字、不畫購買鈕
 * 6. AcademyMobilePanels 商店分支接上新版面（覆蓋面板仍回傳非 null，動作不變）
 */
import { assert, TestSuite } from './TestRunner';
import { academyShopMobileScreen } from '../assets/scripts/ui/coreux/AcademyShopMobileLayout';
import { academyMobilePanelScreen } from '../assets/scripts/ui/coreux/AcademyMobilePanels';
import type { SessionShopInput, SessionShopRow, AcademySessionExtra, AcademySessionPageView } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import type { AcademyMobileData, AcademyStatKey } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import type { MobileArt } from '../assets/scripts/ui/coreux/AcademyMobileLayout';
import type { UxButton, UxItem } from '../assets/scripts/ui/coreux/UxDraw';

/** 直式實際尺寸：三種手機邏輯尺寸＋實際解析度 1080×1920 */
const PHONES: ReadonlyArray<readonly [number, number]> = [[390, 844], [412, 892], [360, 640], [1080, 1920]];
const ZERO = { left: 0, right: 0, top: 0, bottom: 0 };
const TITLE_SIZE_MIN = 20;
const TEXT_MIN = 17;
const TAP_MIN = 60;

function row(i: number, patch: Partial<SessionShopRow> = {}): SessionShopRow {
    return { name: `戰法${i}`, price: `${30 + i} 點`, orig: i % 2 === 0 ? `原價 ${40 + i} 點` : '', note: `提示 Lv${i}（-${i}%）`, reason: '', actionLabel: '學習', actionEnabled: true, ...patch };
}

function shop(n: number, patch: Partial<SessionShopInput> = {}): SessionShopInput {
    return {
        title: '學識點商店', balance: '學識點 284', seasonLine: '本季折扣 20%（學堂 2 級）　本季已花 40／200',
        tabs: [
            { action: 'shopTabTactic', label: '買戰法', on: true },
            { action: 'shopTabFacility', label: '升學堂', on: false },
            { action: 'shopTabSpend', label: '花用明細', on: false },
        ],
        rows: Array.from({ length: n }, (_, i) => row(i)),
        empty: '目前沒有可學的戰法', pageInfo: '第 1／2 頁',
        prev: { action: 'shopPagePrev', label: '上一頁', enabled: false },
        next: { action: 'shopPageNext', label: '下一頁', enabled: true },
        close: { action: 'shopClose', label: '關閉', enabled: true },
        ...patch,
    };
}

function buttons(items: UxItem[]): UxButton[] {
    return items.filter((i): i is UxButton => i.k === 'button');
}

function checkInFrame(items: UxItem[], w: number, h: number, tag: string): void {
    for (const it of items) {
        if (it.k === 'box' && it.style === 'cover') continue;
        if (it.k === 'image') continue;
        assert.isTrue(it.x >= -0.5 && it.y >= -0.5 && it.x + it.w <= w + 0.5 && it.y + it.h <= h + 0.5, `${tag} 節點出框：${it.k} ${JSON.stringify(it).slice(0, 90)}`);
    }
}

const ART: MobileArt = {
    sceneOf: (s) => [`life/scenes/${s}`],
    courseIconOf: (s) => [`icons/${s}`],
    studentHeroOf: (id) => [`hero/${id}`],
    studentShadowOf: () => 'hero/shadow',
    studentHeadOf: () => [],
};
const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const NO_I18N = (): undefined => undefined;

function mobile(): AcademyMobileData {
    return {
        studentId: 'da-qiao', studentName: '大喬', turnNo: 8, turnsLeft: 28, energy: 80, energyMax: 100,
        stats: STATS.map((stat, i) => ({ stat, name: stat, value: 60 + i, grade: 'D' })),
        knowledge: 284, statCap: 500,
        courses: STATS.map((stat) => ({ stat, name: stat, gain: 10, failPct: 0, bonusPct: 0, burst: false, mentors: [] })),
        mentors: [],
    };
}

function extra(patch: Partial<AcademySessionExtra>): AcademySessionExtra {
    return {
        energyLine: '', hintLine: '', notice: '', guide: '',
        courses: STATS.map((stat) => ({ action: `course:${stat}`, label: stat, detail: '', sub: '', rainbow: false, selected: false, enabled: true, stat })),
        panel: null, shop: null, shopEntry: { label: '商店', enabled: true, visible: true },
        ...patch,
    } as AcademySessionExtra;
}

export function createAcademyShopMobileLayoutSuite(): TestSuite {
    const suite = new TestSuite('學府商店直式版面（AcademyShopMobileLayout）');

    suite.test('直式：五列全部放得下，每列都有 shopbuy:<i>（四種尺寸）', () => {
        for (const [w, h] of PHONES) {
            const s = academyShopMobileScreen(w, h, ZERO, shop(5), '返回');
            const tag = `${w}x${h}`;
            assert.isTrue(s.frame.portrait, `${tag} 應為直式`);
            const bs = buttons(s.items);
            for (let i = 0; i < 5; i++) {
                assert.isTrue(bs.some((b) => b.action === `shopbuy:${i}`), `${tag} 第 ${i} 列購買鈕不見了`);
            }
        }
    });

    suite.test('字級：標題 ≥ 20、其餘文字 ≥ 17；按鈕高 ≥ 60；節點不出框', () => {
        for (const [w, h] of PHONES) {
            const s = academyShopMobileScreen(w, h, ZERO, shop(5), '返回');
            const tag = `${w}x${h}`;
            for (const it of s.items) {
                if (it.k === 'text') {
                    const min = it.text.startsWith('學識點商店') ? TITLE_SIZE_MIN : TEXT_MIN;
                    assert.isTrue(it.size >= min, `${tag} 字級太小：${it.text} ${it.size}`);
                }
            }
            for (const b of buttons(s.items)) {
                assert.isTrue(b.h >= TAP_MIN, `${tag} 按鈕太矮：${b.name} ${b.h}`);
            }
            checkInFrame(s.items, s.frame.w, s.frame.h, tag);
        }
    });

    suite.test('返回鈕與關閉鈕同動作（shopClose）；翻頁、分頁動作照原樣送出', () => {
        const s = academyShopMobileScreen(390, 844, ZERO, shop(3), '返回');
        const bs = buttons(s.items);
        assert.equals(bs.find((b) => b.name === 'MobileBack')?.action ?? '', 'shopClose');
        assert.equals(bs.find((b) => b.name === 'MobileShopClose')?.action ?? '', 'shopClose');
        assert.equals(bs.find((b) => b.name === 'MobileShopNext')?.action ?? '', 'shopPageNext');
        assert.equals(bs.find((b) => b.name === 'MobileShopPrev')?.action ?? '', 'shopPagePrev');
        assert.isTrue(bs.some((b) => b.action === 'shopTabFacility'));
        assert.isTrue(bs.find((b) => b.name === 'MobileShopPrev')?.disabled === true, '第一頁上一頁應停用');
    });

    suite.test('價格與購買規則照引擎結果顯示：停用鈕仍停用、原價與原因都在', () => {
        const rows = [
            row(0, { actionEnabled: false, actionLabel: '點數不足', reason: '點數不足，還差 10 點', note: '' }),
            row(1),
        ];
        const s = academyShopMobileScreen(390, 844, ZERO, shop(0, { rows }), '返回');
        const texts = s.items.filter((i): i is Extract<UxItem, { k: 'text' }> => i.k === 'text').map((t) => t.text);
        assert.isTrue(texts.some((t) => t.includes('點數不足，還差 10 點')), '原因應顯示');
        assert.isTrue(texts.some((t) => t.includes('原價 40 點')), '原價應顯示');
        const bs = buttons(s.items);
        assert.isTrue(bs.find((b) => b.name === 'MobileShopBuy0')?.disabled === true);
        assert.isTrue(!bs.find((b) => b.name === 'MobileShopBuy1')?.disabled);
    });

    suite.test('空列：顯示空白提示、不畫購買鈕', () => {
        const s = academyShopMobileScreen(390, 844, ZERO, shop(0, { rows: [], empty: '目前沒有可學的戰法' }), '返回');
        assert.isTrue(s.items.some((i) => i.k === 'text' && i.text === '目前沒有可學的戰法'));
        assert.isTrue(!buttons(s.items).some((b) => b.action.startsWith('shopbuy:')));
    });

    suite.test('覆蓋面板的商店分支接上新版面：回傳非 null，返回與關閉同動作', () => {
        const mob = mobile();
        const view = {} as unknown as AcademySessionPageView;
        const s = academyMobilePanelScreen(390, 844, ZERO, view, extra({ shop: shop(2) }), mob, {
            art: ART, lookup: NO_I18N, helpOpen: false, helpTitle: '', helpBody: '', helpClose: '關閉',
        });
        assert.isTrue(s !== null, '商店應回傳覆蓋面板');
        const bs = buttons(s!.items);
        assert.isTrue(bs.some((b) => b.action === 'shopbuy:0'));
        assert.equals(bs.find((b) => b.name === 'MobileBack')?.action ?? '', 'shopClose');
        assert.isTrue(bs.every((b) => b.h >= TAP_MIN));
    });

    return suite;
}
