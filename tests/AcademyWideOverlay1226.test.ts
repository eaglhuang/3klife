/**
 * 學府橫拿「提示商店」與「清談手牌」（1226-e）：走修業頁自己的開頁函式，
 * 畫布尺寸照實機（方向設計尺寸＋縮放策略）算出「1 設計單位＝幾個 css px」後驗收。
 */
import { assert, TestSuite } from './TestRunner';
import { ResolutionPolicy } from 'cc';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { ACADEMY_MOBILE_PORTRAIT_TOP_RATIO, setAcademyMobileToastOn, setAcademyMobileToastTopRatio } from '../assets/scripts/core/systems/ToastPlacement';
import { openAcademySessionPage } from '../assets/scripts/ui/coreux/AcademySessionPage';
import type { AcademySessionExtra, SessionShopInput, SessionShopRow } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { MAIN_GLAZE } from '../assets/scripts/ui/coreux/AcademyMobileSkin';
import type { UxButton, UxFrame, UxItem } from '../assets/scripts/ui/coreux/UxDraw';

/** 含打包版扣掉瀏海安全區後的尺寸（812×375→718×354、892×412→798×391） */
const PHONES: ReadonlyArray<readonly [number, number]> = [[812, 375], [892, 412], [718, 354], [798, 391]];
const NO_INSET = { left: 0, right: 0, top: 0, bottom: 0 };
const NOTCH = { left: 47, right: 47, top: 0, bottom: 21 };

/** 手機畫面 fw×fh（css）→ 畫布可見設計尺寸與換算倍率 */
function canvas(fw: number, fh: number): { width: number; height: number; css: number } {
    const [dw, dh] = fw > fh ? [1920, 1080] : [1080, 1920];
    const policy = pickResolutionPolicy(fw, fh, dw, dh);
    const css = policy === ResolutionPolicy.FIXED_WIDTH ? fw / dw : policy === ResolutionPolicy.FIXED_HEIGHT ? fh / dh : Math.min(fw / dw, fh / dh);
    return { width: fw / css, height: fh / css, css };
}

const ROW: SessionShopRow = { name: '火燒連營', price: '18 點', orig: '原價 27 點', note: '提示 Lv2（-20%） 折扣 10%', reason: '', actionLabel: '學習', actionEnabled: true };

function shop(patch: Partial<SessionShopInput> = {}): SessionShopInput {
    return {
        title: '學識點商店', balance: '學識點 62', seasonLine: '本季折扣 10%（學堂 2 級）　本季已花 30／200',
        tabs: [
            { action: 'shop:shopTabTactic', label: '買戰法', on: true },
            { action: 'shop:shopTabFacility', label: '升學堂', on: false },
            { action: 'shop:shopTabSpend', label: '花用明細', on: false },
        ],
        rows: [ROW, ROW, ROW, { ...ROW, actionEnabled: false, reason: '點數不足，還差 4 點' }, ROW],
        empty: '', pageInfo: '第 1／2 頁',
        prev: { action: 'shop:shopPagePrev', label: '上一頁', enabled: false },
        next: { action: 'shop:shopPageNext', label: '下一頁', enabled: true },
        close: { action: 'shop:shopClose', label: '關閉', enabled: true },
        ...patch,
    };
}

const cards = [0, 1, 2, 3, 4].map((i) => ({ kind: ['SKY', 'EARTH', 'PEOPLE'][i % 3], action: `card:${i}`, label: `${i < 2 ? '✔ ' : ''}借東風${i}\n${(i % 3) + 1}★ 辯力 ${i + 3}`, enabled: true }));
const DEBATE = {
    title: '清談大會：選 3 張策論牌（已選 2 張）', body: '', cards,
    buttons: [{ action: 'debate', label: '出牌', enabled: false }, { action: 'skip', label: '略過', enabled: false }],
};
const PENDING = { title: '新得借東風：點選手牌換掉，或放棄新牌', body: '', cards, buttons: [{ action: 'decline', label: '放棄新牌', enabled: true }] };

function extra(patch: Partial<AcademySessionExtra>): AcademySessionExtra {
    return {
        energyLine: '', hintLine: '', notice: '', guide: '', courses: [], panel: null, shop: null,
        shopEntry: { label: '商店', enabled: true, visible: true },
        mobile: {
            studentId: 'zhao-yun', studentName: '趙雲', turnNo: 5, turnsLeft: 31, energy: 78, energyMax: 100, knowledge: 62, statCap: 500,
            stats: [], courses: [], mentors: [],
        },
        ...patch,
    };
}

type Screen = { frame: UxFrame; items: UxItem[] };

function open(ex: () => AcademySessionExtra) {
    let draw!: (size: object) => Screen;
    let press!: (action: string) => void;
    const acts: string[] = [];
    let left = 0;
    const node = { isValid: true, on: () => undefined, destroy: () => undefined, getChildByName: () => null, addChild: () => undefined };
    openAcademySessionPage({} as never, {
        load: () => ({ seasonNo: 2, currentWeek: 1, mentorName: '水鏡先生', dialogue: '', canTrain: true, canRest: true, extra: ex() }),
        lookup: () => undefined, onAct: (a: string) => { acts.push(a); }, onLeave: () => { left++; },
    } as never, true, ((_p: unknown, _n: string, d: typeof draw, on: typeof press) => {
        draw = d; press = on;
        return { node, show: () => undefined, render: () => undefined, hide: () => undefined };
    }) as never);
    return {
        acts,
        left: () => left,
        press: (action: string) => press(action),
        screen: (width: number, height: number, insets = NO_INSET): Screen => draw({ width, height, insets, portrait: height > width }),
    };
}

const buttons = (s: Screen): UxButton[] => s.items.filter((i): i is UxButton => i.k === 'button');
const enabledActions = (s: Screen): string[] => buttons(s).filter((b) => !b.disabled).map((b) => b.action);
const named = (s: Screen, name: string): UxButton => {
    const b = buttons(s).find((x) => x.name === name);
    if (!b) throw new Error(`沒有 ${name}`);
    return b;
};

/** 鈕 ≥44、字 ≥12 css px、鈕不重疊不出安全區；只有一顆藍釉主鈕且在右下，返回在左下 */
function check(tag: string, s: Screen, css: number, backName: string, mainName: string | null): void {
    const k = s.frame.scale * css;
    const bs = buttons(s);
    const safe = s.frame.safe;
    for (const i of s.items) {
        if (i.k === 'button') {
            assert.isTrue(i.h * k >= 44 - 0.01 && i.w * k >= 44 - 0.01, `${tag} ${i.name} ${(i.w * k).toFixed(1)}×${(i.h * k).toFixed(1)}`);
            assert.isTrue(i.x >= safe.x - 0.5 && i.y >= safe.y - 0.5 && i.x + i.w <= safe.x + safe.w + 0.5 && i.y + i.h <= safe.y + safe.h + 0.5, `${tag} ${i.name} 出安全區`);
            if (i.label) assert.isTrue((i.size ?? 0) * k >= 12, `${tag} ${i.name} 字`);
            if (i.sub) assert.isTrue((i.subSize ?? 0) * k >= 12, `${tag} ${i.name} 副字`);
        }
        if (i.k === 'text') {
            const size = i.wrap ? i.size : Math.min(i.size, i.h / 1.25);
            assert.isTrue(size * k >= 12, `${tag} 「${i.text}」 ${(size * k).toFixed(1)}`);
        }
    }
    for (let a = 0; a < bs.length; a++) {
        for (let b = a + 1; b < bs.length; b++) {
            const p = bs[a], q = bs[b];
            assert.isFalse(p.x < q.x + q.w - 0.5 && q.x < p.x + p.w - 0.5 && p.y < q.y + q.h - 0.5 && q.y < p.y + p.h - 0.5, `${tag} 重疊 ${p.name}/${q.name}`);
        }
    }
    const glaze = bs.filter((b) => b.paint?.fill === MAIN_GLAZE.fill);
    assert.equals(mainName ? 1 : 0, glaze.length, `${tag} 主鈕數`);
    if (mainName) assert.equals(mainName, glaze[0].name);
    assert.isTrue(bs.every((b) => !!b.material), `${tag} 能按的都要套白瓷材質`);
    const back = named(s, backName);
    for (const b of bs) {
        assert.isTrue(b.x >= back.x - 0.5 && b.y <= back.y + 0.5, `${tag} ${b.name} 比返回更左或更下`);
        if (mainName) assert.isTrue(b.x + b.w <= glaze[0].x + glaze[0].w + 0.5 && b.y <= glaze[0].y + 0.5, `${tag} ${b.name} 比主鈕更右或更下`);
    }
}

function each(run: (tag: string, width: number, height: number, insets: typeof NO_INSET, css: number) => void): void {
    for (const [fw, fh] of PHONES) {
        const c = canvas(fw, fh);
        run(`${fw}x${fh}`, c.width, c.height, NO_INSET, c.css);
    }
    const c = canvas(812, 375);
    const u = 1 / c.css;
    run('812x375 瀏海', c.width, c.height, { left: NOTCH.left * u, right: NOTCH.right * u, top: 0, bottom: NOTCH.bottom * u }, c.css);
}

export function createAcademyWideOverlay1226Suite(): TestSuite {
    const suite = new TestSuite('AcademyWideOverlay1226');

    suite.test('橫拿商店：五列都買得到、鈕≥44、字≥12、返回左下、主鈕唯一在右下', () => {
        const page = open(() => extra({ shop: shop() }));
        each((tag, w, h, insets, css) => {
            const s = page.screen(w, h, insets);
            check(tag, s, css, 'WideShopBack', null);
            const got = enabledActions(s);
            for (const a of ['shopbuy:0', 'shopbuy:1', 'shopbuy:2', 'shopbuy:4', 'shop:shopTabFacility', 'shop:shopTabSpend', 'shop:shopPageNext', 'shop:shopClose']) {
                assert.isTrue(got.includes(a), `${tag} 缺 ${a}`);
            }
            assert.isFalse(got.includes('shopbuy:3') || got.includes('shop:shopPagePrev'), `${tag} 停用鈕可按`);
            assert.equals('shop:shopClose', named(s, 'WideShopBack').action);
            assert.equals(1, buttons(s).filter((b) => b.action === 'shop:shopClose').length, `${tag} 離開只留返回`);
            const texts = s.items.flatMap((i) => (i.k === 'text' ? [i.text] : [])).join('|');
            for (const t of ['學識點商店', '學識點 62', '第 1／2 頁', '點數不足', '原價 27 點', '本季已花']) assert.isTrue(texts.includes(t), `${tag} 缺字 ${t}`);
        });
        page.press('shopbuy:1');
        page.press('shop:shopClose');
        assert.equals('shopbuy:1,shop:shopClose', page.acts.join(','));
    });

    suite.test('橫拿花用明細不畫空購買鈕；沒有資料寫空狀態', () => {
        const spend = open(() => extra({ shop: shop({ rows: [{ ...ROW, actionLabel: '', actionEnabled: false, orig: '' }] }) }));
        const empty = open(() => extra({ shop: shop({ rows: [], empty: '還沒有花用紀錄' }) }));
        each((tag, w, h, insets, css) => {
            const s = spend.screen(w, h, insets);
            check(`${tag} 明細`, s, css, 'WideShopBack', null);
            assert.isFalse(buttons(s).some((b) => b.action.startsWith('shopbuy:')), `${tag} 明細不該有購買鈕`);
            const e = empty.screen(w, h, insets);
            check(`${tag} 空`, e, css, 'WideShopBack', null);
            assert.isTrue(e.items.some((i) => i.k === 'text' && i.text === '還沒有花用紀錄'), `${tag} 空狀態字`);
        });
    });

    suite.test('橫拿清談手牌：五張並排可點、暫離左下、出牌右下', () => {
        const page = open(() => extra({ panel: DEBATE }));
        each((tag, w, h, insets, css) => {
            const s = page.screen(w, h, insets);
            check(tag, s, css, 'WideLeave', 'WidePanel0');
            const hand = [0, 1, 2, 3, 4].map((i) => named(s, `WideCard${i}`));
            assert.isTrue(hand.every((c, i) => c.y === hand[0].y && (i === 0 || c.x >= hand[i - 1].x + hand[i - 1].w)), `${tag} 手牌要橫排`);
            assert.equals('card:0,card:1,card:2,card:3,card:4', hand.map((c) => c.action).join(','));
            const texts = s.items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
            for (const t of ['✔ 借東風0', '1★ 辯力 3', '天時', '地利', '人和']) assert.isTrue(texts.includes(t), `${tag} 牌面缺 ${t}`);
            assert.equals(5, s.items.filter((i) => i.k === 'shape' && i.stroke !== undefined).length, `${tag} 每張牌一個類型圖示`);
            assert.equals('已選 2/3', named(s, 'WidePanel0').sub);
            assert.isTrue(!!named(s, 'WidePanel0').disabled, `${tag} 沒選滿不能出牌`);
            assert.equals('skip', named(s, 'WidePanel1').action);
        });
        page.press('card:2');
        assert.equals('card:2', page.acts.join(','));
        page.press('leave');
        assert.equals(1, page.left());
        assert.equals('card:2', page.acts.join(','), '暫離不可略過清談');
    });

    suite.test('橫拿待收新牌：放棄新牌接得到', () => {
        const page = open(() => extra({ panel: PENDING }));
        each((tag, w, h, insets, css) => {
            const s = page.screen(w, h, insets);
            check(tag, s, css, 'WideLeave', 'WidePanel0');
            assert.equals('decline', named(s, 'WidePanel0').action);
        });
    });

    suite.test('按學習後扣點跳動：點數變少才出現「-N」', () => {
        let knowledge = 62;
        const page = open(() => {
            const base = extra({ shop: shop({ balance: `學識點 ${knowledge}` }) });
            return { ...base, mobile: { ...base.mobile!, knowledge } };
        });
        const c = canvas(812, 375);
        const jumped = (): string[] => page.screen(c.width, c.height).items.flatMap((i) => (i.k === 'text' && /^-\d+$/.test(i.text) ? [i.text] : []));
        assert.equals('', jumped().join(','));
        page.press('shopbuy:0');
        assert.equals('', jumped().join(','), '還沒扣點不跳');
        knowledge = 44;
        assert.equals('-18', jumped().join(','));
        page.press('shop:shopTabSpend');
        assert.equals('', jumped().join(','), '換頁就收掉');
    });

    suite.test('開著時轉向換版：直拿照舊，轉橫換新版，轉回直拿', () => {
        const shopPage = open(() => extra({ shop: shop() }));
        const handPage = open(() => extra({ panel: DEBATE }));
        const c = canvas(812, 375);
        for (const [page, tall, wide] of [[shopPage, 'MobileShopBuy0', 'WideShopBuy0'], [handPage, 'MobileCard0', 'WideCard0']] as const) {
            for (const [w, h, want] of [[390, 844, tall], [c.width, c.height, wide], [390, 844, tall]] as const) {
                assert.isTrue(buttons(page.screen(w, h)).some((b) => b.name === want), `${w}x${h} 缺 ${want}`);
            }
        }
        // 直拿頁會改全域快訊位置，還原免得影響同一程序裡後面的測試
        setAcademyMobileToastTopRatio(ACADEMY_MOBILE_PORTRAIT_TOP_RATIO);
        setAcademyMobileToastOn(false);
    });

    suite.test('直拿清談手牌：右上返回＝暫離，不丟新牌、不略過', () => {
        const eng = { ...DEBATE, buttons: [...DEBATE.buttons, ...PENDING.buttons] };
        for (const [tag, panel] of [['待收新牌', PENDING], ['清談', DEBATE], ['清談＋待收', eng]] as const) {
            const page = open(() => extra({ panel }));
            const back = named(page.screen(390, 844), 'MobileBack');
            assert.equals('leave', back.action, `${tag} 返回動作`);
            page.press(back.action);
            assert.equals(1, page.left(), `${tag} 要關頁`);
            assert.equals('', page.acts.join(','), `${tag} 返回不可送出清談動作`);
        }
        setAcademyMobileToastTopRatio(ACADEMY_MOBILE_PORTRAIT_TOP_RATIO);
        setAcademyMobileToastOn(false);
    });

    return suite;
}
