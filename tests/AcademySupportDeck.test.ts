/**
 * AcademySupportDeck.test.ts — 支援卡編組（PROG-2-11337）
 *
 * 1. 版面：節點名稱唯一、View 與控制器用到的 id 都存在、皮膚槽齊全、字級下限、清單列數與高度
 * 2. ViewModel：6 槽（第 6 槽好友借用未開放）、鎖定槽、羈絆發光、篩選鈕、唯讀、合計加成
 * 3. 控制器：加入／移出／換卡／確定／返回、捲動時列節點重用
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { ACADEMY_COURSE_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { SAME_SCHOOL_BOND_MIN } from '../assets/scripts/core/systems/nurture/AcademySameSchoolTraining';
import {
    academySupportDeckView,
    normalizeSupportDeck,
    placeSupportCard,
    SUPPORT_DECK_POOL,
    SUPPORT_DECK_ROW_HEIGHT,
    supportDeckBoostPct,
    supportDeckFirstRow,
    supportDeckRowSlots,
    supportDeckTotals,
    type SupportDeckCard,
    type SupportDeckViewModel,
} from '../assets/scripts/ui/core/AcademySupportDeckView';
import { AcademySupportDeckController, type SupportDeckButtonBinding } from '../assets/scripts/ui/core/AcademySupportDeckController';
import type { AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';

interface LayoutNode {
    name: string;
    type: string;
    id?: string;
    height?: number | string;
    skinSlot?: string;
    styleSlot?: string;
    widget?: { left?: number | string };
    children?: LayoutNode[];
}

const SPEC = path.resolve(__dirname, '../assets/resources/ui-spec');
const readJson = <T>(rel: string): T => JSON.parse(fs.readFileSync(path.join(SPEC, rel), 'utf8')) as T;

function allNodes(node: LayoutNode): LayoutNode[] {
    return [node, ...(node.children ?? []).reduce<LayoutNode[]>((out, child) => out.concat(allNodes(child)), [])];
}

const lookup = (key: string): string => key;

function card(uid: string, patch: Partial<SupportDeckCard> = {}): SupportDeckCard {
    return { uid, name: `卡${uid}`, kind: 'mentor', rarity: 'R', specialty: 'int', bond: 0, ...patch };
}

function viewModel(patch: Partial<SupportDeckViewModel> = {}): SupportDeckViewModel {
    return {
        cards: [card('a', { bond: 92, rarity: 'SSR', specialty: 'str' }), card('b'), card('c')],
        deck: ['a', 'b', null, null, null],
        usableSlots: 3,
        activeSlot: 0,
        selectedUid: 'a',
        filter: 'all',
        readOnly: false,
        firstRow: 0,
        ...patch,
    };
}

function harness() {
    const buttons = new Map<string, () => void>();
    const views: AcademyFlowViewState[] = [];
    const placed = new Map<number, number>();
    const toasts: string[] = [];
    let offset = 0;
    const host = { node: { active: true } };
    const controller = new AcademySupportDeckController<typeof host>({
        mountHost: async (bindings: SupportDeckButtonBinding[]) => {
            for (const b of bindings) buttons.set(b.buttonId, b.handler);
            return host;
        },
        createList: () => ({
            setContentHeight: () => undefined,
            placeRow: (k, y) => { placed.set(k, y); },
            scrollOffsetY: () => offset,
            scrollToTop: () => { offset = 0; },
        }),
        apply: (_host, view) => { views.push(view); },
        lookup: () => lookup,
        bringToFront: () => undefined,
        toast: (m) => { toasts.push(m); },
    });
    return {
        controller, host, buttons, placed, toasts,
        press: (id: string) => buttons.get(id)?.(),
        scrollTo: (y: number) => { offset = y; controller.handleScroll(); },
        view: () => views[views.length - 1],
    };
}

export function createAcademySupportDeckSuite(): TestSuite {
    const suite = new TestSuite('AcademySupportDeck (學府支援卡編組)');
    const layout = readJson<{ root: LayoutNode }>('layouts/academy-support-deck-main.json');
    const skin = readJson<{ slots: Record<string, { fontSize?: number }> }>('skins/academy-support-deck-default.json');
    const screen = readJson<{ layout: string; skin: string }>('screens/academy-support-deck-screen.json');
    const nodes = allNodes(layout.root);
    const ids = new Set(nodes.map((n) => n.id).filter(Boolean) as string[]);

    suite.test('版面節點名稱唯一，畫面指向自己的版面與皮膚', () => {
        assert.equals(nodes.length, new Set(nodes.map((n) => n.name)).size, '節點名稱重複');
        assert.equals('academy-support-deck-main', screen.layout);
        assert.equals('academy-support-deck-default', screen.skin);
    });

    suite.test('View 輸出的每個 id 都在版面上', () => {
        const view = academySupportDeckView(viewModel(), lookup);
        const used = [view.texts, view.actives, view.enabled, view.fills].reduce<string[]>((out, part) => out.concat(Object.keys(part ?? {})), []);
        assert.equals('', used.filter((id) => !ids.has(id)).join(','), '版面缺 id');
    });

    suite.test('皮膚槽齊全，文字字級不小於 30', () => {
        for (const n of nodes) {
            for (const slot of [n.skinSlot, n.styleSlot]) if (slot) assert.isTrue(!!skin.slots[slot], `缺皮膚槽 ${slot}`);
            if (n.styleSlot) assert.isTrue((skin.slots[n.styleSlot].fontSize ?? 0) >= 30, `字級太小 ${n.styleSlot}`);
        }
    });

    suite.test('清單列節點數、高度與門檻線位置與程式一致', () => {
        const rows = nodes.filter((n) => /^SdRow\d+$/.test(n.name));
        assert.equals(SUPPORT_DECK_POOL, rows.length);
        assert.isTrue(rows.every((n) => (n.height as number) <= SUPPORT_DECK_ROW_HEIGHT && (n.height as number) >= 138), '列高');
        const marks = nodes.filter((n) => /Threshold$/.test(n.name));
        assert.isTrue(marks.length > 0 && marks.every((n) => n.widget?.left === `${SAME_SCHOOL_BOND_MIN}%`), '門檻線');
    });

    suite.test('控制器綁定的按鈕 id 都是版面上的按鈕', async () => {
        const h = harness();
        await h.controller.mount();
        const buttonIds = new Set(nodes.filter((n) => n.type === 'button').map((n) => n.id));
        assert.equals('', Array.from(h.buttons.keys()).filter((id) => !buttonIds.has(id)).join(','));
    });

    suite.test('6 槽：可用格依 usableSlots，第 6 槽是好友借用未開放', () => {
        const view = academySupportDeckView(viewModel(), lookup);
        assert.isTrue(view.actives.deckSlot0Body === true && view.actives.deckSlot2Body === false);
        assert.equals(true, view.enabled.btnDeckSlot2);
        assert.equals(false, view.enabled.btnDeckSlot3);
        assert.equals('祠堂 4 級開放', view.texts.deckSlot3Hint);
        assert.equals('未開放', view.texts.deckSlot4Hint);
        assert.equals('好友借用\n（未開放）', view.texts.deckSlot5Hint);
        assert.equals(false, view.enabled.btnDeckSlot5);
    });

    suite.test('好感達門檻才發光；只顯示資料裡有的類型篩選', () => {
        const view = academySupportDeckView(viewModel(), lookup);
        assert.isTrue(view.actives.deckSlot0Glow === true && view.actives.deckSlot1Glow === false);
        assert.isTrue(view.actives.deckGlowOn === true && view.actives.deckGlowOff === false);
        assert.isTrue(view.actives.btnDeckFilterAll === true && view.actives.btnDeckFilterMentor === true);
        assert.isTrue(view.actives.btnDeckFilterPeer === false && view.actives.btnDeckFilterScholar === false);
    });

    suite.test('唯讀：沒有加入、移出、確定', () => {
        const view = academySupportDeckView(viewModel({ readOnly: true }), lookup);
        assert.isTrue(view.actives.btnDeckAdd0 === false && view.actives.btnDeckRemove === false && view.actives.btnDeckConfirm === false);
    });

    suite.test('合計加成：同課相加並套上限', () => {
        assert.equals(ACADEMY_COURSE_CONFIG.trainBoostPctByRarity.SSR, supportDeckBoostPct({ rarity: 'SSR', bond: 0 }));
        const many = Array.from({ length: 5 }, (_, i) => card(String(i), { rarity: 'SSR', bond: 100 }));
        assert.equals(ACADEMY_COURSE_CONFIG.trainBoostCapPct, supportDeckTotals(many).total);
        assert.equals(0, supportDeckTotals([]).total);
    });

    suite.test('編組整理與放卡規則', () => {
        const cards = [card('a'), card('b'), card('c'), card('d')];
        assert.equals('a,,b,,', normalizeSupportDeck(['a', 'a', 'b', 'c', 'x'], cards, 3).join(','));
        assert.equals(2, placeSupportCard(['a', null, null, null, null], 'b', 3, 2).slot);
        assert.equals(1, placeSupportCard(['a', null, null, null, null], 'b', 3, 0).slot);
        assert.equals(1, placeSupportCard(['a', 'b', 'c', null, null], 'd', 3, 1).slot);
        assert.equals(-1, placeSupportCard(['a', 'b', 'c', null, null], 'd', 3, null).slot);
    });

    suite.test('控制器：加入、移出後按確定才交回編組；返回不交回', async () => {
        const h = harness();
        await h.controller.mount();
        let confirmed: string | null = null;
        const request = {
            cards: [card('a'), card('b'), card('c')], deck: ['a', null, null, null, null], usableSlots: 3,
            onConfirm: (deck: ReadonlyArray<string | null>) => { confirmed = deck.join(','); },
        };
        h.controller.open(request);
        h.press('btnDeckAdd1');
        h.press('btnDeckBack');
        assert.equals(null, confirmed);
        assert.equals(false, h.host.node.active);

        h.controller.open(request);
        h.press('btnDeckAdd1');
        h.press('btnDeckAdd2');
        h.press('btnDeckSlot0');
        h.press('btnDeckRemove');
        h.press('btnDeckConfirm');
        assert.equals(',b,c,,', confirmed);
    });

    suite.test('控制器：捲動時重用列節點，點列看到的是目前那一筆', async () => {
        const h = harness();
        await h.controller.mount();
        const cards = Array.from({ length: 30 }, (_, i) => card(`m${i}`));
        h.controller.open({ cards, deck: [], usableSlots: 3 });
        h.scrollTo(SUPPORT_DECK_ROW_HEIGHT * 13);
        assert.equals(12, h.controller.viewModel?.firstRow ?? -1);
        assert.equals('卡m12', h.view().texts.deckRow2Name);
        assert.equals(-(12 + 0.5) * SUPPORT_DECK_ROW_HEIGHT, h.placed.get(2) as number);
        h.press('btnDeckRow2');
        assert.equals('m12', h.controller.viewModel?.selectedUid ?? '');
        assert.equals(20, supportDeckFirstRow(30, 999999));
        assert.equals(SUPPORT_DECK_POOL, supportDeckRowSlots(30, 20).filter((i) => i >= 0).length);
    });

    return suite;
}
