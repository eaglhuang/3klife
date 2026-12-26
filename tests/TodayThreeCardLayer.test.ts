/** 「今天三件事」小卡：節點要在大廳的 layer（否則鏡頭不畫）、不蓋住大廳主要元件、按鈕按得到 */
import { Color, Graphics, Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { TodayThreeTasksCard } from '../assets/scripts/ui/components/TodayThreeTasksCard';
import { todayThreeCardFit, todayThreeRowHeight, todayThreeTextLines, todayThreeTextWidth, type TodayThreeFitInput } from '../assets/scripts/ui/core/TodayThreeCardFit';
import { mailboxEntryAnchor, mailboxEntrySize } from '../assets/scripts/ui/core/LobbyOverlayRules';
import { year1CardFit } from '../assets/scripts/ui/core/Year1CardFit';
import { resolveHallLandscapeChrome, resolveHallLandscapeText, resolveHallStreetBottom, landscapeSideMargin } from '../assets/scripts/core/systems/HallLandscapeChrome';
import themeData from '../assets/resources/data/hall-map/hall-theme.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import zhTW from '../assets/resources/i18n/zh-TW.json';

const LOCALES = { 'zh-TW': zhTW, 'zh-CN': zhCN, ja, en } as unknown as Record<string, Record<string, string>>;

/** 某語言最壞情況的三列文字（完成標記比未完成長） */
const rowTexts = (table: Record<string, string>): string[] => ['advance_season', 'dispatch_general', 'view_roster']
    .map((task) => `${table['todayThree.mark.done']}  ${table[`todayThree.task.${task}`]}`);

const UI_2D = 1 << 25;

/** cc 測試替身缺的幾個方法（只補缺的，不改共用替身） */
function patchStub(): void {
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const node = (Node as any).prototype;
    node.setParent ??= function (this: any, parent: any) { this.parent = parent; parent.children.push(this); };
    node.setPosition ??= function (this: any, x: number, y: number) { this.position = { x, y }; };
    (UITransform as any).prototype.setAnchorPoint ??= function () { /* 版面不看 */ };
    (Graphics as any).prototype.clear ??= function () { /* 不畫 */ };
    (Graphics as any).prototype.roundRect ??= function () { /* 不畫 */ };
    (Color as any).prototype.fromHEX ??= function (this: any) { return this; };
}

/** 三個視窗：畫布尺寸是 Cocos 依設計解析度（橫 1920x1080、直 1080x1920）貼滿後的大小 */
const VIEWS = [
    { name: '直拿 390x844', w: 390, h: 844, portrait: true },
    { name: '橫拿 844x390', w: 844, h: 390, portrait: false },
    { name: '橫拿 667x375', w: 667, h: 375, portrait: false },
].map((v) => {
    const [dw, dh] = v.portrait ? [1080, 1920] : [1920, 1080];
    const cssScale = Math.min(v.w / dw, v.h / dh);
    const input: TodayThreeFitInput = { canvasWidth: v.w / cssScale, canvasHeight: v.h / cssScale, cssScale, portrait: v.portrait };
    return { ...v, input };
});

interface Box { name: string; x: number; y: number; w: number; h: number }

/** 左上角為原點（設計單位）：主鈕、季報信箱、側邊任務欄、首年目標列 */
function obstacles(input: TodayThreeFitInput): Box[] {
    const { canvasWidth: W, canvasHeight: H, cssScale, portrait } = input;
    const cfg = (themeData as any).landscape.chrome; // eslint-disable-line @typescript-eslint/no-explicit-any
    const list: Box[] = [];
    if (portrait) {
        const mail = mailboxEntryAnchor(true, W, H);
        const size = mailboxEntrySize(true);
        list.push({ name: '推進一季', x: 20, y: H - 166 - 120, w: 470, h: 120 });
        list.push({ name: '季報信箱', x: W - mail.right - size.width, y: H - mail.bottom - size.height, w: size.width, h: size.height });
        list.push({ name: '左側圖示欄', x: 20, y: 430, w: 140, h: 292 });
        list.push({ name: '首年目標列', x: (W - 1040) / 2, y: 254, w: 1040, h: 122 });
        return list;
    }
    const chrome = resolveHallLandscapeChrome(cfg, cssScale);
    const specs = resolveHallLandscapeText(cfg, cssScale);
    const spec = (name: string) => specs.find((s) => s.name === `LobbyHallScreen_${name}`);
    const side = landscapeSideMargin(24, chrome);
    const wallW = spec('section_1')?.width ?? 400;
    const wallH = spec('section_1')?.height ?? 640;
    list.push({ name: '左任務欄', x: side, y: 122, w: wallW, h: wallH });
    list.push({ name: '右任務欄', x: W - side - wallW, y: 122, w: wallW, h: wallH });
    const advance = spec('div_16')?.height ?? 84;
    const advanceBottom = spec('div_16')?.bottom ?? 24;
    list.push({ name: '推進一季', x: W - side - 200, y: H - advanceBottom - advance, w: 200, h: advance });
    const streetBottom = resolveHallStreetBottom(cfg, cssScale, chrome.streetScale, 0.115 * 1080);
    const mail = mailboxEntryAnchor(false, W, H, chrome.streetScale, chrome.sideInset, streetBottom);
    const size = mailboxEntrySize(false);
    list.push({ name: '季報信箱', x: W - mail.right - size.width, y: H - mail.bottom - size.height, w: size.width, h: size.height });
    const year1 = year1CardFit(W - 2 * (side + wallW), cssScale);
    const year1H = year1.compact ? year1.height : 92;
    list.push({ name: '首年目標列', x: (W - year1.width) / 2, y: 130, w: year1.width, h: year1H });
    list.push({ name: '底部導覽', x: 440, y: H - 24 - chrome.dockHeight, w: W - 880, h: chrome.dockHeight });
    return list;
}

/** 四語裡最高的展開高度 */
const cardHeight = (fit: ReturnType<typeof todayThreeCardFit>): number => fit.headerHeight + 2 * fit.rowGap + fit.padding
    + Math.max(...Object.values(LOCALES).map((t) => rowTexts(t).reduce((sum, text) => sum + todayThreeRowHeight(fit, text), 0)));

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function mountCard(view = VIEWS[1], saved = false, onToggle: (collapsed: boolean) => void = () => undefined, onItem: (target: string) => void = () => undefined): { hall: Node; host: Node; card: TodayThreeTasksCard } {
    patchStub();
    const hall = new Node('Canvas');
    hall.layer = UI_2D;
    hall.addComponent(UITransform).setContentSize(1920, 1080);
    const host = new Node('TodayThreeHost');
    (host as any).setParent(hall); // eslint-disable-line @typescript-eslint/no-explicit-any
    const card = host.addComponent(TodayThreeTasksCard);
    card.relayout = card.relayout.bind(card);
    const env = card as unknown as { currentFitInput(): TodayThreeFitInput };
    env.currentFitInput = () => view.input;
    card.mount((key) => key, { onItem, onToggle });
    card.refresh({
        visible: true, collapsed: saved, doneCount: 1, total: 3,
        items: [0, 1, 2].map((i) => ({ nameKey: `n${i}`, done: i === 0, target: String(i) })),
    } as unknown as Parameters<TodayThreeTasksCard['refresh']>[0]);
    return { hall, host, card };
}

export function createTodayThreeCardLayerSuite(): TestSuite {
    const suite = new TestSuite('TodayThreeCardLayer（今天三件事看得到、按得到、不擋人）');
    suite.test('掛上後每個子節點的 layer 都等於大廳 layer', () => {
        const { hall, host } = mountCard();
        const all: Node[] = [];
        const walk = (n: Node): void => { all.push(n); n.children.forEach(walk); };
        walk(host);
        assert.equals(13, all.length, 'host、title、toggle、body、三列各帶文字與箭頭');
        for (const n of all) assert.equals(hall.layer, n.layer, n.name);
    });
    for (const v of VIEWS) {
        suite.test(`${v.name}：不蓋主鈕、信箱、任務欄、目標列；不出畫面；按鈕至少 44px、字至少 12px`, () => {
            const fit = todayThreeCardFit(v.input);
            const box: Box = { name: '小卡', x: fit.left, y: fit.top, w: fit.width, h: cardHeight(fit) };
            assert.isTrue(box.x >= 0 && box.y >= 0 && box.x + box.w <= v.input.canvasWidth && box.y + box.h <= v.input.canvasHeight, '出畫面');
            for (const other of obstacles(v.input)) assert.isFalse(overlaps(box, other), `蓋到${other.name}`);
            const css = v.input.cssScale;
            assert.isTrue(fit.rowHeight * css >= 44 && fit.headerHeight * css >= 44, '按鈕太小');
            assert.isTrue(fit.font * css >= 12, '字太小');
        });
    }
    for (const v of VIEWS) {
        suite.test(`${v.name}：三列高至少 44px 且互不重疊、整列可按、含瀏海與底部橫條仍在安全區內`, () => {
            TodayThreeTasksCard.openedInLandscape = true;
            const tapped: number[] = [];
            const inset = v.portrait ? { top: 47, bottom: 34 } : { top: 0, bottom: 21 };
            const view = { ...v, input: { ...v.input, safeTop: inset.top / v.input.cssScale } };
            const { host } = mountCard(view, false, () => undefined, (target) => tapped.push(Number(target)));
            const fit = todayThreeCardFit(view.input);
            const rows = [0, 1, 2].map((i) => host.getChildByName('body')!.getChildByName(`row${i}`)!);
            const sizes = rows.map((r) => r.getComponent(UITransform)!);
            const tops = rows.map((r) => -(r as unknown as { position: { y: number } }).position.y);
            rows.forEach((row, i) => {
                assert.isTrue(sizes[i].height * v.input.cssScale >= 44, `第 ${i + 1} 列太矮`);
                assert.equals(fit.width - 2 * fit.padding, sizes[i].width, '整列（小卡扣左右留白）');
                if (i > 0) assert.isTrue(tops[i] >= tops[i - 1] + sizes[i - 1].height, '列與列重疊');
                (row as unknown as { emit(type: string): void }).emit(Node.EventType.TOUCH_END);
            });
            assert.equals('0,1,2', tapped.join(), '每列的點擊掛在列節點本身');
            assert.isTrue(fit.top + cardHeight(fit) <= v.input.canvasHeight - inset.bottom / v.input.cssScale, '超出底部安全區');
            assert.isTrue(fit.top >= view.input.safeTop, '超出上方安全區');
            TodayThreeTasksCard.openedInLandscape = false;
        });
        suite.test(`${v.name}：四語的三列文字都不用縮字（列高跟著行數長）`, () => {
            const fit = todayThreeCardFit(v.input);
            for (const [locale, table] of Object.entries(LOCALES)) {
                for (const text of rowTexts(table)) {
                    const lines = todayThreeTextLines(text, todayThreeTextWidth(fit), fit.font);
                    assert.isTrue(lines * fit.lineHeight <= todayThreeRowHeight(fit, text), `${locale} 放不下：${text}`);
                    const longest = Math.max(...text.split(/\s+/).filter((w) => /^[\x21-\x7e]+$/.test(w)).map((w) => w.length), 0);
                    assert.isTrue(longest * 0.6 * fit.font <= todayThreeTextWidth(fit), `${locale} 有單字比按鈕寬：${text}`);
                }
            }
        });
    }
    suite.test('橫拿預設只剩標題列，點了才展開；直拿維持展開；不寫新的存檔欄位', () => {
        TodayThreeTasksCard.openedInLandscape = false;
        const bodyOf = (host: Node): boolean => host.getChildByName('body')!.active;
        const tap = (host: Node): void => (host.getChildByName('title') as any).emit(Node.EventType.TOUCH_END); // eslint-disable-line @typescript-eslint/no-explicit-any
        const sent: boolean[] = [];
        assert.isTrue(bodyOf(mountCard(VIEWS[0]).host), '直拿預設展開');
        const first = mountCard(VIEWS[1], false, (c) => sent.push(c));
        assert.isFalse(bodyOf(first.host), '橫拿預設收合');
        tap(first.host);
        assert.equals(false, sent[0], '點一下＝展開（走原本的收合狀態）');
        assert.isTrue(bodyOf(mountCard(VIEWS[2]).host), '點開過：大廳重載後仍展開');
        assert.isFalse(bodyOf(mountCard(VIEWS[1], true).host), '存檔是收起就照收起');
        TodayThreeTasksCard.openedInLandscape = false;
    });
    return suite;
}
