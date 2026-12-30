/**
 * WeatherFxLayerDotPool.test.ts — 天氣小點 Sprite 池與 30Hz 節流（PROG-2 天氣效能）
 * 用本檔自帶的最小 cc 替身載入 WeatherFxLayer，量 Graphics 操作數與節點重用。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    WEATHER_DISC_TEX, WeatherFxConfig, parseWeatherFxConfig, resolveWeatherFxSpec,
    weatherDiscAlpha, weatherDiscNodeSize, weatherDotPoolNeed, weatherThrottleDt,
} from '../assets/scripts/battle/shared/BattleWeatherFx';

const CONFIG_JSON = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/battle-weather-fx.json'), 'utf8'));
const CONFIG = parseWeatherFxConfig(CONFIG_JSON) as WeatherFxConfig;

const ops = { clear: 0, fill: 0, stroke: 0, circle: 0, destroyed: 0 };

class FakeNode {
    children: FakeNode[] = [];
    parent: FakeNode | null = null;
    comps: any[] = [];
    active = true;
    isValid = true;
    layer = 0;
    x = 0;
    y = 0;
    constructor(public name = '') {}
    get activeInHierarchy(): boolean { return this.active && (this.parent?.activeInHierarchy ?? true); }
    addChild(n: FakeNode): void { n.parent = this; this.children.push(n); }
    addComponent(Ctor: any): any {
        if (Ctor === FakeSprite && !this.getComponent(FakeTransform)) this.addComponent(FakeTransform);
        const c = new Ctor();
        this.comps.push(c);
        return c;
    }
    getComponent(Ctor: any): any { return this.comps.find((c) => c instanceof Ctor) ?? null; }
    setPosition(x: number, y: number): void { this.x = x; this.y = y; }
    getSiblingIndex(): number { return this.parent?.children.indexOf(this) ?? 0; }
    setSiblingIndex(i: number): void {
        const list = this.parent!.children;
        list.splice(list.indexOf(this), 1);
        list.splice(i, 0, this);
    }
    destroy(): void { this.isValid = false; ops.destroyed++; this.children.forEach((c) => c.destroy()); }
}
class FakeTransform {
    contentSize = { width: 1920, height: 1080 };
    setContentSize(w: any, h?: number): void { this.contentSize = typeof w === 'number' ? { width: w, height: h! } : w; }
}
class FakeSprite { static SizeMode = { CUSTOM: 0 }; sizeMode = 0; spriteFrame: unknown = null; color: unknown = null; }
class FakeGraphics {
    static LineCap = { ROUND: 1 };
    clear(): void { ops.clear++; }
    fill(): void { ops.fill++; }
    stroke(): void { ops.stroke++; }
    circle(): void { ops.circle++; }
    ellipse(): void {}
    moveTo(): void {}
    lineTo(): void {}
}
class FakeTexture { static PixelFormat = { RGBA8888: 0 }; reset(): void {} uploadData(): void {} destroy(): void {} }
const fakeCc = {
    Node: FakeNode, UITransform: FakeTransform, Sprite: FakeSprite, Graphics: FakeGraphics, Texture2D: FakeTexture,
    SpriteFrame: class { destroy(): void {} },
    Color: class { set(): void {} },
    Rect: class {}, Size: class {}, JsonAsset: class {},
    Layers: { Enum: { UI_2D: 1 } },
    resources: { load: (_p: string, _t: unknown, cb: (e: null, a: unknown) => void) => cb(null, { json: CONFIG_JSON }) },
    sys: { isMobile: true },
    view: { getFrameSize: () => ({ width: 1920, height: 1080 }), getDesignResolutionSize: () => ({ width: 1920, height: 1080 }) },
    director: {},
};

function loadLayerClass(): any {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Module = require('module');
    const target = require.resolve('../assets/scripts/battle/views/WeatherFxLayer');
    const origLoad = Module._load;
    const cached = require.cache[target];
    delete require.cache[target];
    Module._load = function (request: string, parent: unknown, isMain: boolean) {
        if (request === 'cc') return fakeCc;
        return origLoad.call(this, request, parent, isMain);
    };
    try {
        return require(target).WeatherFxLayer;
    } finally {
        Module._load = origLoad;
        delete require.cache[target];
        if (cached) require.cache[target] = cached;
    }
}

function setup(timeScale = 1): { layer: any; canvas: FakeNode; root: () => FakeNode; group: (n: string) => FakeNode[] } {
    const Layer = loadLayerClass();
    const canvas = new FakeNode('Canvas');
    canvas.addComponent(FakeTransform);
    const layer = new Layer(() => canvas, () => null, () => timeScale);
    const root = () => canvas.children[canvas.children.length - 1];
    const group = (n: string) => root().children.find((c) => c.name === n)!.children;
    return { layer, canvas, root, group };
}

function resetOps(): void { ops.clear = ops.fill = ops.stroke = ops.circle = ops.destroyed = 0; }

export function createWeatherFxLayerDotPoolSuite(): TestSuite {
    const suite = new TestSuite('WeatherFxLayerDotPool');

    suite.test('圓點貼圖：中心實、四周透明邊；節點邊長補回透明邊', () => {
        const mid = Math.floor(WEATHER_DISC_TEX / 2);
        assert.equals(255, weatherDiscAlpha(mid, mid));
        assert.equals(0, weatherDiscAlpha(0, mid), '左緣透明');
        assert.equals(0, weatherDiscAlpha(WEATHER_DISC_TEX - 1, mid), '右緣透明');
        assert.equals(0, weatherDiscAlpha(0, 0), '角落透明');
        assert.isTrue(Math.abs(weatherDiscNodeSize(30) - 32) < 1e-9);
    });

    suite.test('節流秒數：加速時除回真實時間，減速與暫停不變', () => {
        assert.equals(0.5, weatherThrottleDt(1, 2));
        assert.equals(1, weatherThrottleDt(1, 1));
        assert.equals(0.0001, weatherThrottleDt(0.0001, 0.0001));
    });

    suite.test('小點池數量沿用 json 的上限與減少動態規則', () => {
        for (const tier of ['high', 'low'] as const) {
            const base = weatherDotPoolNeed(resolveWeatherFxSpec(CONFIG, 'SNOW', tier)!);
            const rm = weatherDotPoolNeed(resolveWeatherFxSpec(CONFIG, 'SNOW', tier, { reduceMotion: true })!);
            assert.isTrue(base.dots > 0 && base.dots <= CONFIG.limits.maxDots && base.halos === base.dots);
            assert.isTrue(rm.dots < base.dots, '減少動態節點變少');
        }
    });

    suite.test('小點走 Sprite 池：不呼叫 Graphics 的 circle／fill；只有小點的天氣不重繪 Graphics', () => {
        const { layer, group } = setup();
        layer.setWeather('SNOW');
        const need = weatherDotPoolNeed(resolveWeatherFxSpec(CONFIG, 'SNOW', 'low')!);
        assert.equals(need.dots, group('Dots').filter((n) => n.active).length);
        assert.equals(need.halos, group('Halos').filter((n) => n.active).length);
        resetOps();
        const before = group('Dots').map((n) => `${n.x},${n.y}`).join(';');
        for (let i = 0; i < 60; i++) layer.update(1 / 60);
        assert.equals(0, ops.clear + ops.fill + ops.circle + ops.stroke, '雪天 Graphics 零操作');
        assert.isTrue(before !== group('Dots').map((n) => `${n.x},${n.y}`).join(';'), '小點有移動');
        layer.destroy();
    });

    suite.test('換天氣重用節點、多的收起來；離場全部銷毀', () => {
        const { layer, group, root } = setup();
        layer.setWeather('SNOW');
        const first = group('Dots')[0];
        const count = group('Dots').length;
        layer.setWeather('WINDY');
        const windy = weatherDotPoolNeed(resolveWeatherFxSpec(CONFIG, 'WINDY', 'low')!);
        assert.isTrue(group('Dots')[0] === first, '節點重用');
        assert.equals(count, group('Dots').length, '不增建');
        assert.equals(windy.dots, group('Dots').filter((n) => n.active).length);
        assert.equals(0, group('Halos').filter((n) => n.active).length, '沒有光暈的天氣收起光暈');
        layer.setWeather('RAINY');
        assert.equals(0, group('Dots').filter((n) => n.active).length);
        layer.setWeather('SNOW');
        assert.equals(count, group('Dots').length, '換回雪不增建');
        const container = root();
        layer.destroy();
        assert.isTrue(!container.isValid && !first.isValid, '節點全部銷毀');
    });

    suite.test('低畫質在 x1 與 x2 加速下都維持約 30Hz 重繪', () => {
        for (const scale of [1, 2]) {
            const { layer } = setup(scale);
            layer.setWeather('RAINY');
            resetOps();
            for (let i = 0; i < 120; i++) layer.update(scale / 60); // 真實 2 秒；director 的 dt 已乘倍率
            assert.inRange(ops.clear, 55, 61, `x${scale} 重繪次數 ${ops.clear}`);
            layer.destroy();
        }
    });

    return suite;
}
