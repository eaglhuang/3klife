/**
 * TallyListScrollRelease.test.ts — 虎符卡列表捲動時的圖借還次數。
 * 用真的 createResourceHub 接假底層，讓 mountTallyCard／update 走真實的卡面畫法，模擬 50 張卡往下捲再捲回來一趟。
 * 測試內只替換 ServiceLoader.instance，結束時還原；cc 節點方法借用 UiKit.test 的 withNodes（跑完即還原）。
 */
import { Node, UITransform } from 'cc';
import { createResourceHub } from '../assets/scripts/core/systems/ResourceHubCore';
import type { ResourceBackend, ResourceHub, ResourceScope } from '../assets/scripts/core/systems/ResourceScope';
import type { TallyCardView, TallyCardOptions } from '../assets/scripts/ui/kit/UiTallyTypes';
import { assert, TestSuite } from './TestRunner';

const THEME = require('../assets/resources/ui-spec/tiger-tally-card-theme.json');
const TOTAL = 50;
const VISIBLE = 6;
const text = (literal: string) => ({ literal });

function fakeBackend() {
    const requested: string[] = [];
    const st = { loads: 0, releases: 0 };
    const backend: ResourceBackend = {
        load: async (req) => {
            st.loads++;
            requested.push(req.path);
            const asset = { path: req.path, texture: {}, rect: { x: 0, y: 0, width: 64, height: 64 }, originalSize: { width: 64, height: 64 } };
            let done = false;
            return { asset, dispose: () => { if (!done) { done = true; st.releases++; } } };
        },
        has: () => true,
        instantiate: () => { throw new Error('no spawn in this test'); },
    };
    return { backend, st, requested };
}

const viewAt = (i: number): TallyCardView => ({
    id: `c${i}`, name: text(`兵${i}`), troopType: 'cavalry', rarity: 'SSR', stars: 3,
    ownership: { kind: 'owned', count: 1 }, artId: `ui/tiger-tally/card-art/t${i}`,
    matchup: { kind: 'good', reason: text('剋制弓兵') },
} as TallyCardView);

/** 捲動一趟：視窗從第 0 位往下到最後一位，再捲回第 0 位；每次每個槽位用 update 換成新資料 */
const SCROLL = [...Array.from({ length: TOTAL - VISIBLE + 1 }, (_, i) => i), ...Array.from({ length: TOTAL - VISIBLE }, (_, i) => TOTAL - VISIBLE - 1 - i)];

async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) await new Promise<void>((r) => setTimeout(r, 0));
}

async function withService<T>(run: (hub: ResourceHub, fb: ReturnType<typeof fakeBackend>) => Promise<T>): Promise<T> {
    const holder = require('../assets/scripts/core/managers/ServiceLoader').ServiceLoader as { instance: unknown };
    const prev = holder.instance;
    const fb = fakeBackend();
    const hub = createResourceHub(fb.backend);
    // 沿用原本的服務（i18n 等），只換 resource
    const base = require('../assets/scripts/core/managers/ServiceLoader').services() as object;
    holder.instance = Object.assign(Object.create(base), {
        resource: { scope: (name: string) => hub.scope(name), loadJson: async () => THEME, loadSpriteFrame: async () => null },
    });
    try {
        return await run(hub, fb);
    } finally {
        holder.instance = prev;
    }
}

/** 掛 VISIBLE 張卡，捲一趟；list 有給範圍就傳進卡（列表情境） */
async function scrollOnce(parent: Node, options: TallyCardOptions, scope?: ResourceScope): Promise<{ cards: Array<{ update(v: TallyCardView): void; destroy(): void }> }> {
    const { mountTallyCard } = require('../assets/scripts/ui/kit/UiTallyCard') as typeof import('../assets/scripts/ui/kit/UiTallyCard');
    const opts: TallyCardOptions = scope ? { ...options, scope } : options;
    const cards = Array.from({ length: VISIBLE }, (_, s) => mountTallyCard(parent, viewAt(s), opts, () => undefined));
    cards.forEach((c, s) => c.place(s * 240, 0, 200));
    await settle();
    for (const pos of SCROLL) {
        cards.forEach((c, s) => c.update(viewAt(pos + s)));
        await settle();
    }
    return { cards };
}

function hostNode(): Node {
    const node = new Node('TallyHost');
    node.addComponent(UITransform).setContentSize(1080, 2338);
    return node;
}

export function createTallyListScrollReleaseSuite(): TestSuite {
    const suite = new TestSuite('虎符卡列表捲動的圖借還');
    const { withNodes } = require('./UiKit.test') as typeof import('./UiKit.test');

    suite.test('沒有列表範圍（現行）：50 張捲下去再捲回，每次換資料都重新借圖', () => withNodes(() => withService(async (hub, fb) => {
        const parent = hostNode();
        await scrollOnce(parent, { size: 'cell' });
        const distinct = new Set(fb.requested).size;
        const baseline = distinct;
        console.log(`NUMBERS no-scope loads=${fb.st.loads} releases=${fb.st.releases} distinctPaths=${distinct} baselineLoads=${baseline}`);
        assert.isTrue(fb.st.loads > baseline, `現行做法捲回時會重載：loads=${fb.st.loads} baseline=${baseline}`);
        assert.isTrue(fb.st.releases > 0, '現行做法每次換資料就還掉舊圖');
    })));

    suite.test('列表共用範圍：同一趟捲動每張圖只借一次；列表銷毀後全部歸還，帳目回到起點', () => withNodes(() => withService(async (hub, fb) => {
        const parent = hostNode();
        const start = hub.stats();
        const listScope = hub.scope('TallyCardList');
        const { cards } = await scrollOnce(parent, { size: 'cell' }, listScope);
        const distinct = new Set(fb.requested).size;
        console.log(`NUMBERS list-scope loads=${fb.st.loads} releases=${fb.st.releases} distinctPaths=${distinct} baselineLoads=${distinct}`);
        assert.equals(distinct, fb.st.loads, '共用範圍下每張圖只向底層載一次');
        assert.equals(0, fb.st.releases, '捲動中不歸還（列表還開著）');
        cards.forEach((c) => c.destroy());
        listScope.dispose();
        assert.equals(fb.st.loads, fb.st.releases, '列表銷毀後全部歸還');
        const end = hub.stats();
        assert.equals(start.scopes, end.scopes, '範圍數回到起點');
        assert.equals(start.assets, end.assets, '帳上資源回到起點');
        assert.equals(start.borrows, end.borrows, '借用筆數回到起點');
    })));

    return suite;
}
