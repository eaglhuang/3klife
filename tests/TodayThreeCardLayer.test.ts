/** 「今天三件事」小卡：節點要在大廳的 layer（否則鏡頭不畫）、不蓋住大廳主要元件、按鈕按得到 */
import { Color, Graphics, Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { TodayThreeTasksCard } from '../assets/scripts/ui/components/TodayThreeTasksCard';
import { todayThreeCardFit, todayThreeDock, todayThreeHeaderHeight, todayThreeRowHeight, todayThreeTextLines, todayThreeTextWidth, type TodayThreeFitInput } from '../assets/scripts/ui/core/TodayThreeCardFit';
import { mailboxEntryAnchor, mailboxEntrySize } from '../assets/scripts/ui/core/LobbyOverlayRules';
import { measureTodayThreeTopRow } from '../assets/scripts/ui/scenes/lobby/TodayThreeTopRow';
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

const titleText = (table: Record<string, string>): string => `${table['todayThree.title']}  1/3`;

/** 四語裡最高的展開高度 */
const cardHeight = (fit: ReturnType<typeof todayThreeCardFit>): number => 2 * fit.rowGap + fit.padding
    + Math.max(...Object.values(LOCALES).map((t) => todayThreeHeaderHeight(fit, titleText(t), fit.width - 2 * fit.padding - (fit.narrow ? 0 : fit.rowHeight * 2))
        + rowTexts(t).reduce((sum, text) => sum + todayThreeRowHeight(fit, text), 0)));

/** 橫拿頂列（設計單位）：牌子右緣照版面算（左右安全區、官職牌 640、大廳牌 360）；資源膠囊靠右排 */
function topRow(input: TodayThreeFitInput, chips: number): { left: number; right: number; centerY: number } {
    const side = Math.max(28, 44 / input.cssScale);
    const free = input.canvasWidth - 2 * side - 640 - 360 - 1020;
    const plateRight = side + 640 + Math.max(0, free / 2) + 360;
    return { left: plateRight, right: input.canvasWidth - side - (chips * 196 + (chips - 1) * 10), centerY: 20 + 42 };
}

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function mountCard(view = VIEWS[1], saved = false, onToggle: (collapsed: boolean) => void = () => undefined, onItem: (target: string) => void = () => undefined, extra: Partial<Parameters<TodayThreeTasksCard['mount']>[1]> = {}): { hall: Node; host: Node; card: TodayThreeTasksCard } {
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
    card.mount((key) => key, { onItem, onToggle, ...extra });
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
        assert.equals(19, all.length, 'host、title、toggle、body、三列各帶勾選框、勾、文字與箭頭');
        for (const n of all) assert.equals(hall.layer, n.layer, n.name);
    });
    for (const v of VIEWS) {
        suite.test(`${v.name}：不蓋主鈕、信箱、任務欄、目標列；不出畫面；按鈕至少 44px、字至少 16px`, () => {
            const fit = todayThreeCardFit(v.input);
            const box: Box = { name: '小卡', x: fit.left, y: fit.top, w: fit.width, h: cardHeight(fit) };
            assert.isTrue(box.x >= 0 && box.y >= 0 && box.x + box.w <= v.input.canvasWidth && box.y + box.h <= v.input.canvasHeight, '出畫面');
            // 667 寬的任務牆之間只有約 105 css：展開的卡（玩家點開、點卡外就收）允許蓋到牆上，其餘照舊不可蓋
            const roomBetweenWalls = v.w > 700;
            for (const other of obstacles(v.input)) {
                if (!roomBetweenWalls && !v.portrait && /任務欄/.test(other.name)) continue;
                assert.isFalse(overlaps(box, other), `蓋到${other.name}`);
            }
            const css = v.input.cssScale;
            assert.isTrue(fit.rowHeight * css >= 44 && fit.headerHeight * css >= 44, '按鈕太小');
            assert.isTrue(fit.font * css >= 16, '字太小');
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
    for (const v of VIEWS.filter((x) => !x.portrait)) {
        for (const [label, chips] of [['只有黃金', 1], ['全部資源', 5]] as const) {
            suite.test(`${v.name}／${label}：收合條放頂列時不疊牌子與資源列；放不下就留原位`, () => {
                const fit = todayThreeCardFit(v.input);
                const row = topRow(v.input, chips);
                const dock = todayThreeDock(row, fit, v.input.cssScale);
                assert.equals(chips === 1, dock !== null, '只有黃金放得下、全部資源放不下');
                const collapsed = mountCard(v, false, () => undefined, () => undefined, { topRow: () => row });
                const x = (collapsed.host as unknown as { position: { x: number; y: number } }).position.x + v.input.canvasWidth / 2;
                const size = collapsed.host.getComponent(UITransform)!;
                if (!dock) { assert.equals(Math.round(fit.left), Math.round(x)); return; }
                assert.isTrue(x >= row.left && x + size.width <= row.right, '疊到牌子或資源列');
                assert.isTrue(size.width * v.input.cssScale >= 130 && size.height * v.input.cssScale >= 44, '太小');
                assert.isTrue(dock.top + size.height <= 140, '蓋到下面的勢力圖');
                for (const table of Object.values(LOCALES)) {
                    assert.isTrue(todayThreeTextLines(`${titleText(table)} ▼`, size.width - 2 * fit.padding, fit.font) * fit.lineHeight <= todayThreeHeaderHeight(fit, `${titleText(table)} ▼`, size.width - 2 * fit.padding));
                }
            });
        }
    }
    suite.test('頂列晚一步排好或資源列變寬：重量後收合條跟著搬', () => {
        TodayThreeTasksCard.openedInLandscape = false;
        const view = VIEWS[1];
        let row: ReturnType<typeof topRow> | null = null;
        const { host, card } = mountCard(view, false, () => undefined, () => undefined, { topRow: () => row });
        const x = (): number => Math.round((host as unknown as { position: { x: number } }).position.x + view.input.canvasWidth / 2);
        const home = Math.round(todayThreeCardFit(view.input).left);
        const recheck = (): void => (card as unknown as { recheckDock(): void }).recheckDock();
        assert.equals(home, x());
        row = topRow(view.input, 1);
        recheck();
        assert.isTrue(x() !== home, '排好後應搬上頂列');
        row = topRow(view.input, 5);
        recheck();
        assert.equals(home, x(), '資源列變寬就退回原位');
    });
    suite.test('頂列空位從實際節點量：牌子右緣到看得到的資源膠囊左緣', () => {
        const boxed = (name: string, x: number, y: number, width: number, height: number, active = true): Node => {
            const n = new Node(name);
            n.active = active;
            (n as any).activeInHierarchy = active; // eslint-disable-line @typescript-eslint/no-explicit-any
            (n.addComponent(UITransform) as any).getBoundingBoxToWorld = () => ({ x, y, width, height }); // eslint-disable-line @typescript-eslint/no-explicit-any
            return n;
        };
        patchStub();
        const root = boxed('Canvas', 0, 0, 2337, 1080);
        (boxed('LobbyHallScreen_div_8', 798, 976, 360, 84) as any).setParent(root); // eslint-disable-line @typescript-eslint/no-explicit-any
        (boxed('LobbyHallScreen_div_12', 2019, 988, 196, 60) as any).setParent(root); // eslint-disable-line @typescript-eslint/no-explicit-any
        (boxed('LobbyHallScreen_div_13', 1600, 988, 196, 60, false) as any).setParent(root); // eslint-disable-line @typescript-eslint/no-explicit-any
        const row = measureTodayThreeTopRow(root)!;
        assert.equals('1158,2019,62', [row.left, row.right, row.centerY].join());
        assert.equals(null, measureTodayThreeTopRow(boxed('Canvas', 0, 0, 100, 100)));
    });
    suite.test('點卡外收起：卡內不收、教學或彈窗開著不反應、不寫存檔；點標題再展開', () => {
        TodayThreeTasksCard.dismissed = false;
        let allowed = false;
        const sent: boolean[] = [];
        const { host, card } = mountCard(VIEWS[0], false, (c) => sent.push(c), () => undefined, { canDismiss: () => allowed });
        (host.getComponent(UITransform) as any).getBoundingBoxToWorld = () => ({ x: 100, y: 100, width: 200, height: 200 }); // eslint-disable-line @typescript-eslint/no-explicit-any
        const canvas = host.parent!;
        (host as any).activeInHierarchy = true; // eslint-disable-line @typescript-eslint/no-explicit-any
        (canvas as any).worldPosition = { x: 0, y: 0 }; // eslint-disable-line @typescript-eslint/no-explicit-any
        Object.assign(canvas.getComponent(UITransform)!, { anchorX: 0, anchorY: 0 });
        const tapAt = (x: number, y: number): void => (card as any)._onOutside({ getUILocation: () => ({ x, y }) }); // eslint-disable-line @typescript-eslint/no-explicit-any
        const open = (): boolean => host.getChildByName('body')!.active;
        tapAt(10, 10);
        assert.isTrue(open(), '彈窗或教學開著：不反應');
        allowed = true;
        tapAt(150, 150);
        assert.isTrue(open(), '點在卡內不收');
        tapAt(10, 10);
        assert.isFalse(open(), '點卡外收起');
        assert.equals(0, sent.length, '點卡外不寫存檔');
        (host.getChildByName('title') as any).emit(Node.EventType.TOUCH_END); // eslint-disable-line @typescript-eslint/no-explicit-any
        assert.equals(false, sent[0]);
        assert.isFalse(TodayThreeTasksCard.dismissed);
        TodayThreeTasksCard.dismissed = false;
    });
    suite.test('勾選框：三列都有框，只有完成的那列有勾', () => {
        const { host } = mountCard(VIEWS[0]);
        const row = (i: number): Node => host.getChildByName('body')!.getChildByName(`row${i}`)!;
        for (let i = 0; i < 3; i++) assert.isTrue(row(i).getChildByName('check') !== null);
        assert.equals('true,false,false', [0, 1, 2].map((i) => row(i).getChildByName('tick')!.active).join());
    });
    return suite;
}
