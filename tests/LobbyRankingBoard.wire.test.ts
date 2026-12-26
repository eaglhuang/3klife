/**
 * LobbyRankingBoard.wire.test.ts — 大廳天下風雲榜即時看板：controller 只讀 ViewModel、前 3 名＋玩家名次、
 * 榜單切換、版面節點與 FlowView key 對齊、ui.lobbyranking.* 四語系（PROG-2-11194）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { AnnualRankingManager } from '../assets/scripts/core/systems/annual_ranking/AnnualRankingManager';
import { LobbyRankingBoardView } from '../assets/scripts/core/systems/annual_ranking/LobbyRankingBoardView';
import { RankingContext, AnnualRankingConfig } from '../assets/scripts/core/systems/annual_ranking/AnnualRankingTypes';
import { LOBBY_RANKING_ENTRY_LAYOUT } from '../assets/scripts/ui/core/LobbyRankingBoardEntry';
import { LobbyRankingBoardController, LOBBY_RANKING_ROWS } from '../assets/scripts/ui/core/LobbyRankingBoardController';

const ROOT = path.resolve(__dirname, '..');
const readJson = <T = any>(rel: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;

/** 以 zh-TW 字典模擬 t()，佔位符 {key} 依 params 替換 */
const zhTw: Record<string, string> = readJson('assets/resources/i18n/zh-TW.json');
const t = (key: string, params?: Record<string, string | number>): string => {
    const raw = zhTw[key] ?? key;
    return raw.replace(/\{(\w+)\}/g, (whole, k: string) => (params && k in params ? String(params[k]) : whole));
};

/** 建立有戰功資料的管理器；回傳 controller 與 manager */
function setup(withConfig: boolean = true): { controller: LobbyRankingBoardController; manager: AnnualRankingManager } {
    AnnualRankingManager.resetInstance();
    const config = withConfig ? readJson<AnnualRankingConfig>('assets/resources/data/annual-ranking-config.json') : undefined;
    const manager = new AnnualRankingManager(config);
    const generals = [
        { id: 'npc_1', score: 2500 },
        { id: 'npc_2', score: 2200 },
        { id: 'npc_3', score: 1900 },
        { id: 'npc_4', score: 1600 },
        { id: 'npc_5', score: 1400 },
        { id: 'player_gen', score: 1200 },
        { id: 'npc_7', score: 900 },
        { id: 'npc_8', score: 500 },
    ];
    const generalMap = new Map<string, { generalId: string; isPlayerFaction: boolean }>();
    for (const g of generals) {
        generalMap.set(g.id, { generalId: g.id, isPlayerFaction: g.id === 'player_gen' });
        manager.ledger.recordBattlePerformance(g.id, g.score * 5, 1000, 'none', false, 'manual');
    }
    const context: RankingContext = { year: 1, quarter: 2, generals: generalMap };
    const controller = new LobbyRankingBoardController({
        view: new LobbyRankingBoardView(manager),
        boardIds: () => manager.getActiveBoardConfigs().map((b) => b.boardId),
        candidateIds: () => generals.map((g) => g.id),
        playerGeneralIds: () => ['player_gen'],
        context: () => context,
        t,
    });
    return { controller, manager };
}

function ids(node: { id?: string; children?: unknown[] }, out: Set<string>): Set<string> {
    if (node.id) out.add(node.id);
    for (const c of (node.children ?? []) as { id?: string; children?: unknown[] }[]) ids(c, out);
    return out;
}

function skinSlotRefs(node: { skinSlot?: string; children?: unknown[] }, out: Set<string>): Set<string> {
    if (node.skinSlot) out.add(node.skinSlot);
    for (const c of (node.children ?? []) as { skinSlot?: string; children?: unknown[] }[]) skinSlotRefs(c, out);
    return out;
}

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];

export function createLobbyRankingBoardControllerSuite(): TestSuite {
    const suite = new TestSuite('LobbyRankingBoardController (PROG-2-11194 大廳風雲榜即時看板)');

    suite.test('第一張榜顯示前 3 名＋玩家自家名次，第 4 名以後不外露', () => {
        const { controller } = setup();
        assert.equals('kills', controller.currentBoardId);
        const cards = controller.getCards();
        assert.equals(4, cards.length);
        assert.equals('第 1 名', cards[0].rankText);
        assert.equals('第 3 名', cards[2].rankText);
        assert.equals('第 6 名', cards[3].rankText);
        assert.equals(true, cards[3].isPlayer);
        assert.isTrue(cards.every((c) => c.rankText !== '第 4 名' && c.rankText !== '第 5 名'), '第 4、5 名不應出現');
        assert.isTrue(cards.length <= LOBBY_RANKING_ROWS);
    });

    suite.test('flow view：列文字含名次與玩家標記，年終前非榜首分數遮蔽', () => {
        const { controller } = setup();
        const flow = controller.getFlowView();
        assert.equals(true, flow.visible.lrbRow0);
        assert.equals(true, flow.visible.lrbRow3);
        assert.contains(flow.texts.lrbRow0, '第 1 名');
        assert.contains(flow.texts.lrbRow3, '（你的武將）');
        assert.contains(flow.texts.lrbRow3, '年終揭曉');
        assert.equals('', flow.texts.lrbEmpty);
        assert.equals(false, flow.visible.lrbEmpty);
        assert.equals('殺敵巔峰榜', flow.texts.lrbBoardTitle);
    });

    suite.test('榜單循環切換：上一榜／下一榜回繞，按鈕可用條件正確', () => {
        const { controller } = setup();
        const n = controller.boardCount;
        assert.isTrue(n > 1, '真實設定應有多張啟用中的榜');
        const first = controller.currentBoardId;
        controller.prevBoard();
        assert.notEquals(first, controller.currentBoardId);
        assert.equals(`第 ${n} / ${n} 榜`, controller.getFlowView().texts.lrbPage);
        controller.nextBoard();
        assert.equals(first, controller.currentBoardId);
        assert.equals(`第 1 / ${n} 榜`, controller.getFlowView().texts.lrbPage);
        assert.equals(true, controller.getFlowView().enabled.btnNextBoard);
        controller.reset();
        assert.equals(first, controller.currentBoardId);
    });

    suite.test('設定未載入：沒有卡片，顯示空狀態文案，按鈕停用', () => {
        const { controller } = setup(false);
        assert.equals(0, controller.boardCount);
        assert.equals(0, controller.getCards().length);
        const flow = controller.getFlowView();
        assert.equals(true, flow.visible.lrbEmpty);
        assert.equals(t('ui.lobbyranking.empty'), flow.texts.lrbEmpty);
        assert.equals('', flow.texts.lrbBoardTitle);
        assert.equals(false, flow.enabled.btnPrevBoard);
        assert.equals(false, flow.enabled.btnNextBoard);
        assert.equals(true, flow.enabled.btnClose);
    });

    suite.test('portrait layouts keep every id, slot and 14 css / 44 css minimum', () => {
        const scale = 390 / 1080;
        for (const name of ['lobby-ranking-board', 'prison-cell']) {
            const screen = readJson(`assets/resources/ui-spec/screens/${name}-screen.json`);
            assert.equals(`${name}-main.portrait`, screen.layoutPortrait);
            const portrait = readJson(`assets/resources/ui-spec/layouts/${name}-main.portrait.json`);
            const skin = readJson(`assets/resources/ui-spec/skins/${name}-screen.skin.json`);
            const have = ids(portrait.root, new Set());
            for (const id of ids(readJson(`assets/resources/ui-spec/layouts/${name}-main.json`).root, new Set())) {
                if (id !== 'closePrisonLabel' && id !== 'btnCloseLabel' && id !== 'lrbCard' && id !== 'lrbButtonRow' && id !== 'prisonCellCard') assert.isTrue(have.has(id), `${name}: ${id}`);
            }
            assert.isTrue(have.has('portraitPopupCard'));
            for (const slot of skinSlotRefs(portrait.root, new Set())) assert.isTrue(!!skin.slots[slot], slot);
            const walk = (node: { type: string; name: string; height?: number; styleSlot?: string; children?: unknown[] }): void => {
                if (node.type === 'button') assert.isTrue((node.height ?? 0) * scale >= 44, `${node.name} touch height`);
                if (node.styleSlot) assert.isTrue(skin.slots[node.styleSlot].fontSize * scale >= 14, `${node.name} font`);
                for (const child of node.children ?? []) walk(child as Parameters<typeof walk>[0]);
            };
            walk(portrait.root);
        }
    });

    suite.test('版面對齊：flow view 的每個 key 都有對應節點，節點 skinSlot 在 skin 內存在', () => {
        const layout = readJson('assets/resources/ui-spec/layouts/lobby-ranking-board-main.json');
        const screen = readJson('assets/resources/ui-spec/screens/lobby-ranking-board-screen.json');
        const skin = readJson('assets/resources/ui-spec/skins/lobby-ranking-board-screen.skin.json');
        assert.equals('lobby-ranking-board-main', screen.layout);
        assert.equals('lobby-ranking-board-screen.skin', screen.skin);
        assert.equals(`${screen.id}.skin`, skin.id);

        const { controller } = setup();
        const flow = controller.getFlowView();
        const nodeIds = ids(layout.root, new Set());
        const keys = [...Object.keys(flow.texts), ...Object.keys(flow.visible), ...Object.keys(flow.enabled)];
        for (const key of keys) {
            assert.isTrue(nodeIds.has(key), `版面缺少節點 id=${key}`);
        }
        const slots = skinSlotRefs(layout.root, new Set());
        for (const slot of slots) {
            assert.isTrue(Object.prototype.hasOwnProperty.call(skin.slots, slot), `skin 缺少 slot=${slot}`);
        }
    });

    suite.test('i18n：ui.lobbyranking.* 四語系鍵一致，頁碼佔位符保留，zh 文案不含 AI／系統', () => {
        const keySets = LOCALES.map((loc) => {
            const dict = readJson<Record<string, string>>(`assets/resources/i18n/${loc}.json`);
            return { loc, dict, keys: Object.keys(dict).filter((k) => k.startsWith('ui.lobbyranking.')).sort() };
        });
        const base = keySets[0].keys;
        assert.isTrue(base.length >= 8, '應至少有 8 個 ui.lobbyranking.* 鍵');
        for (const { loc, dict, keys } of keySets) {
            assert.equals(base.join(','), keys.join(','), `${loc} 的 ui.lobbyranking.* 鍵與 zh-TW 不一致`);
            assert.contains(dict['ui.lobbyranking.page'], '{index}');
            assert.contains(dict['ui.lobbyranking.page'], '{total}');
        }
        for (const loc of ['zh-TW', 'zh-CN']) {
            const dict = readJson<Record<string, string>>(`assets/resources/i18n/${loc}.json`);
            for (const k of base) {
                assert.notContains(dict[k], 'AI');
                assert.notContains(dict[k], '系統');
            }
        }
    });

    suite.test('大廳入口鈕：落在許願祭壇下方、底欄左邊，不壓任何一塊（v55 壓到祭壇第一格）', () => {
        const nodes: Record<string, any> = {};
        const walk = (n: any): void => { if (n._ucufId) nodes[n._ucufId] = n; (n.children ?? []).forEach(walk); };
        walk(readJson('assets/resources/ui-spec/layouts/lobby-hall-screen.layout.json').root);
        const altar = nodes['lobby-hall-screen.altar']; const dock = nodes['lobby-hall-screen.dock'];
        const L = LOBBY_RANKING_ENTRY_LAYOUT;
        assert.isTrue(L.marginBottom + L.height <= 1080 - altar.widget.top - altar.height, '壓到祭壇');
        assert.isTrue(L.marginLeft + L.width <= dock.widget.left, '壓到底欄');
    });

    return suite;
}
