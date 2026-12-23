/**
 * FindPersonResolver.test.ts — WP4 找人的情報等級規則（PROG-2-10212）
 * 鎖住 QSOC-01 4.3 表：Lv0～Lv5 各自看得到什麼、能跳去哪；熟人例外 +1 級且上限 Lv5；搜尋（名、拼音、勢力、官職）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { SceneRegistry } from '../assets/scripts/ui/life/SceneRegistry';
import {
    FindPersonResolver,
    FAKE_FIND_ROSTER,
    backKeyOf,
    intelLevelFromValue,
    effectiveIntelLevel,
    isAcquaintance,
    type FindPersonEntry,
    type IntelLevel,
} from '../assets/scripts/ui/life/FindPersonResolver';

const stranger: FindPersonEntry = {
    generalId: 'x', nameKey: 'test.stranger', pinyin: 'moshengren', factionKey: 'life.faction.wei', officeKey: 'test.office',
    friendship: 0, hasBond: false, sceneId: 'mkt_tavern', activityId: 'S04', nextSceneId: 'home_general',
};

/** 以繁中語系檔翻譯搜尋用的 key（與玩家畫面一致） */
const zhTW: Record<string, string> = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../assets/resources/i18n/zh-TW.json'), 'utf8'),
);
const tZh = (key: string): string => zhTW[key] ?? key;

export function createFindPersonResolverSuite(): TestSuite {
    const suite = new TestSuite('FindPersonResolver (PROG-2-10212 WP4)');
    const reg = new SceneRegistry();
    const resolver = new FindPersonResolver(reg);

    suite.test('intel 值換等級：0/10/25/45/65/85 為門檻', () => {
        const cases: Array<[number, IntelLevel]> = [[0, 0], [9, 0], [10, 1], [24, 1], [25, 2], [44, 2], [45, 3], [64, 3], [65, 4], [84, 4], [85, 5], [100, 5]];
        for (const [v, lv] of cases) assert.equals(lv, intelLevelFromValue(v), `intel ${v}`);
    });

    suite.test('Lv0：只回「這個時段他在城裡」，沒有任何位置欄位，不能跳', () => {
        const r = resolver.resolve(stranger, 0);
        assert.equals(0, r.level);
        assert.equals('life.panel.find.cityOnly', r.locationTextKey);
        assert.equals(0, r.locationArgKeys.length);
        assert.isTrue(r.jump === null);
        assert.isFalse(r.showAvatar);
        assert.isTrue(r.activityId === undefined && r.nextSceneNameKey === undefined);
    });

    suite.test('Lv1：只有大區名稱，跳到該大圖並置中，不洩漏場景', () => {
        const r = resolver.resolve(stranger, 10);
        assert.equals('life.panel.find.inArea', r.locationTextKey);
        assert.equals('life.scene.area.mkt', r.locationArgKeys[0]);
        assert.equals('center', (r.jump as any).focus);
        assert.equals('mkt', reg.areaOf((r.jump as any).sceneId) as string);
        assert.isFalse(r.locationArgKeys.includes('life.scene.mkt_tavern'));
    });

    suite.test('Lv2：場景名＋「？」，跳到該場景；Lv3：加頭像並對焦', () => {
        const r2 = resolver.resolve(stranger, 25);
        assert.equals('life.scene.mkt_tavern', r2.locationArgKeys[0]);
        assert.isTrue(r2.questionMark);
        assert.isFalse(r2.showAvatar);
        assert.equals('mkt_tavern', (r2.jump as any).sceneId);
        assert.equals('none', (r2.jump as any).focus);
        const r3 = resolver.resolve(stranger, 45);
        assert.isFalse(r3.questionMark);
        assert.isTrue(r3.showAvatar);
        assert.equals('actor', (r3.jump as any).focus);
        assert.isTrue(r3.activityId === undefined);
    });

    suite.test('Lv4 加活動符號；Lv5 再加下一時段預測', () => {
        const r4 = resolver.resolve(stranger, 65);
        assert.equals('S04', r4.activityId as string);
        assert.isTrue(r4.nextSceneNameKey === undefined);
        const r5 = resolver.resolve(stranger, 90);
        assert.equals('S04', r5.activityId as string);
        assert.equals('life.scene.home_general', r5.nextSceneNameKey as string);
    });

    suite.test('熟人例外：友誼 ≥ 20 或有羈絆 → 等級 +1，上限 Lv5；非熟人不加', () => {
        assert.isTrue(isAcquaintance({ friendship: 20, hasBond: false }));
        assert.isTrue(isAcquaintance({ friendship: 0, hasBond: true }));
        assert.isFalse(isAcquaintance({ friendship: 19, hasBond: false }));
        assert.equals(3, effectiveIntelLevel(2, true));
        assert.equals(2, effectiveIntelLevel(2, false));
        assert.equals(5, effectiveIntelLevel(5, true));
        const friend: FindPersonEntry = { ...stranger, friendship: 40 };
        // intel 0（Lv0）的熟人看得到大區
        const r0 = resolver.resolve(friend, 0);
        assert.equals(1, r0.level);
        assert.isTrue(r0.friendBoost);
        assert.equals('life.panel.find.inArea', r0.locationTextKey);
        // intel 85（Lv5）的熟人維持 Lv5，不顯示加成
        const r5 = resolver.resolve(friend, 85);
        assert.equals(5, r5.level);
        assert.isFalse(r5.friendBoost);
        // intel 45（Lv3）的羈絆熟人升到 Lv4，看得到活動
        const bonded: FindPersonEntry = { ...stranger, hasBond: true };
        const r4 = resolver.resolve(bonded, 45);
        assert.equals(4, r4.level);
        assert.equals('S04', r4.activityId as string);
    });

    suite.test('搜尋：名、拼音、勢力、官職都能找，空字串回全部，大小寫不分', () => {
        assert.equals(FAKE_FIND_ROSTER.length, resolver.search(FAKE_FIND_ROSTER, '', 50).length);
        assert.equals('zhangfei', resolver.search(FAKE_FIND_ROSTER, '張飛', 50, tZh)[0].generalId);
        assert.equals('zhugeliang', resolver.search(FAKE_FIND_ROSTER, 'ZHUGE', 50, tZh)[0].generalId);
        assert.equals(4, resolver.search(FAKE_FIND_ROSTER, '蜀', 50, tZh).length);
        assert.equals('huatuo', resolver.search(FAKE_FIND_ROSTER, '醫官', 50, tZh)[0].generalId);
        assert.equals(0, resolver.search(FAKE_FIND_ROSTER, '不存在', 50, tZh).length);
    });

    suite.test('假名冊的場景都在註冊表內，任何情報等級都不會丟例外', () => {
        for (const e of FAKE_FIND_ROSTER) {
            assert.isTrue(reg.hasScene(e.sceneId), e.sceneId);
            if (e.nextSceneId) assert.isTrue(reg.hasScene(e.nextSceneId), e.nextSceneId);
            for (const intel of [0, 10, 25, 45, 65, 85, 100]) assert.doesNotThrow(() => resolver.resolve(e, intel));
        }
    });

    suite.test('麾下、打聽過、知己不靠情報就知道確切地點；熟人只知道哪一區（12/17 裁定）', () => {
        const exact: Array<Partial<FindPersonEntry>> = [{ isOwnVassal: true }, { inquired: true }, { friendship: 80 }];
        for (const extra of exact) {
            const v = resolver.resolve({ ...stranger, ...extra }, 0);
            assert.equals('life.panel.find.inScene', v.locationTextKey);
            assert.isTrue(!v.questionMark && v.jump !== null && v.jump.sceneId === 'mkt_tavern');
        }
        assert.equals(1, resolver.resolve({ ...stranger, friendship: 79 }, 0).level);
        assert.equals(0, resolver.resolve({ ...stranger, friendship: 19 }, 0).level);
        // 情報夠高，麾下照樣看得到更多
        assert.equals('S04', resolver.resolve({ ...stranger, isOwnVassal: true }, 65).activityId as string);
    });

    suite.test('Lv5 只有下一時段預測，不帶說溜嘴機率欄位', () => {
        const v = resolver.resolve(stranger, 90) as unknown as Record<string, unknown>;
        assert.equals('life.scene.home_general', v.nextSceneNameKey as string);
        assert.isTrue(!('slipChance' in v) && !('slipBonus' in v), '無說溜嘴加成欄位');
    });

    suite.test('不在街上：有在哪與何時回來、沒有跳轉；回來時間未定就說未定', () => {
        const reg = new SceneRegistry();
        const r = new FindPersonResolver(reg);
        const away = r.resolve({ ...stranger, sceneId: '', whereabouts: {
            away: true, kind: 'hallMission', refId: 'm1', placeKey: 'life.where.place.mission',
            backInSeasons: null, backAtMs: null, backInHours: null,
        } }, 90);
        assert.isTrue(!!away.away, '應有 away');
        assert.equals('life.where.place.mission', away.away!.placeKey);
        assert.equals('life.where.back_unknown', away.away!.backKey);
        assert.equals(null, away.jump, '不給帶我去');
        assert.equals('life.where.away', away.locationTextKey);
        const seasons = r.resolve({ ...stranger, sceneId: '', whereabouts: {
            away: true, kind: 'traveling', refId: 't', placeKey: 'life.where.place.traveling',
            backInSeasons: 1, backAtMs: null, backInHours: null,
        } }, 0);
        assert.equals('life.where.back_next_season', seasons.away!.backKey);
        const later = r.resolve({ ...stranger, sceneId: '', whereabouts: {
            away: true, kind: 'traveling', refId: 't', placeKey: 'life.where.place.traveling',
            backInSeasons: 3, backAtMs: null, backInHours: null,
        } }, 0);
        assert.equals('life.where.back_seasons', later.away!.backKey);
        assert.equals('3', later.away!.backArgs[0]);
    });

    suite.test('在街上：有本日行程（合併後的場景名），沒有 away；沒給行蹤時行為與原本相同', () => {
        const reg = new SceneRegistry();
        const r = new FindPersonResolver(reg);
        const scene = reg.getScene('mkt_tavern');
        assert.isTrue(!!scene, '測試用場景存在');
        const it = r.resolve({ ...stranger, sceneId: 'mkt_tavern', whereabouts: { away: false, kind: null, refId: null, placeKey: null, backInSeasons: null, backAtMs: null, backInHours: null },
            itinerary: [
                { slot: 4, endSlot: 5, sceneId: 'mkt_tavern', current: true },
                { slot: 6, endSlot: 7, sceneId: 'mkt_tavern', current: false },
            ] }, 90);
        assert.equals(undefined, it.away);
        assert.isTrue(!!it.itinerary && it.itinerary.length === 2, '行程保留段落');
        assert.equals(true, it.itinerary![0].current);
        assert.equals(scene!.nameKey, it.itinerary![0].sceneNameKey);
        const plain = r.resolve(stranger, 90);
        assert.equals(undefined, plain.itinerary);
        assert.equals(undefined, plain.away);
    });

    suite.test('backKeyOf：季數優先，其次小時，都沒有為未定', () => {
        const base = { away: true, kind: null, refId: null, placeKey: null, backAtMs: null, backInHours: null };
        assert.equals('life.where.back_next_season', backKeyOf({ ...base, backInSeasons: 1 }).backKey);
        assert.equals('life.where.back_hours', backKeyOf({ ...base, backInSeasons: null, backInHours: 5 }).backKey);
        assert.equals('life.where.back_unknown', backKeyOf({ ...base, backInSeasons: null }).backKey);
    });

    return suite;
}
