/** MatchmakerDialog.test.ts — 按「立即相看」真的開窗、選人、只扣一次。 */
import { Node, UITransform } from 'cc';
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { openMatchmakerDialog } from '../assets/scripts/ui/family/MatchmakerDialog';
import { MatchmakerDialogPresenter } from '../assets/scripts/ui/family/MatchmakerDialogPresenter';

const ROOT = join(__dirname, '..');
const readJson = (name: string): unknown => JSON.parse(readFileSync(join(ROOT, `assets/resources/data/${name}.json`), 'utf8'));
const generals = readJson('generals') as GeneralConfig[];

const find = (node: Node, name: string): Node | null => {
    if (node.name === name) return node;
    for (const child of node.children) {
        const hit = find(child, name);
        if (hit) return hit;
    }
    return null;
};
const tap = (root: Node, id: string): void => {
    const button = find(root, `UiButton:${id}`);
    assert.isTrue(!!button, `找不到 ${id}`);
    button!.emit(Node.EventType.TOUCH_START);
    button!.emit(Node.EventType.TOUCH_END);
};
const flush = async (): Promise<void> => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

/** 用真的大廳方法：排入引導 → 按「立即相看」 */
async function acceptGuide(run: (ctx: { root: Node; session: GameSession; toasts: string[] }) => Promise<void>): Promise<void> {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    session.setRandomSource(() => 0.5);
    session.setGeneralTemplates(generals);
    session.configureFamily(readJson('family-config'));
    session.configureOccupancyMatrix(readJson('occupancy-matrix'));
    await session.startNewGameWithStarters(5, generals, {});
    const payload = await session.advanceSeason();
    const notice = payload.matchmakerOfferNotice!;
    assert.isTrue(!!notice, '要有媒人通知');

    const loader = services() as unknown as Record<string, unknown>;
    const old = Object.getOwnPropertyDescriptor(loader, 'session');
    Object.defineProperty(loader, 'session', { configurable: true, get: () => session });
    try {
        await withNodes(async () => {
            const root = new Node('Lobby');
            root.addComponent(UITransform).setContentSize(390, 844);
            const toasts: string[] = [];
            const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
            const lobby = Object.create(LobbyScene.prototype) as Record<string, unknown>;
            Object.defineProperty(lobby, 'node', { value: root });
            let accept: (() => void) | null = null;
            lobby._guideQueue = { enqueue: (item: { onAccept: () => void }) => { accept = item.onAccept; }, dequeue: () => undefined };
            lobby._lobbyHall = null;
            lobby._showToast = (message: string) => { toasts.push(message); };
            lobby._refreshWalletPreviewState = () => undefined;
            (lobby._enqueueMatchmakerGuide as (n: unknown) => void).call(lobby, notice);
            accept!();
            try { await run({ root, session, toasts }); }
            finally { for (const child of [...root.children]) child.destroy(); }
        });
    } finally {
        if (old) Object.defineProperty(loader, 'session', old); else Reflect.deleteProperty(loader, 'session');
    }
}

export function createMatchmakerDialogSuite(): TestSuite {
    const suite = new TestSuite('MatchmakerDialog (立即相看)');

    suite.test('按立即相看出現彈窗；選第二位、連按只扣一次', () => acceptGuide(async ({ root, session, toasts }) => {
        assert.isTrue(!!find(root, 'UiPopup:matchmaker_offer'), '沒有開窗');
        const offer = session.matchmakerOffer();
        const before = session.silverLedger.silverBalance();
        const price = session.familyConfig!.matchmakerPrice!;
        tap(root, 'matchmaker.pick1');
        const confirm = find(root, 'UiButton:matchmaker.confirm')!;
        for (let i = 0; i < 3; i++) { confirm.emit(Node.EventType.TOUCH_START); confirm.emit(Node.EventType.TOUCH_END); }
        await flush();
        assert.equals(before - price, session.silverLedger.silverBalance(), toasts.join('|'));
        assert.equals(offer.remaining - 1, session.matchmakerOffer().remaining);
        assert.isTrue(session.roster.some((g) => g.id === offer.candidates[1].generalId), '選的是第二位');
    }));

    suite.test('稍後再議不扣銀兩與次數', () => acceptGuide(async ({ root, session }) => {
        const before = [session.silverLedger.silverBalance(), session.matchmakerOffer().remaining];
        tap(root, 'matchmaker.later');
        await flush();
        assert.equals(before.join(), [session.silverLedger.silverBalance(), session.matchmakerOffer().remaining].join());
    }));

    suite.test('年齡不明或未成年的人選不列；全沒有就不開窗', () => withNodes(() => {
        const host = new Node('Host');
        host.addComponent(UITransform).setContentSize(844, 390);
        const presenter = new MatchmakerDialogPresenter({
            promptType: 'spring-visit', price: 100, silverBalance: 500, remainingOffers: 1,
            candidates: [{ index: 0, generalId: 'a', name: '甲', ep: 1, hint: '-' }, { index: 1, generalId: 'b', name: '乙', ep: 1, hint: '-', age: 17 }],
            onEnroll: async () => ({ ok: true }),
        });
        assert.isTrue(openMatchmakerDialog(host, presenter) === null);
        assert.equals(0, host.children.length);
    }));

    return suite;
}
