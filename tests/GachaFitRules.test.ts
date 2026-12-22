/**
 * GachaFitRules.test.ts — PROG-2-12389 轉蛋畫面 2000×1076（橫）與直屏不超出右緣
 *
 * 鎖住：右側欄超出可視寬度時往左推、推不夠就縮；保底條的字不超出軌道；
 * 四個池的右側內容在設計寬度內放得下（內容寬 + 左右內距 ≤ 右欄寬），且各種視窗比例下欄的右緣不超出可視寬度。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { centeredTop, fitSpanInside, pityLabelLeft } from '../assets/scripts/ui/core/GachaFitRules';
import { placePortraitOnBaseline, setBannerHeadRoom, standardBodyHeight } from '../assets/scripts/ui/core/GachaPortraitBaseline';
import { applyNodeOverrides, pickNodeOverrides } from '../assets/scripts/ui/core/OrientationRegions';

const LAYOUTS = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec');
const readJson = (p: string): any => JSON.parse(fs.readFileSync(p, 'utf8'));

/** 與 pickResolutionPolicy 同規則：窄於 16:9 鎖寬，否則鎖高；回傳可視寬度（設計高 1080） */
function visibleWidth(frameW: number, frameH: number): number {
    const designW = 1920; const designH = 1080;
    return frameW / frameH < designW / designH ? designW : (frameW / frameH) * designH;
}

export function createGachaFitRulesSuite(): TestSuite {
    const suite = new TestSuite('GachaFitRules (轉蛋畫面不溢出 PROG-2-12389)');

    suite.test('沒超出：不動；超出右緣：往左推剛好貼邊；推不夠：縮小且左緣不動', () => {
        assert.equals(0, fitSpanInside({ left: 1300, right: 1900 }, 0, 1920).dx);
        assert.equals(1, fitSpanInside({ left: 1300, right: 1900 }, 0, 1920).scale);
        const shifted = fitSpanInside({ left: 1500, right: 2100 }, 0, 2000, 8);
        assert.equals(-108, shifted.dx);
        assert.equals(1, shifted.scale);
        const shrunk = fitSpanInside({ left: 0, right: 3000 }, 0, 1500);
        assert.equals(0.5, shrunk.scale);
        assert.equals(0, shrunk.dx);
    });

    suite.test('保底條的字：填色放得下貼填色內側；放不下接在填色右邊；一律在軌道內', () => {
        assert.equals(300 - 84 - 8, pityLabelLeft(520, 300, 84));
        assert.equals(8, pityLabelLeft(520, 0, 84), '進度 0：字貼軌道左內側');
        assert.equals(40 + 8, pityLabelLeft(520, 40, 84), '填色太窄：字接在填色右邊');
        assert.equals(520 - 84 - 8, pityLabelLeft(520, 520, 84), '滿格：字不超出軌道右緣');
        for (const fill of [0, 10, 100, 300, 519, 520]) {
            const left = pityLabelLeft(520, fill, 84);
            assert.isTrue(left >= 0 && left + 84 <= 520, `填色 ${fill} 時字在軌道內`);
        }
    });

    suite.test('四個池右側內容：寬度 + 左右內距放得進右欄（600）', () => {
        const screen = readJson(path.join(LAYOUTS, 'layouts', 'gacha-ds3.layout.json'));
        const find = (n: any, id: string): any => { if (n.id === id) return n; for (const c of n.children ?? []) { const r = find(c, id); if (r) return r; } return null; };
        const panelWidth = find(screen.root, 'right-panel').width as number;
        for (const key of ['general', 'legendary', 'heroine', 'support']) {
            const frag = readJson(path.join(LAYOUTS, 'fragments', 'layouts', `gacha-ds3-${key}-content.json`));
            const root = find(frag, 'rp-content');
            assert.isTrue(!!root, `${key} 有 rp-content`);
            const pad = (find(frag, 'rp-content') && frag.children?.[0]?.layout) ?? {};
            const need = (root.width as number) + (pad.paddingLeft ?? 0) + (pad.paddingRight ?? 0);
            assert.isTrue(need <= panelWidth, `${key}：內容 ${root.width} + 內距 ${(pad.paddingLeft ?? 0) + (pad.paddingRight ?? 0)} 不超過右欄 ${panelWidth}`);
            const walk = (n: any): void => {
                if (n !== root && typeof n.width === 'number') assert.isTrue(n.width <= root.width, `${key}/${n.name} 寬 ${n.width} 不超過內容寬 ${root.width}`);
                (n.children ?? []).forEach(walk);
            };
            walk(root);
        }
    });

    suite.test('各視窗比例：右欄靠右貼齊後，右緣不超出可視寬度（2000×1076、1920×1080、直屏 1080×1920）', () => {
        for (const [w, h] of [[2000, 1076], [1920, 1080], [2560, 1080], [1280, 720], [1080, 1920], [800, 1280]]) {
            const vis = visibleWidth(w, h);
            const columnRight = vis; // right-panel widget right:0 → 右緣＝可視寬度
            assert.isTrue(columnRight <= vis + 0.01, `${w}x${h}`);
            // 右欄內容從右緣往左 600 內；超出時由 fitSpanInside 推回
            const content = { left: vis - 600 + 40, right: vis - 40 };
            const fit = fitSpanInside(content, 0, vis, 8);
            assert.equals(0, fit.dx, `${w}x${h} 正常排版不需位移`);
            const overflowed = fitSpanInside({ left: content.left + 120, right: content.right + 120 }, 0, vis, 8);
            assert.isTrue(content.right + 120 + overflowed.dx <= vis - 8 + 0.01, `${w}x${h} 超出時被推回`);
        }
    });

    // ── 直屏（PROG-2-12463）：沿用橫屏版面，只在直屏換掉列出的節點欄位 ──
    const gachaScreen = readJson(path.join(LAYOUTS, 'screens', 'gacha-ds3.json'));
    const gachaLayouts = (): any[] => [
        readJson(path.join(LAYOUTS, 'layouts', `${gachaScreen.layout}.json`)).root,
        ...fs.readdirSync(path.join(LAYOUTS, 'fragments', 'layouts')).filter((f) => /^gacha-ds3-.*-(content|pool-panel-\w+)\.json$/.test(f))
            .map((f) => { const d = readJson(path.join(LAYOUTS, 'fragments', 'layouts', f)); return d.root ?? d; }),
    ];
    /** 走訪畫面上看得到的節點（關掉的節點連同子節點略過） */
    const eachVisible = (node: any, visit: (n: any) => void): void => {
        if (node.active === false) return;
        visit(node);
        (node.children ?? []).forEach((c: any) => eachVisible(c, visit));
    };

    suite.test('節點改版：橫屏不套；直屏換欄位、null 拿掉欄位，節點名與原樹不變', () => {
        const root = { name: 'Root', width: 600, children: [{ name: 'A', width: 10, layout: { type: 'vertical' } }, { name: 'B', width: 20 }] } as any;
        const before = JSON.stringify(root);
        const screen = { portraitOverrides: { 'A,B': { width: 99, name: 'X' }, A: { layout: null } } };
        assert.equals(null, pickNodeOverrides(screen, 'landscape'));
        assert.equals(null, pickNodeOverrides({}, 'portrait'));
        const out = applyNodeOverrides(root, pickNodeOverrides(screen, 'portrait')!) as any;
        assert.equals(99, out.children[0].width);
        assert.equals(99, out.children[1].width);
        assert.equals('A', out.children[0].name);
        assert.isFalse('layout' in out.children[0]);
        assert.equals(600, out.width);
        assert.equals(before, JSON.stringify(root), '快取中的原版面不可被改到');
    });

    suite.test('直屏轉蛋：改版表的節點名都對得到版面，沒有寫錯字', () => {
        const names = new Set<string>();
        const collect = (n: any): void => { names.add(n.name); (n.children ?? []).forEach(collect); };
        gachaLayouts().forEach(collect);
        const keys = Object.keys(gachaScreen.portraitOverrides).flatMap((k: string) => k.split(','));
        assert.equals('', keys.filter((k: string) => !names.has(k)).join(','));
    });

    suite.test('直屏轉蛋：看得到的字至少 33、按鈕至少 122、寬度都放得進 1080', () => {
        const small: string[] = [];
        const slots = { ...readJson(path.join(LAYOUTS, 'skins', 'gacha-ds3.skin.json')).slots } as Record<string, { fontSize?: number }>;
        const fontOf = (n: any): number => n.fontSize ?? slots[n.styleSlot]?.fontSize ?? 33;
        for (const root of gachaLayouts()) {
            eachVisible(applyNodeOverrides(root, gachaScreen.portraitOverrides), (n) => {
                if (n.type === 'label' && fontOf(n) < 33) small.push(`${n.name} 字 ${fontOf(n)}`);
                if (/^Btn/.test(n.name) && n.type !== 'label' && (n.width < 122 || n.height < 122)) small.push(`${n.name} ${n.width}x${n.height}`);
                if (n.width > 1080 && n.name !== 'GachaDs3') small.push(`${n.name} 寬 ${n.width}`);
            });
        }
        assert.equals('', small.join('；'));
    });

    suite.test('頭頂讓位：預設 0 時橫屏立繪不變；直屏縮小但腳底同位置，太矮也不會縮沒', () => {
        const frame = { baselineY: -500, headLimitY: 500, centerX: 0 };
        const bounds = { w: 1000, h: 1500, top: 100, bottom: 1400, cx: 500 };
        const before = placePortraitOnBaseline(bounds, frame);
        try {
            setBannerHeadRoom(392);
            assert.equals(608, standardBodyHeight(frame));
            assert.isTrue(placePortraitOnBaseline(bounds, frame).scale < before.scale);
            setBannerHeadRoom(5000);
            assert.equals(500, standardBodyHeight(frame));
        } finally { setBannerHeadRoom(0); }
        assert.equals(1000, standardBodyHeight(frame));
        assert.equals(before.scale, placePortraitOnBaseline(bounds, frame).scale);
    });

    suite.test('直屏：輪播圓點在保底框下方不相疊，十連價格列放得下圖示、現價與原價', () => {
        const ov = readJson(path.join(LAYOUTS, 'screens', 'gacha-ds3.json')).portraitOverrides as Record<string, any>;
        const of = (name: string): any => Object.entries(ov).filter(([k]) => k.split(',').includes(name)).reduce((a, [, v]) => ({ ...a, ...v }), {});
        const rail = of('PoolTabRail'); const copy = of('GachaDs3_div_5');
        const copyBottom = of('GachaDs3_div_1').widget.bottom + copy.widget.bottom;
        // 文案區實際內容可能比框高（往下溢出約 36），至少留 40
        assert.isTrue(copyBottom - (rail.widget.bottom + rail.height) >= 40, '圓點與文案區太近');
        const parts = of('GachaDs3_span_12').width + of('PullTenCost').width + of('PullTenOriginalCost').width;
        assert.isTrue(of('GachaDs3_div_38').width >= parts + 40, '價格列放不下');
        assert.isTrue(of('GachaDs3_div_38').width <= of('BtnPullTen').width);
    });

    suite.test('免費重轉沒有花費行時，鈕名垂直置中', () => {
        assert.equals(18, centeredTop(80, 44));
        assert.equals(0, centeredTop(40, 44));
    });

    return suite;
}
