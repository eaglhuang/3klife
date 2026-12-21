/**
 * LobbyPrisonEntry.test.ts — 監獄入口放進大廳選單（內政）（PROG-2-12385）
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import { prisonMenuView } from '../assets/scripts/ui/core/LobbyPrisonEntry';
import {
    LOBBY_CATEGORIES, SUB_MENU_BTN_W, actionAt, buildLobbyCityHubView, computeSubMenuLayout, visibleCategoryItems,
    type LobbyActionId,
} from '../assets/scripts/ui/core/LobbyCityHubController';
import { createPrisonState, normalizePrisonState } from '../assets/scripts/core/systems/PrisonerOfWar';
import { PRISON_TEXT } from '../assets/scripts/ui/core/PrisonCellController';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const ROOT = join(__dirname, '..');
const none = (): boolean => false;

function general(id: string): GeneralConfig {
    return { id, name: id, faction: 'enemy', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100, str: 80, int: 60, lea: 80, pol: 50, cha: 80, luk: 50, rarityTier: 'epic' } as unknown as GeneralConfig;
}

const PRISONER = { targetUid: 'x', targetName: 'x', yieldPerSeason: { intel: 1, resource: 1 }, visits: 0 } as never;
const PENDING = { record: { targetUid: 'p' } } as never;

export function createLobbyPrisonEntrySuite(): TestSuite {
    const suite = new TestSuite('LobbyPrisonEntry');

    suite.test('沒抓過俘虜：選單不出現監獄；抓到第一位（待處置）後出現並亮紅點', () => {
        const fresh = createPrisonState();
        assert.isFalse(prisonMenuView({ prison: fresh, hasRansomOffer: none }).visible);
        const pending = { ...fresh, pending: [PENDING] };
        assert.equals('true,true', (v => `${v.visible},${v.dot}`)(prisonMenuView({ prison: pending, hasRansomOffer: none })));
    });

    suite.test('全部處理完（清單都空）監獄仍在選單，但沒有紅點；關押中有人來贖才亮紅點', () => {
        const emptied = { ...createPrisonState(), everCaptured: true };
        assert.equals('true,false', (v => `${v.visible},${v.dot}`)(prisonMenuView({ prison: emptied, hasRansomOffer: none })));
        const held = { ...createPrisonState(), prisoners: [PRISONER] };
        assert.isFalse(prisonMenuView({ prison: held, hasRansomOffer: none }).dot, '沒人來贖不亮');
        assert.isTrue(prisonMenuView({ prison: held, hasRansomOffer: (uid) => uid === 'x' }).dot, '有人來贖亮紅點');
    });

    suite.test('存檔：everCaptured 只加選填欄位；舊檔沒有欄位也能開，依清單推算', async () => {
        assert.isTrue(normalizePrisonState({}).everCaptured === undefined, '空監獄舊檔不帶旗標');
        assert.isTrue(normalizePrisonState({ prisoners: [{ targetUid: 'b', yieldPerSeason: { intel: 1, resource: 1 } }] }).everCaptured === true, '舊檔有關押者推算為抓過');
        const adapter = new MemoryStorageAdapter();
        const session = new GameSession(3);
        session.setRosterStore(new InMemoryRosterStore([general('lead')]));
        session.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(session.prison.everCaptured === undefined);
        await session.capturePrisoner(general('a'));
        await session.resolvePrisoner('a', 'release');
        const restored = new GameSession(3);
        restored.setRosterStore(new InMemoryRosterStore());
        restored.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await restored.load());
        assert.isTrue(restored.prison.everCaptured === true, '重載後仍記得抓過');
        assert.isTrue(prisonMenuView({ prison: restored.prison, hasRansomOffer: none }).visible);
    });

    suite.test('選單：監獄只在內政一處；隱藏時不佔位、點擊槽位順延', () => {
        const homes = LOBBY_CATEGORIES.filter((c) => c.items.some((i) => i.id === 'prison')).map((c) => c.id);
        assert.equals('domestic', homes.join(','));
        const hidden = new Set<LobbyActionId>(['prison']);
        const domestic = LOBBY_CATEGORIES.find((c) => c.id === 'domestic')!;
        assert.equals(domestic.items.length - 1, visibleCategoryItems(domestic, hidden).length);
        assert.equals('prison', actionAt('domestic', domestic.items.length - 1) ?? '');
        assert.equals(null, actionAt('domestic', domestic.items.length - 1, hidden));
        const input = { leadName: null, officerRank: '', gold: 0, gems: 0, food: 0, cityTroops: 0, cityTroopsCap: 0, totalSeasonsElapsed: 0, fame: 0, territoryCount: 1, rivals: { nations: [] } as never, openCategory: 'domestic' as const };
        const shown = buildLobbyCityHubView(input);
        const hiddenView = buildLobbyCityHubView({ ...input, hiddenActions: hidden });
        assert.equals(shown.visibleSubCount - 1, hiddenView.visibleSubCount);
        assert.equals('監獄', shown.texts[`sub${domestic.items.length - 1}Label`]);
        assert.isFalse(hiddenView.actives[`btnSub${domestic.items.length - 1}`]);
    });

    suite.test('舊的大廳浮動監獄鈕已拿掉：橫直兩版 layout 都沒有 btnPrisonCell，只留一個入口', () => {
        for (const f of ['lobby-main-screen.layout.json', 'lobby-main-screen.layout.portrait.json']) {
            const text = readFileSync(join(ROOT, 'assets/resources/ui-spec/layouts', f), 'utf8');
            assert.isFalse(text.includes('btnPrisonCell'), `${f} 還有舊監獄鈕`);
        }
    });

    suite.test('選單不溢出：每個類別（含隱藏與顯示監獄）橫式面板容得下、直式（1080）按鈕不出界', () => {
        for (const c of LOBBY_CATEGORIES) {
            for (const hidden of [undefined, new Set<LobbyActionId>(['prison'])]) {
                const n = visibleCategoryItems(c, hidden).length;
                const layout = computeSubMenuLayout(n);
                const bw = layout.buttonWidth ?? SUB_MENU_BTN_W;
                const lastRight = layout.buttonLefts[n - 1] + bw;
                assert.isTrue(lastRight + 16 <= layout.width, `${c.id} n=${n} 橫式按鈕超出面板`);
                assert.isTrue(layout.width <= 1920, `${c.id} 橫式面板超出畫面`);
                // 直式按鈕 192 寬（版面檔），左緣沿用同一份算式
                assert.isTrue(layout.buttonLefts[n - 1] + bw <= 1080, `${c.id} n=${n} 直式按鈕超出 1080`);
            }
        }
        const landscape = JSON.parse(readFileSync(join(ROOT, 'assets/resources/ui-spec/layouts/lobby-city-hub-main.json'), 'utf8'));
        let sub: { width: number } | null = null;
        const walk = (n: any): void => { if (n.id === 'subMenu') sub = n; for (const ch of n.children ?? []) walk(ch); };
        walk(landscape.root);
        assert.isTrue((sub as any).width >= computeSubMenuLayout(6).width, '版面檔面板寬度要容得下 6 格');
    });

    suite.test('空監獄說明：白話講怎麼抓到俘虜', () => {
        assert.isTrue(PRISON_TEXT.emptyHow.includes('打贏'));
        assert.isTrue(PRISON_TEXT.emptyHow.includes('抓'));
    });

    return suite;
}
