/**
 * EventModalRotate.test.ts — 事件窗開著時轉向：尺寸改變合併到下一幀只重建一次（否則引擎排序到已銷毀節點、畫面停住）。
 */
import { assert, TestSuite } from './TestRunner';

const cc = require('cc');
const { EventModalView } = require('../assets/scripts/ui/components/EventModalView');

interface Queued { event: string; fn: () => void; target: unknown }

/** 假 director（下一幀＝frame()）與會帶 target 呼叫的假容器 */
function rig() {
    const queue: Queued[] = [];
    const saved = { director: cc.director, Director: cc.Director };
    cc.Director = { EVENT_BEFORE_UPDATE: 'director_before_update' };
    cc.director = {
        once: (event: string, fn: () => void, target: unknown) => { queue.push({ event, fn, target }); },
        off: (event: string, fn: () => void, target: unknown) => {
            const i = queue.findIndex((q) => q.event === event && q.fn === fn && q.target === target);
            if (i >= 0) queue.splice(i, 1);
        },
    };
    const host: any = { isValid: true };
    let listeners: Array<{ fn: () => void; target: unknown }> = [];
    host.on = (_event: string, fn: () => void, target: unknown) => { listeners.push({ fn, target }); };
    host.off = (_event: string, fn: () => void) => { listeners = listeners.filter((l) => l.fn !== fn); };
    let builds = 0;
    const view = new EventModalView(() => host, {
        rootName: 'SeasonEventHost',
        optionNames: ['a', 'b'],
        skins: { getButtonSkin: async () => null },
        raise: () => undefined,
    });
    // 只驗「什麼時候重建」：畫面內容換成計次（真引擎的節點排序假引擎做不出來）
    (view as any)._build = () => { builds += 1; };
    const option = { title: '收下', cost: '無', benefit: '聲望', icon: 'gold' };
    return {
        view,
        model: (generalId: string) => ({ generalId, heading: '事件', line: '稟報', options: [option, option] }),
        builds: () => builds,
        listeners: () => listeners.length,
        queued: () => queue.length,
        resize: () => { listeners.forEach((l) => l.fn.call(l.target)); },
        frame: () => { queue.splice(0).forEach((q) => q.fn.call(q.target)); },
        restore: () => { cc.director = saved.director; cc.Director = saved.Director; },
    };
}

function run(body: (r: ReturnType<typeof rig>) => void): void {
    const r = rig();
    try { body(r); } finally { r.view.dismiss(); r.restore(); }
}

export function createEventModalRotateSuite(): TestSuite {
    const suite = new TestSuite('EventModalRotate');

    suite.test('同一幀兩次尺寸改變：當幀不重建，下一幀只重建一次', () => run((r) => {
        void r.view.show(r.model('zhao-yun'));
        assert.equals(1, r.builds());
        r.resize();
        r.resize();
        assert.equals(1, r.builds(), '同一幀不可銷毀重建');
        r.frame();
        assert.equals(2, r.builds());
        r.resize();
        r.frame();
        assert.equals(3, r.builds(), '下一次轉向照常重建');
    }));

    suite.test('換武將的 refresh 與尺寸改變走同一個排隊，只重建一次', () => run((r) => {
        void r.view.show(r.model('zhao-yun'));
        r.view.refresh(r.model('guan-yu'));
        r.resize();
        assert.equals(1, r.builds());
        r.frame();
        assert.equals(2, r.builds());
    }));

    suite.test('排隊中關窗：取消，之後不再重建，也不再聽尺寸改變', () => run((r) => {
        void r.view.show(r.model('zhao-yun'));
        r.resize();
        r.view.dismiss();
        assert.equals(0, r.queued());
        assert.equals(0, r.listeners());
        r.frame();
        assert.equals(1, r.builds());
    }));

    return suite;
}
