/**
 * SkillBannerTacticVfxReuse.test.ts — 手感打磨 #13／#14（PROG-2-11067）
 *
 * 鎖住：
 * - SkillNameBanner 連續施放（含合併、排隊）只用同一個節點，節點數不增加；
 *   只有節點真失效（isValid=false）才重建；父節點換了只重新掛載、不重建；
 * - TacticVfxPlayer 連續施放（前搖＋命中、跨多次 update）只建一個 TacticVfx 節點，
 *   且施放記錄來自固定池，不會因施放次數增加而增加節點。
 */
import { Color, Graphics, Label, Node, Tween } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { SkillNameBanner, skillBannerScale } from '../assets/scripts/battle/views/SkillNameBanner';
import { TacticVfxPlayer } from '../assets/scripts/battle/views/TacticVfxPlayer';
import { battleOverlayArbiter } from '../assets/scripts/core/systems/BattleOverlayPriority';

const countNamed = (parent: Node, name: string): number =>
    parent.children.filter((c) => c.name === name).length;

/**
 * 測試環境的 cc 樁（register-cc-test-stub）只有欄位，沒有 addChild／isValid／Graphics 繪圖方法。
 * 這裡只為本測試補上缺的成員（真實引擎已有），跑完全部還原，不影響其他測試。
 */
function withCcShims(fn: () => void): void {
    const undo: Array<() => void> = [];
    const patch = (target: any, key: string, desc: PropertyDescriptor): void => {
        if (key in target) return;
        Object.defineProperty(target, key, { ...desc, configurable: true });
        undo.push(() => { delete target[key]; });
    };
    const noop = function (): void { /* 測試樁：繪圖不需實際輸出 */ };
    const np = Node.prototype as any;
    patch(np, 'isValid', { get: () => true });
    patch(np, 'addChild', { value: function (this: any, c: any) { c.parent = this; this.children.push(c); }, writable: true });
    patch(np, 'setPosition', { value: noop, writable: true });
    patch(np, 'setScale', { value: noop, writable: true });
    patch(np, 'setSiblingIndex', { value: noop, writable: true });
    patch(np, 'getSiblingIndex', { value: function (this: any) { return this.parent ? this.parent.children.indexOf(this) : 0; }, writable: true });
    patch(np, 'destroy', { value: function (this: any) { if (this.parent) this.parent.children = this.parent.children.filter((c: any) => c !== this); this.parent = null; return true; }, writable: true });
    const T = Tween as any;
    if (!T.stopAllByTarget) { T.stopAllByTarget = noop; undo.push(() => { delete T.stopAllByTarget; }); }
    const L = Label as any;
    if (!L.HorizontalAlign) { L.HorizontalAlign = { LEFT: 0, CENTER: 1, RIGHT: 2 }; undo.push(() => { delete L.HorizontalAlign; }); }
    if (!L.VerticalAlign) { L.VerticalAlign = { TOP: 0, CENTER: 1, BOTTOM: 2 }; undo.push(() => { delete L.VerticalAlign; }); }
    patch((Color as any).prototype, 'set', { value: function (this: any, r: number, g: number, b: number, a: number) { this.r = r; this.g = g; this.b = b; this.a = a; return this; }, writable: true });
    const G = Graphics as any;
    if (!G.LineJoin) { G.LineJoin = { BEVEL: 0, ROUND: 1, MITER: 2 }; undo.push(() => { delete G.LineJoin; }); }
    if (!G.LineCap) { G.LineCap = { BUTT: 0, ROUND: 1, SQUARE: 2 }; undo.push(() => { delete G.LineCap; }); }
    for (const m of ['arc', 'bezierCurveTo', 'circle', 'clear', 'close', 'ellipse', 'fill', 'lineTo', 'moveTo', 'quadraticCurveTo', 'rect', 'roundRect', 'stroke']) {
        patch(G.prototype, m, { value: noop, writable: true });
    }
    patch(G.prototype, 'getMaterialInstance', { value: () => null, writable: true });
    try { fn(); } finally { undo.forEach((u) => u()); }
}

export function createSkillBannerTacticVfxReuseSuite(): TestSuite {
    const suite = new TestSuite('SkillBannerTacticVfxReuse (手感打磨 #13 #14 PROG-2-11067)');

    suite.test('SkillNameBanner：連續施放只用同一個節點，節點數不增加', () => withCcShims(() => {
        battleOverlayArbiter().reset();
        const parent = new Node('BattleRoot');
        const banner = new SkillNameBanner(() => parent);
        banner.push({ side: 'player', caster: '呂布', names: ['方天畫戟'] });
        const first = (banner as unknown as { node: Node | null }).node;
        assert.isTrue(!!first, '第一次施放後應建立節點');
        for (let i = 0; i < 6; i++) {
            banner.push({ side: i % 2 === 0 ? 'enemy' : 'player', caster: '張飛', names: [`招式${i}`] });
        }
        const after = (banner as unknown as { node: Node | null }).node;
        assert.isTrue(after === first, '連續施放不應換節點');
        assert.equals(countNamed(parent, 'SkillNameBanner'), 1, '父節點下只應有一個橫幅節點');
        banner.destroy();
    }));

    suite.test('SkillNameBanner：節點真失效才重建；父節點換了只重新掛載', () => withCcShims(() => {
        battleOverlayArbiter().reset();
        let parent = new Node('BattleRootA');
        const banner = new SkillNameBanner(() => parent);
        banner.push({ side: 'player', caster: '關羽', names: ['青龍偃月'] });
        const first = (banner as unknown as { node: Node }).node;

        // 父節點換成新的有效節點：應重新掛載、保留同一節點
        const parentB = new Node('BattleRootB');
        parent = parentB;
        banner.push({ side: 'player', caster: '關羽', names: ['青龍偃月'] });
        assert.isTrue((banner as unknown as { node: Node }).node === first, '父節點換了不應重建節點');
        assert.equals(countNamed(parentB, 'SkillNameBanner'), 1, '節點應掛到新父節點下');

        // 節點真失效：應重建一次
        Object.defineProperty(first, 'isValid', { value: false, configurable: true });
        banner.push({ side: 'enemy', caster: '曹操', names: ['奸雄'] });
        const rebuilt = (banner as unknown as { node: Node }).node;
        assert.isTrue(rebuilt !== first, '節點失效後應重建');
        assert.isTrue(rebuilt.isValid, '重建後的節點應有效');
        banner.destroy();
    }));

    suite.test('TacticVfxPlayer：連續施放（前搖＋命中）只建一個節點，節點數不隨施放次數增加', () => withCcShims(() => {
        const parent = new Node('BattleRoot');
        const player = new TacticVfxPlayer(() => parent, () => 1);
        const groups = ['fire', 'water', 'wind', 'heal', 'haste', 'morale', 'stun'] as const;
        let played = 0;
        for (let round = 0; round < 3; round++) {
            for (const g of groups) {
                if (player.playWindup(g, 0, 0, 1, 1, 0.4)) played++;
                if (player.playHit(g, 64, 0, 1, 1)) played++;
                player.update(0.2);
                player.update(2.0);
            }
        }
        assert.isTrue(played > groups.length, '應有多次施放成功播出');
        const node = (player as unknown as { node: Node | null }).node;
        assert.isTrue(!!node, '施放後應有一個特效節點');
        assert.equals(countNamed(parent, 'TacticVfx'), 1, '父節點下只應有一個 TacticVfx 節點');
        player.destroy();
    }));

    suite.test('直拿時橫幅放大到畫面寬的八成，橫拿維持原寸', () => {
        assert.isTrue(Math.abs(skillBannerScale(1920, 4157) * 560 - 1536) < 1);
        assert.equals(1, skillBannerScale(2338, 1080));
    });

    return suite;
}
