/**
 * FullscreenPageGate.test.ts — 學府修業等全畫面頁開啟時，大廳浮層與日報／季報讓位（12/09 整合截圖事故）
 *
 * 鎖住：只有全畫面頁宿主顯示中才判定為開啟；大廳浮層名單與全畫面頁名單不重疊。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    holdsLobbyPopups, holdsLobbyToasts, isLobbySubpageOpen,
    FULLSCREEN_PAGE_NODE_NAMES, LOBBY_BASE_NODE_NAMES, LOBBY_OVERLAY_NODE_NAMES, LOBBY_PANEL_NODE_NAMES,
    isFullscreenPageNode, isFullscreenPageOpen, isLobbyPanelOpen,
} from '../assets/scripts/ui/core/FullscreenPageGate';
import { assert, TestSuite } from './TestRunner';

export function createFullscreenPageGateSuite(): TestSuite {
    const suite = new TestSuite('FullscreenPageGate (全畫面頁讓位 12/09)');

    suite.test('學府入學與修業宿主是全畫面頁，其他宿主不是', () => {
        assert.isTrue(isFullscreenPageNode('AcademyEnrollHost'));
        assert.isTrue(isFullscreenPageNode('AcademyEnrollHost'));
        assert.isTrue(isFullscreenPageNode('DomesticHost'));
        assert.isTrue(isFullscreenPageNode('SortieSetupHost'));
        assert.isTrue(!isFullscreenPageNode('DailyReportHost'));
        assert.isTrue(!isFullscreenPageNode('Year1GoalsHost'));
    });

    suite.test('全畫面頁宿主都隱藏時，不算開啟', () => {
        const children = [
            { name: 'AcademyEnrollHost', activeInHierarchy: false },
            { name: 'AcademyEnrollHost', activeInHierarchy: false },
            { name: 'LobbyHallHost', activeInHierarchy: true },
        ];
        assert.isTrue(!isFullscreenPageOpen(children));
    });

    suite.test('學府整頁宿主顯示中即算開啟', () => {
        const children = [
            { name: 'LobbyHallHost', activeInHierarchy: true },
            { name: 'AcademyEnrollHost', activeInHierarchy: true },
        ];
        assert.isTrue(isFullscreenPageOpen(children));
    });

    suite.test('大廳浮層名單不含全畫面頁，兩者不重疊', () => {
        for (const name of LOBBY_OVERLAY_NODE_NAMES) {
            assert.isTrue(!FULLSCREEN_PAGE_NODE_NAMES.has(name), `${name} 不該同時是全畫面頁`);
        }
        assert.isTrue(LOBBY_OVERLAY_NODE_NAMES.includes('Year1GoalsHost'));
        assert.isTrue(LOBBY_OVERLAY_NODE_NAMES.includes('HonorWallHost'));
        assert.isTrue(LOBBY_OVERLAY_NODE_NAMES.includes('BtnMindMailbox'), '季報信箱入口整頁開著要收起');
    });

    suite.test('轉蛋、重複武將三選一、內政開著時，首年目標卡要收起（PROG-2-12383）', () => {
        for (const name of ['GachaHost', 'DuplicatePullPopupHost', 'DomesticHost', 'ShopMainHost', 'BloodlineMirrorAscensionHost', 'WorldMapPanel']) {
            assert.isTrue(isLobbyPanelOpen([{ name: 'LobbyHallHost', activeInHierarchy: true }, { name, activeInHierarchy: true }]), name);
            assert.isTrue(!isLobbyPanelOpen([{ name, activeInHierarchy: false }]), `${name} 已關閉`);
        }
        assert.isTrue(isFullscreenPageNode('GachaHost'));
        assert.isTrue(!isFullscreenPageNode('DuplicatePullPopupHost'));
    });

    suite.test('大廳本體與常駐宿主不算面板，目標卡照常顯示', () => {
        assert.isTrue(!isLobbyPanelOpen([...LOBBY_BASE_NODE_NAMES].map((name) => ({ name, activeInHierarchy: true }))));
    });

    suite.test('三份名單互不重疊；所有掛在大廳的宿主都已登記，新增面板不會漏', () => {
        const lists = [FULLSCREEN_PAGE_NODE_NAMES, LOBBY_PANEL_NODE_NAMES, LOBBY_BASE_NODE_NAMES];
        const all = lists.flatMap((list) => [...list]);
        assert.equals(all.length, new Set(all).size);
        const root = path.resolve(__dirname, '../assets/scripts/ui');
        const missing = new Set<string>();
        const walk = (dir: string): void => {
            for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, item.name);
                if (item.isDirectory()) { walk(full); continue; }
                if (!item.name.endsWith('.ts')) continue;
                for (const m of fs.readFileSync(full, 'utf8').matchAll(/ountPreviewScreenHost\(\s*'(\w+)'/g)) {
                    if (!all.includes(m[1])) missing.add(m[1]);
                }
            }
        };
        walk(root);
        assert.equals('', [...missing].join(','));
    });

    suite.test('新手教學開著時算面板開啟：首年目標條要收起，不壓在教學說明上（v55 橫式）', () => {
        assert.isTrue(isLobbyPanelOpen([{ name: 'OnboardingTutorialHost', activeInHierarchy: true }]));
        assert.isTrue(!isLobbyPanelOpen([{ name: 'OnboardingTutorialHost', activeInHierarchy: false }]), '教學關掉後目標條回來');
    });

    suite.test('任務榜、任務詳情、進行中開著時，首年目標條收起；關掉後回來（直拿橫幅壓住資源列）', () => {
        for (const name of ['MissionBoardScreen', 'MissionDetailScreen', 'MissionRunningScreen']) {
            assert.isTrue(isLobbyPanelOpen([{ name: 'LobbyHallHost', activeInHierarchy: true }, { name, activeInHierarchy: true }]), name);
            assert.isTrue(!isLobbyPanelOpen([{ name, activeInHierarchy: false }]), `${name} 已關閉`);
        }
    });

    suite.test('設定、重新開始確認與「更多」開著時，首年目標條要收起', () => {
        for (const name of ['SettingsAboutModal', 'PortraitMenuHost']) {
            assert.isTrue(isLobbyPanelOpen([{ name, activeInHierarchy: true }]), name);
            assert.isFalse(isLobbyPanelOpen([{ name, activeInHierarchy: false }]), name);
        }
    });

    return suite;
}

export function createLobbySubpageSuite(): TestSuite {
    const suite = new TestSuite('大廳子頁共用藏法');
    const on = (name: string, activeInHierarchy = true) => [{ name, activeInHierarchy }];

    suite.test('子頁＝全畫面宿主或 …Page；沒開著的不算', () => {
        for (const name of ['NurtureHubPage', 'AcademySessionPage', 'AcademyEnrollHost', 'NurtureFlowHost', 'BagPage']) assert.isTrue(isLobbySubpageOpen(on(name)), name);
        assert.isFalse(isLobbySubpageOpen(on('NurtureHubPage', false)));
        assert.isFalse(isLobbySubpageOpen(on('LobbyHallHost')));
        assert.isFalse(isLobbySubpageOpen(on('HonorWallHost')));
        assert.isFalse(isLobbySubpageOpen(on('DailyDispatchPage')) || isLobbySubpageOpen(on('EpiphanyCardPage')));
    });

    suite.test('彈窗與大廳要聞：子頁一律收著，內政例外；大街算子頁', () => {
        assert.isTrue(holdsLobbyPopups(on('WarehousePage')) && holdsLobbyPopups(on('AcademyEnrollHost')));
        assert.isFalse(holdsLobbyPopups(on('DomesticHost')));
        assert.isTrue(isLobbySubpageOpen(on('StreetLayer')) && holdsLobbyPopups(on('StreetLayer')));
        assert.isTrue(isLobbyPanelOpen(on('StreetLayer')), '孩子小事等不走佇列的窗也要讓位');
    });

    suite.test('全部提示只有培育、入學收著；修業頁自己管', () => {
        assert.isTrue(holdsLobbyToasts(on('NurtureHubPage')) && holdsLobbyToasts(on('AcademyEnrollHost')));
        assert.isFalse(holdsLobbyToasts(on('WarehousePage')));
        assert.isFalse(holdsLobbyToasts([...on('AcademyEnrollHost'), ...on('AcademySessionPage')]), '修業頁自己管提示');
    });

    suite.test('大廳接線：藏大廳、排隊、離開場景時放回提示', () => {
        const lobby = require('fs').readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8') as string;
        for (const piece of ["ids.push('subpage')", "this._holdLobbyNews(false);", 'this._syncSubpage(children);', "this._holdBanners('subpage', false);", "streetEntryGate.set('lobby-subpage', open);", "getChildByName('CityHubHost')", "const bleedPanelOpen = isLobbyPanelOpen(children.filter((c) => c.name !== 'NurtureHubPage'));"]) assert.isTrue(lobby.includes(piece), piece);
    });

    return suite;
}
