/**
 * OrientationCore.test.ts — 直橫屏方向解析、區域矩形換算、方向控制器（PROG-2-12281）
 */
import { assert, TestSuite } from './TestRunner';
import { cssPerDesignUnit, shortLandscapeFontBoost } from '../assets/scripts/ui/core/ShortLandscapeText';
import {
    OrientationController, parseMode, resolveOrientation, type OrientationEnv,
} from '../assets/scripts/ui/core/OrientationCore';
import {
    pickLayoutId, resolveRegionRect, resolveRegions, validateRegionFile, type RegionFile,
} from '../assets/scripts/ui/core/OrientationRegions';
import {
    computeTouchPadding, computeTouchRoom, expandedAnchor, expandTouchRect, MIN_TOUCH_TARGET, type TouchRect,
} from '../assets/scripts/ui/core/TouchTargetMath';

const demoFile: RegionFile = JSON.parse(
    require('fs').readFileSync(require('path').join(__dirname, '../assets/resources/ui-spec/regions/orientation-demo.regions.json'), 'utf8'),
);

function makeEnv(frame = { width: 1920, height: 1080 }, pref: string | null = null) {
    const log = { applied: [] as string[], locks: [] as string[], saved: [] as string[] };
    const state = { frame, pref };
    const env: OrientationEnv = {
        getFrame: () => state.frame,
        getSafeInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
        applyDesign: (w, h) => { log.applied.push(`${w}x${h}`); },
        loadPref: () => state.pref,
        savePref: (v) => { state.pref = v; log.saved.push(v); },
        driverLock: (o) => { log.locks.push(o); },
    };
    return { env, log, state };
}

export function createOrientationCoreSuite(): TestSuite {
    const suite = new TestSuite('Orientation (方向解析／區域矩形／控制器)');

    suite.test('矮螢幕橫式放大名牌字；一般螢幕與不合法尺寸不變', () => {
        const boosted = 16 * shortLandscapeFontBoost(cssPerDesignUnit(812, 375, 1920, 1080), 16);
        assert.equals(26, Math.round(boosted));
        assert.equals(1, shortLandscapeFontBoost(cssPerDesignUnit(1920, 1080, 1920, 1080), 16));
        assert.equals(1, shortLandscapeFontBoost(cssPerDesignUnit(0, 375, 1920, 1080), 16));
        assert.equals(2, shortLandscapeFontBoost(0.1, 16));
    });

    suite.test('auto 依視窗比；鎖堆疊最上層優先；固定 mode 不看視窗', () => {
        assert.equals('landscape', resolveOrientation('auto', 1920, 1080));
        assert.equals('portrait', resolveOrientation('auto', 1080, 1920));
        assert.equals('landscape', resolveOrientation('auto', 0, 0));
        assert.equals('portrait', resolveOrientation('portrait', 1920, 1080));
        assert.equals('landscape', resolveOrientation('portrait', 1080, 1920, ['landscape']));
        assert.equals('auto', parseMode('garbage'));
    });

    suite.test('區域矩形：邊距＋百分比＋安全區內縮，中心原點 y 向上', () => {
        const r = resolveRegionRect({ top: 0, left: 0, right: 0, height: 100, safeArea: true }, 1000, 2000, { top: 50, bottom: 30, left: 10, right: 20 });
        assert.equals(970, r.width);
        assert.equals(100, r.height);
        assert.equals(-5 + 0, r.x + 0); // 左 10 右 20：中心偏左 5
        assert.equals(2000 / 2 - (50 + 50), r.y);
        const p = resolveRegionRect({ leftPct: 0.1, rightPct: 0.1, bottom: 0, height: 200 }, 1000, 2000);
        assert.equals(800, p.width);
        assert.equals(-1000 + 100, p.y);
        const c = resolveRegionRect({ width: 200, height: 100, hCenter: 30, vCenter: 10 }, 1000, 1000);
        assert.equals(30, c.x);
        assert.equals(10, c.y);
    });

    suite.test('示範區域檔合格；兩方向各有三區且直屏 header 較高', () => {
        assert.equals(0, validateRegionFile(demoFile).length);
        const land = resolveRegions(demoFile, 'landscape')!;
        const port = resolveRegions(demoFile, 'portrait')!;
        assert.equals(1920, land.designWidth);
        assert.equals(1920, port.designHeight);
        assert.equals(3, Object.keys(port.rects).length);
        assert.isTrue(port.rects.header.height > land.rects.header.height);
    });

    suite.test('驗證器：兩方向 region id 不一致、尺寸無法決定、非數字都要報錯', () => {
        const bad = {
            id: 'x', version: 1,
            orientations: {
                landscape: { designWidth: 1920, designHeight: 1080, regions: { a: { left: 0, top: 0 }, b: { width: 'x', height: 10 } } },
                portrait: { designWidth: 1080, designHeight: 1920, regions: { a: { width: 10, height: 10 } } },
            },
        };
        const errors = validateRegionFile(bad);
        assert.isTrue(errors.some((e) => e.includes('horizontal size undetermined')));
        assert.isTrue(errors.some((e) => e.includes('b.width must be a finite number')));
        assert.isTrue(errors.some((e) => e.includes('region "b" exists in landscape but not in portrait')));
    });

    suite.test('控制器：啟動套用、setMode 存偏好並廣播一次、同方向不重複廣播', () => {
        const { env, log } = makeEnv();
        const c = new OrientationController(env);
        assert.equals('landscape', c.orientation);
        assert.equals('1920x1080', log.applied[0]);
        const events: string[] = [];
        c.on('changing', (e) => events.push(`changing:${e.from}>${e.to}`));
        c.on('changed', (e) => events.push(`changed:${e.orientation}:${e.designWidth}x${e.designHeight}`));
        c.setMode('portrait');
        assert.equals('changing:landscape>portrait,changed:portrait:1080x1920', events.join(','));
        assert.equals('portrait', log.saved[0]);
        c.setMode('portrait');
        c.refresh();
        assert.equals(2, events.length);
        assert.equals('1080x1920', log.applied[log.applied.length - 1]);
    });

    suite.test('控制器：讀偏好啟動；auto 隨視窗旋轉；鎖堆疊進出還原；取消監聽有效', () => {
        const { env, state } = makeEnv({ width: 1080, height: 1920 }, 'auto');
        const c = new OrientationController(env);
        assert.equals('portrait', c.orientation);
        let n = 0;
        const off = c.on('changed', () => { n++; });
        state.frame = { width: 1920, height: 1080 };
        c.refresh();
        assert.equals('landscape', c.orientation);
        assert.equals(1, n);
        c.pushLock('battle', 'portrait');
        assert.equals('portrait', c.orientation);
        c.popLock('battle');
        assert.equals('landscape', c.orientation);
        assert.equals(3, n);
        off();
        c.setMode('portrait');
        assert.equals(3, n);
        const fresh = makeEnv({ width: 1920, height: 1080 }, 'portrait');
        assert.equals('portrait', new OrientationController(fresh.env).orientation);
    });

    suite.test('pickLayoutId：直屏且有 layoutPortrait 才用變體，其餘一律橫屏版', () => {
        const withVariant = { layout: 'a-main', layoutPortrait: 'a-main.portrait' };
        assert.equals('a-main.portrait', pickLayoutId(withVariant, 'portrait'));
        assert.equals('a-main', pickLayoutId(withVariant, 'landscape'));
        assert.equals('b-main', pickLayoutId({ layout: 'b-main' }, 'portrait'));
    });

    suite.test('auto：裝置回報的方向優先於視窗寬高（鍵盤把視窗變矮不算轉橫）', () => {
        assert.equals('portrait', resolveOrientation('auto', 1080, 600, [], 'portrait'));
        assert.equals('portrait', resolveOrientation('auto', 547, 818, [], 'landscape')); // 桌機窄視窗：裝置回橫但視窗是直的 → 直屏（#5093）
        assert.equals('landscape', resolveOrientation('auto', 1920, 1080, [], 'landscape'));
        assert.equals('landscape', resolveOrientation('auto', 800, 300, [], 'landscape')); // 手機橫屏跳鍵盤：視窗變矮仍是橫
        assert.equals('portrait', resolveOrientation('auto', 1080, 1920, [], null));
        assert.equals('landscape', resolveOrientation('auto', 1080, 1920, ['landscape'], 'portrait'));
    });

    suite.test('輸入框有焦點時不切換；失焦後補判才切', () => {
        const { env, state } = makeEnv({ width: 1080, height: 1920 });
        let focused = true;
        let device: 'portrait' | 'landscape' | null = 'portrait';
        env.isTextInputFocused = () => focused;
        env.getDeviceOrientation = () => device;
        const ctl = new OrientationController(env);
        assert.equals('portrait', ctl.orientation);
        device = 'landscape';
        state.frame = { width: 1920, height: 1080 };
        ctl.refresh();
        assert.equals('portrait', ctl.orientation);
        focused = false;
        ctl.refresh();
        assert.equals('landscape', ctl.orientation);
    });

    suite.test('點擊範圍：小於 88 會放大到 88（寬高都補），已達標不變', () => {
        const open = { left: Infinity, right: Infinity, top: Infinity, bottom: Infinity };
        const small = computeTouchPadding({ width: 60, height: 60 }, open);
        assert.equals(MIN_TOUCH_TARGET, 60 + small.left + small.right);
        assert.equals(MIN_TOUCH_TARGET, 60 + small.top + small.bottom);
        assert.equals(14, small.left);
        assert.equals(14, small.top);
        const big = computeTouchPadding({ width: 200, height: 120 }, open);
        assert.equals(0, big.left + big.right + big.top + big.bottom);
        const exact = computeTouchPadding({ width: 88, height: 88 }, open);
        assert.equals(0, exact.left + exact.right + exact.top + exact.bottom);
    });

    suite.test('點擊範圍：靠邊或相鄰空間不足時只擴到中線，剩餘量轉給另一側', () => {
        // 下方貼著邊界（room 0）：全部補到上方
        const edge = computeTouchPadding({ width: 200, height: 60 }, { left: Infinity, right: Infinity, top: Infinity, bottom: 0 });
        assert.equals(0, edge.bottom);
        assert.equals(28, edge.top);
        // 只有 10 的空間：每側最多 5，補不滿也不超過
        const tight = computeTouchPadding({ width: 60, height: 60 }, { left: 10, right: 10, top: 10, bottom: 10 });
        assert.equals(5, tight.left);
        assert.equals(5, tight.right);
        assert.equals(5, tight.top);
        assert.equals(5, tight.bottom);
    });

    suite.test('點擊範圍：相鄰兩顆按鈕擴張後不重疊（各吃到中線）', () => {
        const a: TouchRect = { x: 0, y: 0, width: 60, height: 200 };
        const b: TouchRect = { x: 70, y: 0, width: 60, height: 200 };
        const padA = computeTouchPadding(a, computeTouchRoom(a, [b]));
        const padB = computeTouchPadding(b, computeTouchRoom(b, [a]));
        const ea = expandTouchRect(a, padA);
        const eb = expandTouchRect(b, padB);
        assert.isTrue(ea.x + ea.width <= eb.x, '擴張後 A 的右緣不可超過 B 的左緣');
        assert.equals(65, ea.x + ea.width);
        assert.equals(65, eb.x);
    });

    suite.test('點擊範圍：只看有垂直或水平重疊的鄰居，遠處的鄰居不影響', () => {
        const own: TouchRect = { x: 0, y: 0, width: 60, height: 60 };
        const far: TouchRect = { x: 80, y: 500, width: 60, height: 60 };
        const room = computeTouchRoom(own, [far]);
        assert.equals(Infinity, room.right);
        assert.equals(Infinity, room.top);
        const right: TouchRect = { x: 80, y: 0, width: 60, height: 60 };
        assert.equals(20, computeTouchRoom(own, [right]).right);
    });

    suite.test('放大點擊範圍時錨點跟著換算，按鈕原點不動', () => {
        // 寬 40、錨點 0.5，左加 10、右加 38：原點原在 20，新範圍內要在 30／88
        assert.isTrue(Math.abs(expandedAnchor(0.5, 40, 10, 38) - 30 / 88) < 1e-9);
        assert.isTrue(Math.abs(expandedAnchor(0.5, 40, 24, 24) - 0.5) < 1e-9);
    });

    return suite;
}
