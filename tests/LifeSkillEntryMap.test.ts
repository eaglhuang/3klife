/**
 * LifeSkillEntryMap.test.ts — 生活技能入口對照表完整性（PROG-2-12252）
 * 覆蓋：52 項技能各有一個入口、無重複／無孤兒；景點與熱區指向存在；已接線的熱區確實在該景點；圖示檔存在；解鎖與可玩判斷。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { entryAvailability, listEntriesForBatch, listEntriesForSpot, listSkillEntries, resolveSkillEntry } from '../assets/scripts/core/life/skillplay/SkillEntryMap';
import { findSkillPlay } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';

const ROOT = path.join(__dirname, '..');
const readJson = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', f), 'utf8')) as T;
const catalog = readJson<{ skills: { id: string }[] }>('life-skill-catalog.json').skills;
const cityMap = readJson<{ spots: { id: string; skills: string[]; status: string }[] }>('life-city-map.luoyang.json');
const hotspots = readJson<{ hotspots: { id: string; skillId: string; sceneId: string }[] }>('life-practice-hotspots.json').hotspots;
const scenes = readJson<{ scenes: { id: string }[] }>('life-scenes.json').scenes;

export function createLifeSkillEntryMapSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillEntryMap 技能入口對照 (PROG-2-12252)');

    suite.test('52 項技能各有且只有一個入口，無孤兒', () => {
        const entries = listSkillEntries();
        assert.equals(catalog.length, entries.length);
        const ids = new Set(entries.map((e) => e.skillId));
        assert.equals(entries.length, ids.size);
        for (const s of catalog) assert.isTrue(ids.has(s.id), `缺入口：${s.id}`);
        const catIds = new Set(catalog.map((s) => s.id));
        for (const e of entries) assert.isTrue(catIds.has(e.skillId), `孤兒入口：${e.skillId}`);
    });

    suite.test('景點與城市地圖一致（景點存在、含此技能、狀態相同）', () => {
        const spots = new Map(cityMap.spots.map((s) => [s.id, s]));
        for (const e of listSkillEntries()) {
            const sp = spots.get(e.spotId);
            assert.isTrue(!!sp, `景點不存在：${e.spotId}`);
            assert.isTrue(sp!.skills.includes(e.skillId), `${e.spotId} 沒有 ${e.skillId}`);
            assert.equals(e.spotStatus, sp!.status);
        }
    });

    suite.test('熱區存在且屬於該技能；每項技能都有專屬玩法', () => {
        const hs = new Map(hotspots.map((h) => [h.id, h]));
        for (const e of listSkillEntries()) {
            const h = hs.get(e.hotspotId);
            assert.isTrue(!!h, `熱區不存在：${e.hotspotId}`);
            assert.equals(e.skillId, h!.skillId);
            assert.isTrue(!!findSkillPlay(e.skillId), `無專屬玩法：${e.skillId}`);
        }
    });

    suite.test('已接線的入口：熱區就在該景點，且該景點是街道可到的場景', () => {
        const hs = new Map(hotspots.map((h) => [h.id, h]));
        const sceneIds = new Set(scenes.map((s) => s.id));
        const wired = listSkillEntries().filter((e) => e.wired);
        assert.isTrue(wired.length >= 30);
        for (const e of wired) {
            assert.equals(e.spotId, hs.get(e.hotspotId)!.sceneId);
            assert.isTrue(sceneIds.has(e.spotId), `景點不是街道場景：${e.spotId}`);
        }
    });

    suite.test('批次：第 1 批剛好 10 項；未接線的入口一定寫明原因，且景點確實不是街道場景', () => {
        const b1 = listEntriesForBatch(1);
        assert.equals(10, b1.length);
        assert.isTrue(b1.every((e) => e.wired));
        const sceneIds = new Set(scenes.map((s) => s.id));
        for (const e of listSkillEntries()) if (!e.wired) assert.isTrue(e.pendingReason === 'scene_not_in_street' && !sceneIds.has(e.spotId), `${e.skillId} 未接線原因不明`);
        for (const e of listSkillEntries()) assert.isTrue(e.batch >= 1 && e.batch <= 5);
    });

    suite.test('圖示：每項有代號；有 artPath 的圖檔真的存在', () => {
        for (const e of listSkillEntries()) {
            assert.isTrue(e.icon.id.length > 0);
            if (e.icon.artPath) assert.isTrue(fs.existsSync(path.join(ROOT, 'assets', 'resources', `${e.icon.artPath}.png`)), `缺圖：${e.icon.artPath}`);
        }
    });

    suite.test('resolveSkillEntry／listEntriesForSpot', () => {
        assert.equals('out_river', resolveSkillEntry('fishing')!.spotId);
        assert.isTrue(resolveSkillEntry('no_such') === null);
        assert.isTrue(resolveSkillEntry(null) === null);
        const pharm = listEntriesForSpot('mkt_pharmacy').map((e) => e.skillId).sort();
        assert.equals('acupuncture,decoction', pharm.join(','));
        assert.isTrue(listEntriesForSpot('mkt_tavern').length === 3);
        assert.isTrue(listEntriesForSpot('mkt_tavern', { includePlanned: true }).length >= 3);
        assert.equals(0, listEntriesForSpot('nowhere').length);
    });

    suite.test('entryAvailability：季數與籌備中', () => {
        const open = resolveSkillEntry('calligraphy')!;
        assert.isTrue(entryAvailability(open, { seasonIndex: 1 }).playable);
        const early = { ...open, unlock: { minSeason: 3 } };
        assert.equals('season', entryAvailability(early, { seasonIndex: 1 }).reason);
        // 景點陸續開放後資料裡可能沒有籌備中的入口：用開放入口改狀態合成
        const prep = listSkillEntries().find((e) => e.spotStatus === 'preparing') ?? { ...open, spotStatus: 'preparing' as const };
        assert.equals('preparing', entryAvailability(prep, { seasonIndex: 9 }).reason);
    });

    return suite;
}
