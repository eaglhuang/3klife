/**
 * LordVisitDigest.test.ts — 諸侯來訪合一頁（?visitDigest=1）：逐列自己選，結果與逐個跳一致。
 */
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { digestViewPort, visitDigestEnabled } from '../assets/scripts/ui/components/LordVisitDigest';
import { LordInteractionFlow, type LordInteractionViewPort } from '../assets/scripts/ui/core/LordInteractionFlow';
import { applyPlayerDeltaTo } from '../assets/scripts/ui/core/LordInteractionResources';
import { dropChosenLordEvent, toPendingLordReport, type PendingLordReport } from '../assets/scripts/ui/core/LordVisitStore';
import type { SeasonWorldReport, WorldStageEvent } from '../assets/scripts/core/systems/WorldStageTypes';

const visit = (id: string, gold: number, relation: number): WorldStageEvent => ({
    id, season: 5, kind: 'gift', nationId: 'wei', headlineKey: `head.${id}`, message: id, involvesPlayer: true, effects: [],
    playerChoices: [
        { id: 'yes', labelKey: 'yes', label: 'yes', effects: [{ factionId: 'player', stat: 'gold', delta: gold }, { factionId: 'wei', stat: 'relation', delta: relation }] },
        { id: 'no', labelKey: 'no', label: 'no', effects: [{ factionId: 'wei', stat: 'relation', delta: -relation }] },
    ],
} as unknown as WorldStageEvent);
/** 黃金 300：先花 500（扣到 0）再收 200，順序反過來結果不同 */
const EVENTS = [visit('a', -500, 10), visit('b', 200, 5), visit('c', -100, 3)];

const find = (root: Node, name: string): Node | null => {
    if (root.name === name) return root;
    for (const c of root.children) { const hit = find(c, name); if (hit) return hit; }
    return null;
};
const tap = (node: Node): void => { node.emit(Node.EventType.TOUCH_START); node.emit(Node.EventType.TOUCH_END); };

function run(digest: boolean, size: readonly [number, number], events: readonly WorldStageEvent[], store: PendingLordReport[] = []) {
    const screen = new Node('Screen');
    screen.addComponent(UITransform).setContentSize(size[0], size[1]);
    const panel = new Node('PanelRoot');
    panel.parent = screen;
    panel.addComponent(UITransform);
    const report = { season: 5, events: [...events] } as unknown as SeasonWorldReport;
    store.splice(0, store.length, toPendingLordReport(report)!);
    const log: string[] = [];
    const wallet = { gold: 300 };
    const timers: Array<() => void> = [];
    let single: ((id: string) => void) | null = null;
    let hidden = 0;
    const inner: LordInteractionViewPort = {
        show: (_view, onChoose) => { single = onChoose; }, showReaction: () => undefined, showFloatLines: () => undefined, hide: () => { hidden++; },
    };
    let flow: LordInteractionFlow;
    const port = !digest ? inner : digestViewPort(inner, { panel, screen, upcoming: () => flow.upcoming(), open: () => undefined, lookup: (key) => key });
    flow = new LordInteractionFlow({
        table: { player: {} }, nameOf: (id) => id,
        profileOf: (id) => ({ factionId: id, surname: '曹', displayName: '曹操', factionColor: '#000000', traits: { aggression: 50, cunning: 50, honor: 50 } }),
        t: (key) => key, pickLine: () => null, axesOf: () => null, view: port,
        applyPlayerDelta: (delta) => applyPlayerDeltaTo(delta, {
            goldOwned: () => wallet.gold, grantGold: (n) => { wallet.gold += n; }, spendGold: (n) => { wallet.gold -= n; }, adjustFood: () => undefined,
        }),
        applyNationDelta: (id, stat, delta) => { log.push(`${id}.${stat}${delta}`); },
        onChosen: (id) => { log.push(id); dropChosenLordEvent(store, id); },
        schedule: (fn) => { timers.push(fn); },
    });
    flow.onSeasonReport(report);
    return {
        screen, panel, wallet, log, store, flow,
        list: () => find(panel, 'LordVisitDigest'),
        hidden: () => hidden,
        single: (id: string) => single?.(id),
        settle: () => { for (const fn of timers.splice(0)) fn(); },
    };
}

/** 目前開放的那一列按鈕；清單可能翻頁，row 是第幾則 */
const press = (list: Node, row: number, option: number): void => tap(find(list, `UiButton:lordVisit.digest.r${row}o${option}`)!);

export function createLordVisitDigestSuite(): TestSuite {
    const suite = new TestSuite('LordVisitDigest (諸侯來訪合一頁)');

    suite.test('開關：只有預覽版且網址 visitDigest=1', () => {
        assert.isTrue(visitDigestEnabled(true, '?a=1&visitDigest=1'));
        assert.isFalse(visitDigestEnabled(false, '?visitDigest=1'));
        assert.isFalse(visitDigestEnabled(true, '?visitDigest=10'));
        assert.isFalse(visitDigestEnabled(true));
    });

    suite.test('同樣的選擇：清單與逐個跳的黃金、邦交、紀錄、剩餘待抉擇一致', () => withNodes(() => {
        for (const picks of [[0, 0, 0], [1, 0, 1], [0, 1, 0]]) {
            const one = run(false, [390, 844], EVENTS);
            for (const p of picks) { one.single(p ? 'no' : 'yes'); one.settle(); }
            const all = run(true, [390, 844], EVENTS);
            picks.forEach((p, row) => { press(all.list()!, row, p); all.settle(); });
            assert.equals(one.wallet.gold, all.wallet.gold);
            assert.equals(one.log.join(), all.log.join());
            assert.equals(0, all.store.length);
            assert.equals(null, all.list());
            assert.equals(1, all.hidden());
        }
    }));

    suite.test('不代選：沒按什麼都不套用；後面的列停用；連按不重複；中途離開剩下的還在', () => withNodes(() => {
        const t = run(true, [390, 844], EVENTS);
        assert.equals('', t.log.join());
        press(t.list()!, 1, 0);
        assert.equals('', t.log.join(), '第二列不能先選');
        press(t.list()!, 0, 0);
        assert.equals('wei.relation10,a', t.log.join());
        const early = find(t.list()!, 'UiButton:lordVisit.digest.r1o0')!;
        tap(early);
        assert.equals('wei.relation10,a', t.log.join(), '停留期間不能再選');
        t.settle();
        assert.equals('b,c', t.store[0].events.map((e) => e.id).join());
        assert.equals(3, t.flow.remaining + 1);
    }));

    suite.test('只有一則走原面板', () => withNodes(() => {
        const t = run(true, [390, 844], EVENTS.slice(0, 1));
        assert.equals(null, t.list());
        t.single('yes');
        t.settle();
        assert.equals(1, t.hidden());
    }));

    suite.test('直橫向：內容都在框內，翻頁看得到每一則', () => withNodes(() => {
        const many = Array.from({ length: 7 }, (_, i) => visit(`e${i}`, 10, 1));
        for (const size of [[390, 844], [844, 390]] as const) {
            const t = run(true, size, many);
            const seen = new Set<string>();
            for (let turn = 0; turn < 7; turn++) {
                const content = find(t.list()!, 'Content')!;
                const box = content.getComponent(UITransform)!;
                for (const c of content.children) {
                    const own = c.getComponent(UITransform)!;
                    assert.isTrue(Math.abs(c.position.x) + own.width / 2 <= box.width / 2 + 0.5 && Math.abs(c.position.y) + own.height / 2 <= box.height / 2 + 0.5, `${size[0]} ${c.name} 超框`);
                    if (c.name.startsWith('Row')) seen.add(c.name);
                }
                const next = find(t.list()!, 'UiButton:lordVisit.digestNext');
                if (next) tap(next);
            }
            assert.equals(7, seen.size, `${size[0]} 有列沒顯示到`);
        }
    }));

    return suite;
}
