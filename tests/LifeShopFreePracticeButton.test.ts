/**
 * LifeShopFreePracticeButton.test.ts — 店內「這裡能做什麼」清單的「免費練習」鈕
 * 判定：shouldShowFreePractice（有小玩法、且是打工店，同店門頁「免費練習」的條件）。
 * 動作：openShopGame(venueId)，與店門頁「玩一次」同一條（不直接結算，次數與獎勵不改）。
 * 場景本身跑不起來，所以 UI 部分用原始碼守衛；判定用真實設定檔的純函式。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { shouldShowFreePractice } from '../assets/scripts/ui/life/cocos/LifeProtoScene';
import { shopEntryFlags } from '../assets/scripts/ui/life/LifeShopEntryKinds';
import { isWorkVenue, playButtonKey } from '../assets/scripts/ui/life/LifeWorkButtonPlan';

const ROOT = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
const VENUES: string[] = JSON.parse(read('assets/resources/data/life-proto-street.json')).venues;
const GAME_VENUES: string[] = Object.keys(JSON.parse(read('assets/resources/data/life-shop-games.json')).shops);

/** 取一個類別方法的原始碼：從簽名到下一個同層級（4 格縮排）成員為止 */
function method(sig: string): string {
    const a = SRC.indexOf(sig);
    assert.isTrue(a >= 0, `找不到 ${sig}`);
    const m = /\n    (private |public |protected |\/\*\*)/g;
    m.lastIndex = a + sig.length;
    const r = m.exec(SRC);
    return SRC.slice(a, r ? r.index : SRC.length);
}

export function createLifeShopFreePracticeButtonSuite(): TestSuite {
    const suite = new TestSuite('店內清單「免費練習」鈕');

    suite.test('(a) mkt_smithy 判定為真，標籤鍵與店門頁同一個（免費練習）', () => {
        assert.isTrue(shouldShowFreePractice('mkt_smithy'));
        assert.equals(playButtonKey('mkt_smithy'), 'life.shop_game.free_practice');
        assert.isTrue(shopEntryFlags('mkt_smithy').game);
    });

    suite.test('(a) 清單與店門頁共用同一個動作 openShopGame(venueId)，清單不直接結算', () => {
        const list = method('private openSpotList(): void {');
        assert.isTrue(list.includes('shouldShowFreePractice(venueId)'), '清單要用判定函式');
        assert.isTrue(list.includes('this.openShopGame(venueId)'), '清單動作要是 openShopGame(venueId)');
        assert.isTrue(list.includes('this.tOrZh(playButtonKey(venueId), \'免費練習\')'), '標籤要用 playButtonKey＋既有 tOrZh');
        assert.isFalse(list.includes('applyLifeSkillPractice'), '清單不可直接入帳');
        assert.isFalse(list.includes('settleShopGame'), '清單不可直接結算');
        const entry = method('private shopEntryButtons(venueId: string): ShopEntry[] | null {');
        assert.isTrue(entry.includes("id: 'play', kind: 'play'") && entry.includes('this.openShopGame(venueId)'), '店門頁「玩一次」仍走 openShopGame(venueId)');
    });

    suite.test('(a) 大街招牌與城市地圖兩條路徑都進同一個店內狀態（清單只看 practiceSceneId）', () => {
        const onBuilding = method('private onBuildingTap(venueId: string): void {');
        assert.isTrue(onBuilding.includes('openShopRoster(venueId)') || onBuilding.includes('venueId'), '招牌路徑帶 venueId');
        const onVenue = method('private onVenueTap(sceneId: string): void {');
        assert.isTrue(onVenue.includes('switchTo(sceneId'), '城市地圖路徑帶 sceneId 切場景');
        const keep = method('private keepSpotsInList(): void {');
        assert.isTrue(keep.includes('shouldShowFreePractice(this.practiceSceneId)'), '清單判定以 practiceSceneId 為準');
    });

    suite.test('(b) 沒有小玩法的店不出現', () => {
        for (const v of VENUES) {
            if (!shopEntryFlags(v).game) assert.isFalse(shouldShowFreePractice(v), `${v} 沒有 game 卻出現`);
        }
        assert.isFalse(shouldShowFreePractice('mkt_street'));
    });

    suite.test('(b) 有小玩法但不在打工店（jobs 外）的店不出現「免費練習」', () => {
        const outside = GAME_VENUES.filter((v) => !isWorkVenue(v));
        assert.isTrue(outside.length > 0, '資料中應有 jobs 外的小玩法店');
        for (const v of outside) assert.isFalse(shouldShowFreePractice(v), `${v} 不在 jobs 卻出現`);
    });

    suite.test('(c) 數量：清單列數＝練習點＋（免費練習）＋（打工），面板與圓鈕判定同步', () => {
        const list = method('private openSpotList(): void {');
        assert.isTrue(list.includes('this.spotListRest.length + (work ? 1 : 0) + (free ? 1 : 0)'));
        const keep = method('private keepSpotsInList(): void {');
        assert.isTrue(keep.includes('spots.length > 0 || this.workListed || free'), '只有免費練習時圓鈕也要出現');
    });

    suite.test('(c) 同一季練過後兩處一致：店門頁與清單都只經 openShopGame，次數判定在 settleShopGame 那一條', () => {
        const settle = method('private settleShopGame(');
        assert.isTrue(settle.includes('session.applyLifeSkillPractice'));
        const shopGame = method('private openShopGame(venueId: string): void {');
        assert.isTrue(shopGame.includes('SHOP_GAME_PANEL'), '重入守衛在 openShopGame');
        const list = method('private openSpotList(): void {');
        assert.equals(list.split('this.openShopGame(').length - 1, 1, '清單只有一處 openShopGame');
    });

    return suite;
}
