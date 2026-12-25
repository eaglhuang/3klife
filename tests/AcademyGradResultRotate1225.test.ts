/**
 * AcademyGradResultRotate1225.test.ts — 結業結算手機頁開著時轉向：直式露出並重畫、橫屏收起，來回不重建、不丟狀態。
 */
import { view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { AcademyGradResultPage } from '../assets/scripts/ui/coreux/AcademyGradResultPage';
import type { AcademyGradView } from '../assets/scripts/ui/coreux/AcademyGradLayout';

const PHONE = { width: 1080, height: 1920 };
const LANDSCAPE = { width: 1920, height: 1080 };

function withSize<T>(size: { width: number; height: number }, fn: () => T): T {
    const original = view.getVisibleSize;
    (view as { getVisibleSize: unknown }).getVisibleSize = () => size;
    try { return fn(); } finally { (view as { getVisibleSize: unknown }).getVisibleSize = original; }
}

export function createAcademyGradResultRotate1225Suite(): TestSuite {
    const suite = new TestSuite('AcademyGradResultRotate1225 (結業結算手機頁轉向)');

    suite.test('直式開；轉橫屏收起（不畫舊橫版）；轉回直式露出並重畫，頁面不重建', () => {
        const parent = { children: [] as unknown[], getChildByName: () => null };
        const state = { made: 0, shows: 0, hides: 0, renders: 0, resize: (() => undefined) as () => void };
        const page = new AcademyGradResultPage(true, () => {
            state.made++;
            return {
                node: { isValid: true, parent, setSiblingIndex: () => undefined, on: (_e: string, fn: () => void) => { state.resize = fn; } } as never,
                show: () => { state.shows++; },
                hide: () => { state.hides++; },
                render: () => { state.renders++; },
            };
        });
        const data = {} as AcademyGradView;
        assert.isTrue(withSize(PHONE, () => page.sync(parent as never, data, () => undefined)));
        assert.equals(1, state.made);
        assert.equals(1, state.shows);

        withSize(LANDSCAPE, () => state.resize());
        assert.equals(1, state.hides);

        const rendersBefore = state.renders;
        withSize(PHONE, () => state.resize());
        assert.equals(2, state.shows);
        assert.equals(rendersBefore + 1, state.renders);
        assert.equals(1, state.made);
    });

    suite.test('收起的節點收不到尺寸事件：靠父節點轉回直式露出', () => {
        let parentResize = (): void => undefined;
        const parent = { children: [] as unknown[], getChildByName: () => null, on: (_e: string, fn: () => void, ctx: unknown) => { parentResize = fn.bind(ctx); } };
        const state = { shows: 0, resize: (() => undefined) as () => void };
        const node = { isValid: true, active: false, parent, setSiblingIndex: () => undefined, on: (_e: string, fn: () => void) => { state.resize = fn; } };
        const page = new AcademyGradResultPage(true, () => ({
            node: node as never,
            show: () => { node.active = true; state.shows++; },
            hide: () => { node.active = false; },
            render: () => undefined,
        }));
        withSize(PHONE, () => page.sync(parent as never, {} as AcademyGradView, () => undefined));
        withSize(LANDSCAPE, () => state.resize());
        assert.isFalse(node.active);
        withSize(PHONE, () => parentResize());
        assert.isTrue(node.active);
        assert.equals(2, state.shows);
    });

    suite.test('橫屏時已收起：轉向事件不會把頁面露出來', () => {
        const parent = { children: [] as unknown[], getChildByName: () => null };
        const state = { shows: 0, hides: 0, resize: (() => undefined) as () => void };
        const page = new AcademyGradResultPage(true, () => ({
            node: { isValid: true, parent, setSiblingIndex: () => undefined, on: (_e: string, fn: () => void) => { state.resize = fn; } } as never,
            show: () => { state.shows++; },
            hide: () => { state.hides++; },
            render: () => undefined,
        }));
        assert.isFalse(withSize(LANDSCAPE, () => page.sync(parent as never, {} as AcademyGradView, () => undefined)));
        const showsBefore = state.shows;
        withSize(PHONE, () => state.resize());
        assert.equals(showsBefore, state.shows);
    });

    return suite;
}
