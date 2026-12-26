/**
 * 1227-c：開場信「啟動宿命轉蛋」按了沒反應。用真的 LobbyOpeningPanels、整頁信（UiPopup／UiButton）
 * 與 LobbyScene 的開場重排（_keepOpeningOnTop），照 Cocos 規則（同層最上面的擋點擊節點吃掉觸控）點點看。
 */
import { BlockInputEvents, Node, UITransform } from 'cc';
import { mountOpeningLetterPage } from '../assets/scripts/ui/components/OpeningLetterPage';
import { LobbyOpeningPanels, type LobbyOpeningPanelPorts } from '../assets/scripts/ui/core/LobbyOpeningPanels';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';

type Loose = Record<string, any>;

/** 共用替身沒有層序：補 setSiblingIndex／destroyAllChildren */
async function withTree(run: () => Promise<void>): Promise<void> {
    await withNodes(async () => {
        const proto = (Node as unknown as { prototype: Loose }).prototype;
        const old = { set: proto.setSiblingIndex, get: proto.getSiblingIndex, all: proto.destroyAllChildren };
        proto.setSiblingIndex = function (this: Loose, index: number) {
            const list = this.parent?.children as Loose[] | undefined;
            if (!list) return;
            list.splice(list.indexOf(this), 1);
            list.splice(index, 0, this);
        };
        proto.getSiblingIndex = function (this: Loose) { return this.parent?.children.indexOf(this) ?? 0; };
        proto.destroyAllChildren = function (this: Loose) { for (const c of [...this.children]) c.destroy(); };
        try { await run(); } finally {
            proto.setSiblingIndex = old.set; proto.getSiblingIndex = old.get; proto.destroyAllChildren = old.all;
        }
    });
}

function make(parent: Node, name: string): Node {
    const node = new Node(name);
    node.addComponent(UITransform).setContentSize(1080, 2338);
    node.parent = parent;
    return node;
}
const find = (root: Node, name: string): Node | null =>
    root.name === name ? root : root.children.reduce<Node | null>((hit, c) => hit ?? find(c, name), null);

interface Rig {
    scene: Node; letterHost: Node; panels: LobbyOpeningPanels; next: number[];
    /** 同層由上往下第一個啟用中的擋點擊節點 */
    hit(): Node | undefined;
    /** 玩家點按鈕：整頁沒在最上面就什麼事都不會發生 */
    press(): Promise<void>;
    keepOnTop(): void;
    dispose(): void;
}

function rig(save: () => Promise<void> = async () => undefined): Rig {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const scene = new Node('Canvas');
    scene.addComponent(UITransform).setContentSize(1080, 2338);
    let seen = false;
    const ports = {
        session: () => ({ get openingLetter() { return { seen }; }, markOpeningLetterSeen: () => { seen = true; return save(); } }),
        isNewPlayer: () => true,
        lobbyReady: () => false,
        bringToFront: (node: Node) => lobby._bringNodeToFront(node),
        openingLetterText: () => ({ title: '信', body: '內文', button: '啟動宿命轉蛋' }),
        openingLetterPage: (host: Node, text: { title: string; body: string; button: string }, onClose: () => void) => {
            for (const c of host.children) c.active = false;
            return mountOpeningLetterPage(host.parent!, text, onClose);
        },
        warn: () => undefined,
    } as unknown as LobbyOpeningPanelPorts;
    const panels = new LobbyOpeningPanels(ports);
    const lobby = Object.create(LobbyScene.prototype) as Loose;
    Object.defineProperty(lobby, 'node', { value: scene });
    Object.assign(lobby, { _openingPanels: panels, _introHost: null, _showcaseHost: null, _youthPickHost: null, _lordInteractionHost: null });
    const letterHost = make(scene, 'OpeningLetterHost');
    letterHost.addComponent(BlockInputEvents);
    make(letterHost, 'LegacyPanel');
    letterHost.active = false;
    Object.assign(panels, { _openingLetterHost: { node: letterHost, binder: null } });
    const next: number[] = [];
    panels.openLetterThen(() => next.push(1));
    const hit = (): Node | undefined => [...scene.children].reverse().find((c) => c.active && !!c.getComponent(BlockInputEvents));
    return {
        scene, letterHost, panels, next, hit,
        press: async () => {
            const top = hit();
            const button = top && find(top, 'BtnCloseOpeningLetter');
            button?.emit(Node.EventType.TOUCH_START);
            button?.emit(Node.EventType.TOUCH_END);
            await Promise.resolve();
        },
        keepOnTop: () => lobby._keepOpeningOnTop(),
        dispose: () => scene.destroy(),
    };
}

export function createLetterStuck1227cSuite(): TestSuite {
    const suite = new TestSuite('LetterStuck1227c（開場信按鈕卡死）');

    suite.test('大廳還在掛載（沒好）就按：直接往下一步，不用等大廳', () => withTree(async () => {
        const r = rig();
        assert.equals('UiPopup:openingLetter', r.hit()?.name);
        await r.press();
        assert.equals(1, r.next.length);
        r.dispose();
    }));

    suite.test('掛完一個面板後重排開場層序：整頁信仍在空宿主之上、按得到', () => withTree(async () => {
        const r = rig();
        make(r.scene, 'LobbyHallHost').active = false;
        r.keepOnTop();
        r.keepOnTop();
        assert.equals('UiPopup:openingLetter', r.hit()?.name);
        await r.press();
        assert.equals(1, r.next.length);
        r.dispose();
    }));

    suite.test('轉向重建把版型面板長回來：再藏掉，重排後仍按得到', () => withTree(async () => {
        const r = rig();
        const rebuilt = make(r.letterHost, 'LegacyPanelRebuilt');
        r.panels.refreshOpeningLetter();
        r.keepOnTop();
        assert.isFalse(rebuilt.active);
        assert.equals('UiPopup:openingLetter', r.hit()?.name);
        await r.press();
        assert.equals(1, r.next.length);
        r.dispose();
    }));

    suite.test('已讀存檔永遠不回應：照樣往下一步', () => withTree(async () => {
        const r = rig(() => new Promise<void>(() => undefined));
        await r.press();
        assert.equals(1, r.next.length);
        r.dispose();
    }));

    suite.test('存檔失敗照樣往下；連按兩下只走一次', () => withTree(async () => {
        const r = rig(() => Promise.reject(new Error('quota')));
        await r.press();
        await r.press();
        assert.equals(1, r.next.length);
        r.dispose();
    }));

    suite.test('場景銷毀後重開：舊整頁不殘留，新的一頁按得到', () => withTree(async () => {
        rig().dispose();
        const r = rig();
        await r.press();
        assert.equals(1, r.next.length);
        r.dispose();
    }));

    suite.test('教學框（同字按鈕）：存檔卡住時按下卡片立刻收掉', () => withTree(async () => {
        const host = { node: make(new Node('Canvas'), 'OnboardingTutorialHost'), binder: null };
        const panels = new LobbyOpeningPanels({} as LobbyOpeningPanelPorts);
        Object.assign(panels, { _onboarding: { next: () => new Promise(() => undefined), shouldShow: () => true }, _onboardingHost: host });
        void panels.nextTutorial();
        assert.isFalse(host.node.active);
    }));

    return suite;
}
