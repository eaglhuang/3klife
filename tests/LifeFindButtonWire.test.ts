/**
 * LifeFindButtonWire.test.ts — 共用「找人」鈕：顯示規則、底部排版不重疊、帶我去（visitLife 判斷）、接線守衛
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { findButtonVisible, findPagesToClose, planVisit, visitSceneOf, FIND_BUTTON_SHOW_PAGES } from '../assets/scripts/ui/life/LifeFindButtonPages';
import { layoutBottomRow, layoutFindButton, rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';

const ROOT = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const SCENE_SRC = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
const FIND_PAGE_SRC = read('assets/scripts/ui/life/cocos/LifeFindPage.ts');

/** 大街底部三顆（城市地圖、我的作品）的比例，與 LifeProtoScene.layoutPlayerButtons 相同 */
function bottomRels(w: number, h: number): number[] {
    const p = h >= w;
    return [p ? 0.36 : 0.17, p ? 0.3 : 0.105];
}

const SIZES: { name: string; w: number; h: number }[] = [
    { name: '直式 1080x1920', w: 1080, h: 1920 },
    { name: '直式 390x844', w: 390, h: 844 },
    { name: '橫式 1920x1080', w: 1920, h: 1080 },
];

function inside(r: Rect, w: number, h: number): boolean {
    return r.x >= -w / 2 - 0.001 && r.y >= -h / 2 - 0.001 && r.x + r.w <= w / 2 + 0.001 && r.y + r.h <= h / 2 + 0.001;
}

export function createLifeFindButtonWireSuite(): TestSuite {
    const suite = new TestSuite('LifeFindButtonWire (共用找人鈕)');

    const base = { street: true, blocked: false, drawerOpen: false, openNames: [] as string[] };

    suite.test('大街與店內沒有疊層時顯示；不在大街或抽屜開著時隱藏', () => {
        assert.isTrue(findButtonVisible(base));
        assert.isFalse(findButtonVisible({ ...base, street: false }));
        assert.isFalse(findButtonVisible({ ...base, drawerOpen: true }));
        assert.isFalse(findButtonVisible({ ...base, blocked: true }));
    });

    suite.test('不放的頁面疊著時隱藏（找人頁、小玩法、練習、奇遇、店內交易、煮菜）', () => {
        for (const n of ['LifeFindPage', 'LifeSkillPractice', 'LifeShopGame', 'LifeEncounter', 'LifeShopPanel', 'CookingShopPanel']) {
            assert.isFalse(findButtonVisible({ ...base, openNames: [n] }), n);
        }
    });

    suite.test('要放的頁面（全城圖、作品、市集、公示欄、馬廄、劇情、雜貨店）不擋找人鈕', () => {
        for (const n of FIND_BUTTON_SHOW_PAGES.filter((p) => p !== 'LifeLettersPage')) {
            assert.isTrue(findButtonVisible({ ...base, openNames: [n] }), n);
        }
    });

    suite.test('來信頁開著時隱藏找人鈕，關掉恢復；看戲仍會關掉它', () => {
        assert.isFalse(findButtonVisible({ ...base, openNames: ['LifeLettersPage'] }));
        assert.isTrue(findButtonVisible(base));
        assert.equals('["LifeLettersPage"]', JSON.stringify(findPagesToClose(['LifeLettersPage'])));
    });

    suite.test('看戲：先收疊著的頁面再找戲，沒戲可看才提示', () => {
        const body = SCENE_SRC.slice(SCENE_SRC.indexOf('private watchShow('), SCENE_SRC.indexOf('private tickShowEntry('));
        const close = body.indexOf('this.closeFindStack()');
        assert.isTrue(close >= 0 && close < body.indexOf('this.noShowHint()'));
        assert.isTrue(body.indexOf('this.visitLife(spot.leadLifeId, true, spot.sceneId)') > 0);
        assert.isTrue(SCENE_SRC.indexOf('!forShow && ENCOUNTER_SCENES.has(sceneId)') > 0);
    });

    suite.test('看戲：戲在書肆、領頭人原本要去別店 → 目的地是戲的場景（街上那場戲），不是書肆', () => {
        // 領頭人在街上（mkt_street），他的店選擇是書肆（mkt_bookshop）；戲在街上
        const plan = planVisit('lead', [{ id: 'lead', sceneId: 'mkt_street' }], () => 'mkt_bookshop', []);
        assert.isTrue(plan.kind === 'scene');
        if (plan.kind !== 'scene') return;
        assert.equals('mkt_street', visitSceneOf(plan, 'mkt_street'));
        // 沒指定戲的場景（一般帶我去）仍照他的店選擇
        assert.equals('mkt_bookshop', visitSceneOf(plan));
    });

    suite.test('看戲去的場景由 visitSceneOf 決定（LifeProtoScene 接線守衛）', () => {
        const visit = SCENE_SRC.slice(SCENE_SRC.indexOf('private visitLife('), SCENE_SRC.indexOf('private closeFindStack('));
        assert.isTrue(visit.indexOf('const sceneId = visitSceneOf(plan, toScene);') > 0);
    });

    suite.test('大街疊上來時提示條抬到最上層（壓在 StreetLayer 之上）', () => {
        const entry = read('assets/scripts/ui/life/cocos/LifeStreetEntry.ts');
        const add = entry.indexOf('this.canvas.addChild(layer);');
        const toast = entry.indexOf("getChildByName('ToastContainer')?.setSiblingIndex(this.canvas.children.length - 1)");
        assert.isTrue(add > 0 && toast > add);
    });

    suite.test('帶我去要關的頁面只挑疊著的要放頁，順序固定', () => {
        assert.equals(JSON.stringify(['LifeWorksPanel', 'LifeStable']), JSON.stringify(findPagesToClose(['LifeStable', 'LifeFindPage', 'LifeWorksPanel'])));
        assert.equals('[]', JSON.stringify(findPagesToClose(['LifeFindPage'])));
    });

    suite.test('底部排版：直式、橫式都不重疊、都在畫面內，找人鈕固定右下角', () => {
        for (const s of SIZES) {
            const row = layoutBottomRow(s.w, s.h, bottomRels(s.w, s.h));
            assert.isTrue(row.find.fits, s.name + ' 找人鈕要放得下');
            assert.isTrue(inside(row.find, s.w, s.h), s.name + ' 找人鈕在畫面內');
            assert.isTrue(Math.abs(row.find.x + row.find.w - (s.w / 2 - 14 * Math.min(s.w, s.h) / 390)) < 0.01, s.name + ' 找人鈕貼右下');
            const all = [row.find, ...row.others];
            for (let i = 0; i < all.length; i++) {
                assert.isTrue(inside(all[i], s.w, s.h), s.name + ' 第 ' + i + ' 顆在畫面內');
                for (let j = i + 1; j < all.length; j++) {
                    assert.isFalse(rectsOverlap(all[i], all[j]), s.name + ' 第 ' + i + ' 與第 ' + j + ' 顆不重疊');
                }
            }
        }
    });

    suite.test('找人鈕避讓其他底部鈕：傳入矩形時不與之重疊', () => {
        for (const s of SIZES) {
            const row = layoutBottomRow(s.w, s.h, bottomRels(s.w, s.h));
            const moved = layoutFindButton(s.w, s.h, row.others);
            for (const o of row.others) assert.isFalse(rectsOverlap(moved, o), s.name + ' 避讓');
        }
    });

    suite.test('visitGeneral 三種情況：在街上有地點→去；不在街上→away；找不到→none', () => {
        const street = [{ id: 'zhang_fei', sceneId: 'mkt_tavern' }, { id: 'guan_yu', sceneId: 'mkt_street' }];
        const noVenue = (): null => null;
        const onStreet = planVisit('zhang_fei', street, noVenue, []);
        assert.equals('scene', onStreet.kind);
        assert.equals('mkt_tavern', (onStreet as { sceneId: string }).sceneId);
        // 玩家指派的地點覆蓋街上位置
        const assigned = planVisit('zhang_fei', street, () => 'gov_library', []);
        assert.equals('gov_library', (assigned as { sceneId: string }).sceneId);
        assert.equals('away', planVisit('liu_bei', street, noVenue, ['liu_bei']).kind);
        assert.equals('none', planVisit('nobody', street, noVenue, ['liu_bei']).kind);
    });

    suite.test('接線守衛：找人鈕掛在大街底部、找人頁的「過去找人」帶 generalId、暫停故事的 slotSkip 含找人頁', () => {
        assert.isTrue(SCENE_SRC.indexOf('LifeFindButton.mount(') >= 0, '掛載共用鈕');
        assert.isTrue(SCENE_SRC.indexOf('findButtonVisible({') >= 0, '顯示規則走純函式');
        assert.isTrue(SCENE_SRC.indexOf('public visitGeneral(generalId: string): boolean') >= 0, 'visitGeneral 公開');
        assert.isTrue(SCENE_SRC.indexOf('this.findRoster(true)') >= 0, '開找人頁時算一次行程');
        assert.isTrue(SCENE_SRC.indexOf('this.scheduleProvider.itinerary({') >= 0, '每人附行程（經排程提供者）');
        assert.isTrue(SCENE_SRC.indexOf('buildAwayFindRoster(') >= 0, '不在街上的家臣接上');
        assert.isFalse(SCENE_SRC.indexOf('btnFind') >= 0, '舊的 btnFind 已移除');
        assert.isTrue(FIND_PAGE_SRC.indexOf('this.host.go(jump.sceneId, cur.generalId)') >= 0, '帶我去帶 generalId');
        assert.isTrue(SCENE_SRC.indexOf("'LifeFindPage'") >= 0 && SCENE_SRC.indexOf('anyOverlayOpen(): boolean') >= 0, '疊層含找人頁');
    });

    suite.test('三頁可由找人帶走關閉：全城圖、馬廄有 close()，故事頁與市集等有登記關閉方法；找人鈕會避讓頁面按鈕', () => {
        const city = read('assets/scripts/ui/life/cocos/LifeCityMapPanel.ts');
        const stable = read('assets/scripts/ui/life/cocos/LifeStablePanel.ts');
        assert.isTrue(city.indexOf('public close(): void') >= 0, '全城圖 close');
        assert.isTrue(stable.indexOf('public close(): void') >= 0, '馬廄 close');
        for (const k of ["pageClosers['LifeCityMapPanel']", "pageClosers[STABLE_PANEL]", "pageClosers['FigureStory']", 'pageClosers[MARKET_SELL_PANEL]', 'pageClosers[LISTING_BOARD_PANEL]', "pageClosers['LifeWorksPanel']", "pageClosers['GroceryShopPanel']"]) {
            assert.isTrue(SCENE_SRC.indexOf(k) >= 0, '登記 ' + k);
        }
        assert.isTrue(SCENE_SRC.indexOf('btn.relayout(this.w, this.h, avoid)') >= 0, '頁面按鈕矩形避讓');
    });

    return suite;
}
