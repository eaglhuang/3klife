/** 大爆發演出要開得起來：開場改字讀到「宣告在後面」的變數會直接拋錯，上課演出整段被跳過 */
import { Label, Node } from 'cc';
import * as engine from 'cc';
import { assert, TestSuite } from './TestRunner';
import { openAcademyBurst } from '../assets/scripts/ui/coreux/AcademyBurstScene';

export function createAcademyBurstOpenSuite(): TestSuite {
    const suite = new TestSuite('AcademyBurstOpen（大爆發開場）');
    suite.test('有教官加成時開得起來，不拋錯', () => {
        // 共用假件沒有掛子節點等方法：只在這個測試裡補，做完還原
        const proto: any = (Node as any).prototype;
        const added: string[] = [];
        const fill: Record<string, unknown> = { addChild(this: any, c: any) { c.parent = this; this.children.push(c); }, setPosition() {}, setScale() {}, setSiblingIndex() {}, destroy() {}, setRotationFromEuler() {} };
        for (const k of Object.keys(fill)) if (!proto[k]) { proto[k] = fill[k]; added.push(k); }
        const cc: any = engine;
        const mask = cc.Mask?.Type;
        if (cc.Mask && !cc.Mask.Type) cc.Mask.Type = { GRAPHICS_ELLIPSE: 1, GRAPHICS_RECT: 0 };
        const parent = new (Node as any)('parent');
        const ui = {
            blockingRoot: (p: any, name: string) => { const n: any = new (Node as any)(name); p.children.push(n); n.parent = p; return n; },
            pillButton: () => ({ string: '' }) as unknown as Label,
        };
        const input: any = { before: 10, after: 30, failed: false, stat: 'int', mentorGain: 5, extraGains: [], split: { mentors: [{ id: 'a', name: '甲', amount: 5 }] }, tr: (_k: string, f: string) => f };
        let error = '';
        try { openAcademyBurst(parent, input, { mentors: [{ id: 'a', name: '甲' }], gain: 20 }, ui as never, () => undefined).dispose(); }
        catch (e: any) { error = `${e.name}: ${e.message}`; }
        finally { for (const k of added) delete proto[k]; if (cc.Mask) cc.Mask.Type = mask; }
        assert.equals('', error.startsWith('ReferenceError') ? error : '', '開場拋出 ReferenceError');
        assert.equals('', error, '開場拋錯');
    });
    return suite;
}
