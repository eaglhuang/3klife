// @spec-source → 武將詳情皮膚關頁後歸還
import { assert, TestSuite } from './TestRunner';
import { DetailSkinArt } from '../assets/scripts/ui/general-detail/DetailSkinArt';

export function createDetailSkinReleaseSuite(): TestSuite {
    const suite = new TestSuite('詳情皮膚借還');
    // 共用假圖沒有 destroy：每條測試自己補、跑完還原，不靠別的測試順序
    const addTest = suite.test.bind(suite);
    suite.test = ((name: string, run: () => unknown) => addTest(name, async () => {
        const proto = (require('cc') as any).SpriteFrame.prototype;
        const had = 'destroy' in proto;
        if (!had) proto.destroy = () => true;
        try { await run(); } finally { if (!had) delete proto.destroy; }
    })) as typeof suite.test;
    const OWN = 'ui/general-detail-sapphire/bg/texture', SHARED = 'ui/stat-icons/stat_luk/texture';

    /** 假資源範圍：回呼排著，refs 記每條路徑的借用數 */
    const rig = () => {
        const refs: Record<string, number> = {}, calls: string[] = [], waiting: Array<() => void> = [];
        const scopes: string[] = [];
        const open = (name: string) => {
            scopes.push(name);
            const held: string[] = [];
            const scope = {
                disposed: false,
                load: (path: string) => {
                    const key = `${path}/texture`;
                    calls.push(key);
                    return { then: (done: (lease: unknown) => void) => waiting.push(() => {
                        if (scope.disposed) { done(null); return; }
                        refs[key] = (refs[key] ?? 0) + 1;
                        held.push(key);
                        done({ asset: {}, path, release: () => undefined });
                    }) };
                },
                dispose: () => { scope.disposed = true; held.splice(0).forEach((key) => refs[key]--); },
            };
            return scope;
        };
        let detached = 0;
        const art = new DetailSkinArt(open as any, [{ path: OWN }, { path: SHARED }], () => true, () => undefined, (frames) => { detached += frames.size; });
        return { art, refs, calls, scopes, flush: () => waiting.splice(0).forEach((go) => go()), detached: () => detached };
    };

    suite.test('只還本頁資料夾的圖；共用圖留著；再開只補載還掉的', () => {
        const r = rig();
        {
            r.art.ensure();
            r.art.ensure();
            assert.equals(2, r.calls.length, '載入中不重複借');
            r.flush();
            r.art.release();
            r.art.release();
            assert.equals('0,1,1', `${r.refs[OWN]},${r.refs[SHARED]},${r.detached()}`);
            assert.isTrue(!r.art.get(OWN) && !!r.art.get(SHARED));
            r.art.ensure();
            assert.equals(3, r.calls.length);
            r.flush();
            assert.equals(1, r.refs[OWN]);
            assert.equals('GeneralDetail,GeneralDetailShared,GeneralDetail', r.scopes.join(), '範圍重複使用，不是每張圖開一個');
        }
    });

    suite.test('載到一半就還：晚到的不借', () => {
        const r = rig();
        {
            r.art.ensure();
            r.art.release();
            r.flush();
            assert.equals(undefined, r.refs[OWN], '晚到的沒有借走');
            r.art.ensure();
            r.flush();
            assert.equals(1, r.refs[OWN]);
        }
    });

    suite.test('關頁是延後還，馬上再開就取消', () => {
        const r = rig();
        const realSet = global.setTimeout, realClear = global.clearTimeout;
        const timers = new Map<number, () => void>();
        let id = 0;
        (global as any).setTimeout = (fn: () => void) => { timers.set(++id, fn); return id; };
        (global as any).clearTimeout = (t: number) => { timers.delete(t); };
        try {
            r.art.ensure();
            r.flush();
            r.art.releaseLater();
            assert.equals(1, r.refs[OWN]);
            r.art.ensure();
            assert.equals(0, timers.size);
            r.art.releaseLater();
            Array.from(timers.values()).forEach((fn) => fn());
            assert.equals(0, r.refs[OWN]);
        } finally { (global as any).setTimeout = realSet; (global as any).clearTimeout = realClear; }
    });

    return suite;
}
