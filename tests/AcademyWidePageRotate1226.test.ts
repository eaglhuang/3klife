/**
 * 學府事件頁／期末加點頁開著時轉橫：走實際轉向流程（方向管理器＋大廳閘門＋縮放策略）取得畫布尺寸再排版。
 * 修前閘門按住直式設計尺寸（1080×1920 SHOW_ALL），畫面永遠是直式窄欄。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { ResolutionPolicy } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { OrientationController } from '../assets/scripts/ui/core/OrientationCore';
import type { Orientation } from '../assets/scripts/ui/core/OrientationRegions';
import { isHallIdle, mayApplyHallOrientation } from '../assets/scripts/ui/core/ScreenOrientationTier';
import { markSelfRedrawing, markWidePage, redrawsOnResize, withWidePageReturn } from '../assets/scripts/ui/core/SelfRedrawingScreens';
import { createFinalAllocState, resolveAcademyOugi } from '../assets/scripts/core/systems/nurture/AcademyFinalAllocation';
import { AcademyFinalAllocFlow } from '../assets/scripts/ui/core/AcademyFinalAllocFlow';
import { academyFinalAllocPageView } from '../assets/scripts/ui/core/AcademyFinalAllocPageModel';
import { academyFinalAllocLayout } from '../assets/scripts/ui/coreux/AcademyFinalAllocLayout';
import { AcademyEventPage } from '../assets/scripts/ui/coreux/AcademyEventPage';
import { academyEventPageLayout, type AcademyEventPageView } from '../assets/scripts/ui/coreux/AcademyEventPageLayout';
import { openAcademySessionPage } from '../assets/scripts/ui/coreux/AcademySessionPage';

interface FakeNode { name: string; active: boolean; activeInHierarchy: boolean }

const VIEW: AcademyEventPageView = {
    mode: 'pick', kicker: '季事件', title: '風箏卡在樹上', scene: '小喬的風箏掛在樹梢，大家抬頭看著。', hint: '先點選項，再按確認',
    labels: ['爬上去拿', '喊教官幫忙'], picked: null, confirmLabel: '就這個', studentPaths: ['a'], studentShadow: 's',
};

/** 用事件頁自己的宿主建出頁面節點（UxPage 換成替身） */
function openEventPage(): FakeNode {
    const node = { name: 'AcademyEventPage', active: true, activeInHierarchy: true, isValid: true, parent: null as unknown, setSiblingIndex: () => undefined };
    const parent = { children: [node] };
    node.parent = parent;
    const page = new AcademyEventPage((() => ({ node, show: () => undefined, render: () => undefined, hide: () => undefined })) as never);
    assert.isTrue(page.render(parent as never, VIEW, () => undefined));
    return node;
}

/** LobbyScene 閘門的判斷：自己會重畫的節點排到最後（最上層） */
function lobbyGate(children: () => readonly FakeNode[]): (to?: Orientation) => boolean {
    return (to) => {
        const names = children().filter((c) => c.active).map((c) => c.name);
        const redrawing = new Set<string>();
        for (const c of children()) if (c.activeInHierarchy && redrawsOnResize(c)) { redrawing.add(c.name); names.push(c.name); }
        const rebuilds = (n: string): boolean => redrawing.has(n);
        if (to && names.filter((n) => !isHallIdle([n])).every(rebuilds)) return true;
        return to ? mayApplyHallOrientation(true, names, to, undefined, rebuilds) : isHallIdle(names);
    };
}

/** 假手機：可轉向；canvas() 回傳目前畫布可見的設計尺寸與 1 設計單位＝幾個 css px */
function phone(gate: (to?: Orientation) => boolean) {
    let frame = { width: 375, height: 812 };
    let design = { width: 1080, height: 1920, policy: ResolutionPolicy.FIXED_WIDTH as number };
    const controller = new OrientationController({
        getFrame: () => frame,
        getSafeInsets: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
        applyDesign: (width, height, fw, fh) => { design = { width, height, policy: pickResolutionPolicy(fw, fh, width, height) }; },
        holdDesign: (width, height) => { design = { width, height, policy: ResolutionPolicy.SHOW_ALL }; },
        loadPref: () => null, savePref: () => undefined, driverLock: () => undefined,
        canApply: (to) => gate(to),
    });
    return {
        rotate(width: number, height: number): void { frame = { width, height }; controller.refresh(); },
        canvas(): { width: number; height: number; css: number } {
            const { width, height, policy } = design;
            const css = policy === ResolutionPolicy.FIXED_WIDTH ? frame.width / width
                : policy === ResolutionPolicy.FIXED_HEIGHT ? frame.height / height
                    : Math.min(frame.width / width, frame.height / height);
            if (policy === ResolutionPolicy.SHOW_ALL) return { width, height, css };
            return { width: frame.width / css, height: frame.height / css, css };
        },
    };
}

/** 橫拿畫布：含打包版扣掉瀏海安全區後的實際尺寸（812×375→718×354、892×412→798×391） */
const WIDE_PHONES: ReadonlyArray<readonly [number, number]> = [[812, 375], [892, 412], [718, 354], [798, 391]];
/** 單行字在字框裡放不下行高時會被縮小（UxPainter：行高 1.25 倍、SHRINK） */
const shownSize = (i: { size?: number; h: number; wrap?: boolean; k: string }): number =>
    i.k === 'text' && !i.wrap ? Math.min(i.size!, i.h / 1.25) : i.size!;

/** 用修業頁自己的開頁函式建出節點（UxPage 換成替身） */
function openSessionPage(): FakeNode {
    const node = { name: 'AcademySessionPage', active: true, activeInHierarchy: true, isValid: true, on: () => undefined };
    openAcademySessionPage({} as never, {
        load: () => { throw new Error('替身不重畫'); }, lookup: () => undefined, onAct: () => undefined, onLeave: () => undefined,
    }, true, (() => ({ node, show: () => undefined, render: () => undefined, hide: () => undefined })) as never);
    return node;
}

const HALL: FakeNode = { name: 'LobbyHallHost', active: true, activeInHierarchy: true };
const SESSION: FakeNode = { name: 'AcademySessionPage', active: true, activeInHierarchy: true };

const fake = (name: string): FakeNode => ({ name, active: true, activeInHierarchy: true });
const close = (node: FakeNode): void => { node.active = node.activeInHierarchy = false; };

/** 兩種寬版頁，登記方式同正式程式 */
const WIDE_PAGES: ReadonlyArray<readonly [string, () => FakeNode]> = [
    ['事件頁', openEventPage],
    ['期末加點', () => { const node = fake('AcademyFinalAllocOverlay'); markWidePage(node); return node; }],
];

/** 有包裝與沒包裝兩支手機看同一批畫面節點，每一步都轉到同一個尺寸 */
function twins(children: FakeNode[]) {
    const wrapped = phone(withWidePageReturn(() => children, lobbyGate(() => children)));
    const bare = phone(lobbyGate(() => children));
    return {
        wrapped,
        rotate(width: number, height: number): void { wrapped.rotate(width, height); bare.rotate(width, height); },
        same(step: string): void { assert.equals(JSON.stringify(bare.canvas()), JSON.stringify(wrapped.canvas()), step); },
    };
}

export function createAcademyWidePageRotate1226Suite(): TestSuite {
    const suite = new TestSuite('AcademyWidePageRotate1226');

    suite.test('事件頁開著時轉橫：畫布換成橫的，鈕≥44、字≥14 css px；轉回直拿正常', () => {
        const children: FakeNode[] = [HALL, SESSION];
        const device = phone(withWidePageReturn(() => children, lobbyGate(() => children)));
        children.push(openEventPage());
        for (const [w, h] of WIDE_PHONES) {
            device.rotate(w, h);
            const c = device.canvas();
            assert.isTrue(c.width > c.height, `${w}x${h} 畫布 ${c.width}x${c.height}`);
            assert.isTrue(Math.abs(c.width * c.css - w) < 1 && Math.abs(c.height * c.css - h) < 1, `${w}x${h} 沒填滿`);
            const r = academyEventPageLayout(c.width, c.height, VIEW);
            const k = r.frame.scale * c.css;
            for (const i of r.items) {
                if (i.k === 'button') assert.isTrue(i.h * k >= 44, `鈕 ${i.name} ${i.h * k}`);
                if (i.k === 'text') assert.isTrue(shownSize(i) * k >= 14 - 0.01, `字 ${i.text} ${shownSize(i) * k}`);
            }
            device.rotate(375, 812);
            const back = device.canvas();
            assert.isTrue(back.height > back.width && Math.abs(back.width * back.css - 375) < 1, '轉回直拿');
        }
    });

    suite.test('期末加點開著時轉橫：換橫版、鈕≥44、字≥14，已加的點數保留，轉回直拿正常', () => {
        const children: FakeNode[] = [HALL, SESSION];
        const device = phone(withWidePageReturn(() => children, lobbyGate(() => children)));
        const node = { name: 'AcademyFinalAllocOverlay', active: true, activeInHierarchy: true };
        markWidePage(node);
        children.push(node);
        const flow = new AcademyFinalAllocFlow({ str: 114, lea: 90, int: 80, pol: 70, cha: 60 },
            createFinalAllocState({ skillPoints: 0, knowledgePoints: 148 }), resolveAcademyOugi({ grade: 'C' }));
        flow.add('str', 16);
        const view = () => academyFinalAllocPageView(flow, { lookup: (k) => k, studentPaths: ['a'], studentShadow: 's', pulse: new Set<string>() });
        for (const [w, h] of WIDE_PHONES) {
            device.rotate(w, h);
            const c = device.canvas();
            assert.isTrue(c.width > c.height, `${w}x${h} 畫布 ${c.width}x${c.height}`);
            const r = academyFinalAllocLayout(c.width, c.height, view());
            const k = r.frame.scale * c.css;
            for (const i of r.items) {
                if (i.k === 'button') assert.isTrue(i.h * k >= 44 - 0.01, `鈕 ${i.name} ${i.h * k}`);
                if (i.k === 'text' || i.k === 'button') assert.isTrue(shownSize(i) * k >= 14 - 0.01, `字 ${shownSize(i) * k}`);
            }
            device.rotate(375, 812);
            const back = device.canvas();
            assert.isTrue(back.height > back.width, '轉回直拿');
        }
        assert.equals(16, flow.state.alloc.str);
    });

    suite.test('橫式下關掉事件頁，底下修業頁還開著：轉回直拿仍換回直式', () => {
        const children: FakeNode[] = [HALL, SESSION];
        const device = phone(withWidePageReturn(() => children, lobbyGate(() => children)));
        const page = openEventPage();
        children.push(page);
        device.rotate(812, 375);
        page.active = page.activeInHierarchy = false;
        device.rotate(375, 812);
        const c = device.canvas();
        assert.isTrue(c.height > c.width && Math.abs(c.width * c.css - 375) < 1, `${c.width}x${c.height}`);
        // 之後沒有寬版頁時，行為照舊：修業頁開著轉橫仍按住直式
        device.rotate(812, 375);
        assert.equals(1080, device.canvas().width);
        assert.equals(1920, device.canvas().height);
    });

    suite.test('修業頁直拿開著轉橫換橫版、轉回直拿換直版，期間大廳不重載（進度不丟）', () => {
        const children: FakeNode[] = [HALL];
        const gate = withWidePageReturn(() => children, lobbyGate(() => children));
        const device = phone(gate);
        children.push(openSessionPage());
        for (const [w, h] of [...WIDE_PHONES, ...WIDE_PHONES]) {
            device.rotate(w, h);
            const c = device.canvas();
            assert.isTrue(c.width > c.height, `${w}x${h} 畫布 ${c.width}x${c.height}`);
            assert.isTrue(Math.abs(c.width * c.css - w) < 1 && Math.abs(c.height * c.css - h) < 1, `${w}x${h} 沒填滿`);
            assert.isFalse(gate(), '開著修業頁時不可重載大廳');
            device.rotate(375, 812);
            const back = device.canvas();
            assert.isTrue(back.height > back.width && Math.abs(back.width * back.css - 375) < 1, '轉回直拿');
        }
    });

    suite.test('修業頁橫拿開著（大廳以橫版建好）轉直：換直版', () => {
        const children: FakeNode[] = [HALL];
        const device = phone(withWidePageReturn(() => children, lobbyGate(() => children)));
        device.rotate(812, 375);
        children.push(openSessionPage());
        device.rotate(375, 812);
        const c = device.canvas();
        assert.isTrue(c.height > c.width && Math.abs(c.width * c.css - 375) < 1, `${c.width}x${c.height}`);
    });

    suite.test('沒登記的頁面行為不變：開著轉橫按住直式', () => {
        const children: FakeNode[] = [HALL, SESSION];
        const device = phone(withWidePageReturn(() => children, lobbyGate(() => children)));
        device.rotate(812, 375);
        assert.equals(1920, device.canvas().height);
    });

    // 武將詳情直拿頁與領獎畫面都是 MissionScreenBase：掛上去就登記 markSelfRedrawing，掛在寬版頁後面
    for (const top of ['GeneralDetailScreen', 'RewardScreen']) {
        for (const [label, openWide] of WIDE_PAGES) {
            for (const closeWide of [false, true]) {
                suite.test(`${label}轉橫後疊上 ${top}（寬版頁${closeWide ? '已關' : '還開著'}）：轉回直拿和沒有這層一樣`, () => {
                    const children: FakeNode[] = [HALL, SESSION];
                    const t = twins(children);
                    const wide = openWide();
                    children.push(wide);
                    t.rotate(812, 375);
                    t.same('寬版頁轉橫');
                    const page = fake(top);
                    markSelfRedrawing(page);
                    children.push(page);
                    if (closeWide) close(wide);
                    for (const [w, h] of [[375, 812], [812, 375], [375, 812]]) {
                        t.rotate(w, h);
                        t.same(`${top} 開著轉到 ${w}x${h}`);
                    }
                });
            }
        }
    }

    suite.test('戰場：另一個場景，離開大廳就拿掉閘門，回大廳重裝時旗標是新的', () => {
        const read = (p: string): string => readFileSync(join(__dirname, '../assets/scripts/ui', p), 'utf8');
        const lobby = read('scenes/LobbyScene.ts');
        assert.contains(lobby, 'setOrientationReloadGate(null);');
        assert.contains(read('mission/MissionScreenBase.ts'), 'markSelfRedrawing(this.node);');
        assert.contains(read('core/RewardScreen.ts'), 'class RewardScreen extends MissionScreenBase');
        assert.contains(read('general-detail/GeneralDetailScreen.ts'), 'class GeneralDetailScreen extends MissionScreenBase');
    });

    for (const [label, openWide] of WIDE_PAGES) {
        for (const closedWhileWide of [false, true]) {
            suite.test(`${label}${closedWhileWide ? '橫拿時' : '轉回直拿後'}關掉：旗標清乾淨，之後和沒開過一樣`, () => {
                const children: FakeNode[] = [HALL, SESSION];
                const gate = lobbyGate(() => children);
                let passThrough = 0;
                // 底下閘門說不行、包裝卻放行，代表旗標還在
                const device = phone(withWidePageReturn(() => children, (to) => { passThrough++; return gate(to); }));
                const fresh = phone(lobbyGate(() => children));
                const wide = openWide();
                children.push(wide);
                device.rotate(812, 375);
                if (closedWhileWide) close(wide);
                device.rotate(375, 812);
                if (!closedWhileWide) close(wide);
                for (const [w, h] of [[812, 375], [375, 812], [812, 375]]) {
                    const before = passThrough;
                    device.rotate(w, h);
                    fresh.rotate(w, h);
                    assert.equals(JSON.stringify(fresh.canvas()), JSON.stringify(device.canvas()), `${w}x${h}`);
                    if (w > h) assert.isTrue(passThrough > before, '轉橫要問底下閘門');
                }
            });
        }
    }

    suite.test('接線：兩種頁面都登記為寬版頁，大廳閘門有包轉回直拿', () => {
        const read = (p: string): string => readFileSync(join(__dirname, '../assets/scripts/ui', p), 'utf8');
        assert.contains(read('coreux/AcademyEventPage.ts'), 'markWidePage(this._page.node);');
        assert.contains(read('core/AcademyFinalAllocOverlay.ts'), 'markWidePage(page.node);');
        assert.contains(read('scenes/LobbyScene.ts'), 'setOrientationReloadGate(withWidePageReturn(() => this._overlayChildren(), (to) => {');
    });

    return suite;
}
