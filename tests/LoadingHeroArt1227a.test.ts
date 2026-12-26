/**
 * 載入畫面武將圖（1227-a）：手上的圖先用、最多另外下載 2 位、晚到不丟、沒圖用暫代像、借幾次還幾次。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { LoadingHeroSwap } from '../assets/scripts/ui/loading/LoadingHeroSwap';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { MirrorArtHold, mirrorHeroKind, planMirrorHeroRotation, type MirrorArtProbe } from '../assets/scripts/ui/core/UIBloodlineMirrorHeroFeed';

const flush = () => new Promise((r) => setTimeout(r, 0));
const people = (...ids: string[]) => ids.map((id) => ({ id, name: id }));
const probe = (memory: string[], bundled: (p: string) => boolean): MirrorArtProbe => ({
    inMemory: (p) => memory.some((id) => p.endsWith(`/${id}_portrait`)),
    bundled,
});

function fakeLayer(log: string[], name: string) {
    let done: () => void = () => undefined;
    return {
        show: (id: string) => { log.push(`${name}:show:${id}`); return new Promise<void>((r) => { done = r; }); },
        clear: () => { log.push(`${name}:clear`); },
        arrive: async () => { done(); await flush(); },
    };
}

export function createLoadingHeroArt1227aSuite(): TestSuite {
    const suite = new TestSuite('LoadingHeroArt 載入畫面武將圖（1227-a）');
    suite.test('手上有立繪的排第一，另外下載最多 2 位且都有半身像', () => {
        const p = probe(['liu-bei'.replace(/-/g, '_')], (x) => !x.includes('/bust/') || /\/(cao_cao|guan_yu|lu_bu|dian_wei)_bust$/.test(x));
        const all = people('liu-bei', 'cao-cao', 'guan-yu', 'lu-bu', 'dian-wei', 'a', 'b', 'c');
        for (const roll of [0, 0.3, 0.999999]) {
            const plan = planMirrorHeroRotation(people('a', 'b'), all, () => roll, p);
            assert.equals('liu-bei', plan[0].id);
            assert.equals(3, plan.length);
            assert.isTrue(plan.slice(1).every((e) => ['cao-cao', 'guan-yu', 'lu-bu', 'dian-wei'].includes(e.id)), plan.map((e) => e.id).join(','));
        }
    });

    suite.test('手上沒圖、沒有任何半身像：用頭像，仍最多 2 位；不下載整張立繪', () => {
        const p = probe([], (x) => !x.includes('/bust/'));
        const plan = planMirrorHeroRotation([], people('a', 'b', 'c', 'd'), () => 0, p);
        assert.equals(2, plan.length);
        assert.equals('avatar', mirrorHeroKind('a', p));
    });

    suite.test('下一位載好才換；正在載時不插隊', async () => {
        const log: string[] = [];
        const a = fakeLayer(log, 'a');
        const b = fakeLayer(log, 'b');
        const swap = new LoadingHeroSwap(a, b);
        const ready: string[] = [];
        swap.onReady = (id) => ready.push(id);
        void swap.prepare('x', 'bust');
        void swap.prepare('y', 'bust');
        assert.isFalse(swap.commit('x'));
        assert.equals('b:show:x', log.join(','));
        await b.arrive();
        assert.equals('x', ready.join(','));
        assert.isTrue(swap.commit('x'));
        assert.isTrue(swap.front === b && swap.back === a);
        void swap.prepare('y', 'bust');
        assert.isFalse(swap.commit('y'), '沒到就停在目前這位');
        await a.arrive();
        assert.isTrue(swap.commit('y'));
    });

    suite.test('歸還：兩層都 clear；晚到的不再通知；之後可再用', async () => {
        const log: string[] = [];
        const a = fakeLayer(log, 'a');
        const b = fakeLayer(log, 'b');
        const swap = new LoadingHeroSwap(a, b);
        const ready: string[] = [];
        swap.onReady = (id) => ready.push(id);
        void swap.prepare('x', 'bust');
        swap.reset();
        await b.arrive();
        assert.equals(0, ready.length);
        assert.equals('b:show:x,a:clear,b:clear', log.join(','));
        void swap.prepare('z', 'avatar');
        await b.arrive();
        assert.equals('z', ready.join(','));
    });

    suite.test('背景：release 走資源範圍 dispose，之後可再借', async () => {
        const resource = services().resource as any;
        const saved = resource.scope;
        let opened = 0; let disposed = 0;
        resource.scope = () => { opened += 1; return { load: async () => ({ asset: {} }), dispose: () => { disposed += 1; } }; };
        try {
            const hold = new MirrorArtHold();
            await hold.load('bg'); await hold.load('bg');
            hold.release(); hold.release();
            await hold.load('bg');
            hold.release();
            assert.equals(2, opened);
            assert.equals(2, disposed);
        } finally { resource.scope = saved; }
    });

    suite.test('記憶體裡只有半身像的也排第一、不佔下載名額', () => {
        const p: MirrorArtProbe = { inMemory: (x) => x.endsWith('/c_bust'), bundled: () => true };
        const plan = planMirrorHeroRotation([], people('a', 'b', 'c', 'd'), () => 0.999999, p);
        assert.equals('c', plan[0].id);
        assert.equals(3, plan.length);
    });

    suite.test('接線：下一位載好才換、離場與銷毀都歸還', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LoadingScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('if (!page.commit(upcoming.id))') > 0 && src.indexOf('if (!page.commit(upcoming.id))') < src.indexOf('this._mirrorLoadingShown = upcoming;'));
        assert.contains(src, 'if (this._mirrorTick) this.unschedule(this._mirrorTick);');
        assert.contains(src, 'this._loadingPage?.release();\n        this._mirrorArtHold.release();');
        assert.contains(src.slice(src.indexOf('onDestroy()')), 'this._releaseMirrorArt();');
    });

    return suite;
}
