/**
 * LifeTimeTint.test.ts — 時段光線：各時段色值（純函式）、節點順序（小人之上、介面之下）、轉向後尺寸。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { parseLightingTable } from '../assets/scripts/shared/presentation/lighting/LightingTable';
import { LifeTimeTint, TIME_TINT_ALPHA, timeTintSpecOf } from '../assets/scripts/ui/life/cocos/LifeTimeTint';

type Fake = Record<string, any>;

const ROOT = path.join(__dirname, '..');
const TABLE = parseLightingTable(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'life-lighting.json'), 'utf8')));
const SRC = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');

function idx(needle: string): number {
    const i = SRC.indexOf(needle);
    assert.isTrue(i >= 0, `原始碼找不到：${needle}`);
    return i;
}

/** 假節點：記錄 setPosition／contentSize／active，供 setSize、apply 檢查 */
function fakeNode(): Fake {
    const comp: Fake = { width: 0, height: 0, color: null, setContentSize(w: number, h: number) { comp.width = w; comp.height = h; } };
    return {
        active: true, pos: [0, 0], comp,
        setPosition(x: number, y: number) { this.pos = [x, y]; },
        getComponent() { return comp; },
    };
}

function fakeTint(): Fake {
    const self: Fake = Object.create(LifeTimeTint.prototype);
    self.table = TABLE;
    self.box = fakeNode();
    self.lamps = fakeNode();
    self.ww = 0;
    self.hh = 0;
    const calls: string[] = [];
    self.lampGraphics = { clear: () => calls.push('clear'), circle: () => calls.push('circle'), fill: () => calls.push('fill'), fillColor: null };
    self.calls = calls;
    return self;
}

export function createLifeTimeTintSuite(): TestSuite {
    const suite = new TestSuite('LifeTimeTint (時段光線)');

    suite.test('白天與晨（時段 1～4）不蓋', () => {
        for (const slot of [1, 2, 3, 4]) {
            const s = timeTintSpecOf(TABLE, 'summer', slot);
            assert.equals(0, s.alpha, `時段 ${slot} alpha 應為 0`);
            assert.isFalse(s.warmLamps, `時段 ${slot} 不應有燈`);
        }
    });

    suite.test('傍晚（時段 5）淡橘：沿用 phaseTint.dusk，alpha 淡（小於夜）', () => {
        const s = timeTintSpecOf(TABLE, 'summer', 5);
        const c = TABLE.phaseTint.dusk.summer;
        assert.equals(TIME_TINT_ALPHA.dusk, s.alpha);
        assert.isTrue(s.alpha < TIME_TINT_ALPHA.night, '傍晚應比夜淡');
        assert.equals(c.r, s.r);
        assert.equals(c.g, s.g);
        assert.equals(c.b, s.b);
        assert.isTrue(s.r > s.b, '淡橘應偏暖（紅 > 藍）');
        assert.isFalse(s.warmLamps);
    });

    suite.test('夜（時段 6）深藍：沿用 phaseTint.night，alpha 落在 90～110，有暖燈', () => {
        const s = timeTintSpecOf(TABLE, 'summer', 6);
        const night = TABLE.phaseTint.night.summer;
        assert.equals(Math.round(night.r), s.r);
        assert.equals(Math.round(night.g), s.g);
        assert.equals(Math.round(night.b), s.b);
        assert.isTrue(s.alpha >= 90 && s.alpha <= 110, `夜 alpha 應在 90～110，實際 ${s.alpha}`);
        assert.isTrue(s.b > s.r, '夜應偏藍');
        assert.isTrue(s.warmLamps);
    });

    suite.test('深夜（時段 7）比夜更深（乘 deepNightMultiplier），alpha 同樣在 90～110，有暖燈', () => {
        const night = timeTintSpecOf(TABLE, 'winter', 6);
        const deep = timeTintSpecOf(TABLE, 'winter', 7);
        assert.isTrue(deep.r <= night.r && deep.g <= night.g && deep.b <= night.b, '深夜應比夜暗');
        assert.isTrue(deep.alpha >= 90 && deep.alpha <= 110, `深夜 alpha 應在 90～110，實際 ${deep.alpha}`);
        assert.isTrue(deep.warmLamps);
    });

    suite.test('各季色值不同（沿用各季 phaseTint）', () => {
        const a = timeTintSpecOf(TABLE, 'spring', 6);
        const b = timeTintSpecOf(TABLE, 'autumn', 6);
        assert.isTrue(a.r !== b.r || a.g !== b.g || a.b !== b.b, '春與秋夜色應不同');
    });

    suite.test('節點順序：時段光線在 actorLayer、venueFigures 之上，且在 LifePanelView（介面）之下', () => {
        const actors = idx('this.actorLayer = newUiNode(');
        const figures = idx('this.venueFigures = new LifeVenueFigureLayer(');
        const tint = idx('this.timeTint = new LifeTimeTint(this.worldNode, table);');
        const panel = idx('this.panel = new LifePanelView(');
        assert.isTrue(actors < tint, '時段光線要建在角色層之後（蓋在小人之上）');
        assert.isTrue(figures < tint, '店內小人層之後');
        assert.isTrue(tint < panel, '介面（LifePanelView）建在時段光線之後，所以在它之下');
    });

    suite.test('不攔觸控：LifeTimeTint 不加 BlockInputEvents，不掛 TOUCH 監聽', () => {
        const text = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeTimeTint.ts'), 'utf8');
        assert.isFalse(text.includes('addComponent(BlockInputEvents)'));
        assert.isFalse(/\.on\(\s*Node\.EventType\.TOUCH/.test(text));
    });

    suite.test('轉向後尺寸：setSize 蓋滿 ww×h（以中心為原點）', () => {
        const self = fakeTint();
        LifeTimeTint.prototype.setSize.call(self, 1920, 1080);
        assert.equals(1920, self.box.comp.width);
        assert.equals(1080, self.box.comp.height);
        assert.equals('-960,-540', self.box.pos.join(','));
        // 直向：寬高對調，仍蓋滿
        LifeTimeTint.prototype.setSize.call(self, 1080, 1920);
        assert.equals(1080, self.box.comp.width);
        assert.equals(1920, self.box.comp.height);
        assert.equals('-540,-960', self.box.pos.join(','));
        assert.equals(1080, self.lamps.comp.width);
        assert.equals(1920, self.lamps.comp.height);
    });

    suite.test('apply：白天隱藏；夜顯示並畫暖燈；換回白天再隱藏', () => {
        const self = fakeTint();
        LifeTimeTint.prototype.setSize.call(self, 1920, 1080);
        LifeTimeTint.prototype.apply.call(self, 'summer', 6);
        assert.isTrue(self.box.active);
        assert.isTrue(self.lamps.active);
        assert.isTrue(self.calls.includes('circle'), '夜應畫燈圓');
        assert.equals(TIME_TINT_ALPHA.night, self.box.comp.color.a);
        LifeTimeTint.prototype.apply.call(self, 'summer', 2);
        assert.isFalse(self.box.active);
        assert.isFalse(self.lamps.active);
    });

    return suite;
}
