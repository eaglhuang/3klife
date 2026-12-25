/**
 * OutingRegionEvents.test.ts — 出巡地區事件池（36 則：每地區 6 則、連續事件、翻譯鍵、併入卡池與種子抽卡）。
 */
import { TestSuite, assert } from './TestRunner';
import { OUTING_REGIONS, REGION_DIR_KEY, regionCardsFor, regionOutcomeOf, regionTextKey, withRegionCards } from '../assets/scripts/core/outing/OutingRegionEvents';
import { OutingCardPool, pickCard } from '../assets/scripts/core/outing/OutingCardPool';
import { OutingSession } from '../assets/scripts/core/outing/OutingSession';
import { OutingActor } from '../assets/scripts/core/outing/OutingStageFlow';
import type { BoardTask } from '../assets/scripts/core/outing/OutingBoard';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
const ROOT = __dirname + '/..';

/** 出巡面板的目的地（ui/outing/OutingFlow.ts PLACES） */
const PLACES = ['冀州', '涼州', '成都', '江東', '許昌', '襄陽'];

function baseCards(): OutingCardPool {
    const raw = JSON.parse(fs.readFileSync(ROOT + '/assets/resources/data/outing-cards.json', 'utf8'));
    return OutingCardPool.fromJson(raw);
}

function allRegionCards() {
    return OUTING_REGIONS.flatMap(r => regionCardsFor(r.placeName));
}

const ACTOR: OutingActor = { name: '測試武將', personality: 'cautious', stats: { str: 80, lea: 70, int: 60, cha: 60 } };
const DIRS = ['好', '普通', '壞'];

export function createOutingRegionEventsSuite(): TestSuite {
    const suite = new TestSuite('OutingRegionEvents (出巡地區事件池)');

    suite.test('六個地區各 6 則事件，共 36 則', () => {
        assert.equals(6, OUTING_REGIONS.length);
        for (const r of OUTING_REGIONS) {
            assert.equals(6, r.events.length, r.regionId);
            assert.equals(r.events.length, regionCardsFor(r.placeName).length, r.regionId);
        }
        assert.equals(36, allRegionCards().length);
    });

    suite.test('地區代號與目的地名不重複；目的地都在出巡面板的六個目的地內', () => {
        const ids = OUTING_REGIONS.map(r => r.regionId);
        const names = OUTING_REGIONS.map(r => r.placeName);
        assert.equals(ids.length, new Set(ids).size);
        assert.equals(names.length, new Set(names).size);
        names.forEach(n => assert.isTrue(PLACES.indexOf(n) >= 0, n));
    });

    suite.test('卡號全域唯一、以 RG- 開頭，且不撞既有卡池', () => {
        const ids = allRegionCards().map(c => c.id);
        assert.equals(ids.length, new Set(ids).size);
        ids.forEach(id => assert.isTrue(id.indexOf('RG-') === 0, id));
        const base = new Set(baseCards().cards.map(c => c.id));
        ids.forEach(id => assert.isFalse(base.has(id), id));
    });

    suite.test('原文沒有場景圖，地區事件不帶 scene（走流派配圖）', () => {
        for (const c of allRegionCards()) assert.isTrue(c.scene === undefined, c.id);
    });

    suite.test('每則 2 個選項，代號不重複，且每個選項與卡都有翻譯鍵', () => {
        for (const c of allRegionCards()) {
            assert.equals(2, c.options.length, c.id);
            const keys = c.options.map(o => o.key);
            assert.equals(keys.length, new Set(keys).size, c.id);
            assert.isTrue(!!c.titleKey && !!c.descKey, c.id);
            c.options.forEach(o => assert.isTrue(!!o.labelKey && o.labelKey.indexOf('ui.outing.region.') === 0, c.id));
        }
    });

    suite.test('結果只採方向：每個選項的成功與失敗都有方向（好／普通／壞）與原因', () => {
        for (const r of OUTING_REGIONS) {
            for (const e of r.events) {
                for (const o of e.options) {
                    assert.isTrue(DIRS.indexOf(o.success.dir) >= 0, `${r.regionId}.${e.id}`);
                    assert.isTrue(DIRS.indexOf(o.fail.dir) >= 0, `${r.regionId}.${e.id}`);
                    assert.isTrue(o.success.reason.length > 0 && o.fail.reason.length > 0, `${r.regionId}.${e.id}`);
                }
            }
        }
    });

    suite.test('連續事件 3 組：伏筆卡（foreshadow）配同地區的揭曉卡（reveal），且流派相同', () => {
        const pairs: string[] = [];
        for (const c of allRegionCards()) {
            if (c.role !== 'reveal') continue;
            assert.isTrue(!!c.pairWith, c.id);
            const prev = allRegionCards().find(x => x.id === c.pairWith);
            assert.isTrue(!!prev && prev.role === 'foreshadow', c.id);
            assert.equals(prev!.family, c.family, c.id);
            assert.equals(prev!.region, c.region, c.id);
            pairs.push(c.pairWith!);
        }
        assert.equals(3, pairs.length);
    });

    suite.test('翻譯鍵格式（地區代號.事件代號.part）', () => {
        assert.equals('ui.outing.region.jz.e01.title', regionTextKey('jz', 'e01', 'title'));
        assert.equals('ui.outing.region.jz.e01.opt_A', regionTextKey('jz', 'e01', 'opt_A'));
    });

    suite.test('所有地區翻譯鍵都收在 i18n-requests/outing-events36-1225.json', () => {
        const req = JSON.parse(fs.readFileSync(ROOT + '/i18n-requests/outing-events36-1225.json', 'utf8'));
        const keys = new Set<string>(req.requests.map((r: { key: string }) => r.key));
        for (const c of allRegionCards()) {
            assert.isTrue(keys.has(c.titleKey!), c.titleKey!);
            assert.isTrue(keys.has(c.descKey!), c.descKey!);
            c.options.forEach(o => assert.isTrue(keys.has(o.labelKey!), o.labelKey!));
        }
        for (const r of OUTING_REGIONS) {
            for (const e of r.events) {
                for (const o of e.options) {
                    assert.isTrue(keys.has(regionTextKey(r.regionId, e.id, `opt_${o.key}_ok`)));
                    assert.isTrue(keys.has(regionTextKey(r.regionId, e.id, `opt_${o.key}_ng`)));
                }
            }
        }
    });

    suite.test('未知目的地沒有地區事件；卡池原樣回傳', () => {
        const base = baseCards();
        assert.equals(0, regionCardsFor('不存在之地').length);
        assert.equals(base, withRegionCards(base, '不存在之地'));
    });

    suite.test('併入地區事件後卡池變大，原卡不變', () => {
        const base = baseCards();
        const merged = withRegionCards(base, '冀州');
        assert.equals(base.cards.length + 6, merged.cards.length);
        assert.isTrue(merged.get('RG-jz-e01') !== undefined);
        assert.equals(base.cards.length, base.cards.filter(c => merged.get(c.id) !== undefined).length);
    });

    suite.test('揭曉卡在伏筆卡未出前不出現；伏筆卡出過後優先出揭曉卡', () => {
        const pool = withRegionCards(baseCards(), '冀州');
        const fore = pool.get('RG-jz-e03')!;
        assert.equals('reveal', pool.get('RG-jz-e04')!.role);
        assert.equals('H', fore.family);
        const next = pickCard(pool, { family: 'H', usedIds: [fore.id], stageIndex: 1, seed: 'CHAIN#1' });
        assert.equals('RG-jz-e04', next?.id);
    });

    suite.test('結果方向查詢：成功取 success、失敗取 fail；非地區卡回 undefined', () => {
        const e = OUTING_REGIONS[0].events[0];
        const o = e.options[0];
        const id = `RG-${OUTING_REGIONS[0].regionId}-${e.id}`;
        const ok = regionOutcomeOf(id, o.key, true)!;
        const ng = regionOutcomeOf(id, o.key, false)!;
        assert.equals(o.success.dir, ok.dir);
        assert.equals(o.fail.dir, ng.dir);
        assert.equals(regionTextKey(OUTING_REGIONS[0].regionId, e.id, `opt_${o.key}_ok`), ok.reasonKey);
        assert.equals(REGION_DIR_KEY[ok.dir], ok.dirKey);
        assert.isTrue(regionOutcomeOf('RG-xx-e01', 'A', true) === undefined);
        assert.isTrue(regionOutcomeOf('P-ABC', 'A', true) === undefined);
    });

    suite.test('同種子同結果：地區卡池抽卡可重現', () => {
        const pool = withRegionCards(baseCards(), '成都');
        for (let s = 0; s < 5; s++) {
            const a = pickCard(pool, { family: 'H', usedIds: [], stageIndex: s, seed: 'T#' + s });
            const b = pickCard(pool, { family: 'H', usedIds: [], stageIndex: s, seed: 'T#' + s });
            assert.equals(a?.id, b?.id);
        }
    });

    suite.test('出巡到地區：第一段一定是本地區事件（同種子可重現）', () => {
        const pool = baseCards();
        const task: BoardTask = { id: 'T-REGION', family: 'H', distance: 'far', easy: false, volunteers: [] };
        for (let i = 0; i < 30; i++) {
            const s = new OutingSession(pool, {} as never, task, ACTOR, '成都', 'seed' + i);
            assert.isTrue(!!s.card() && s.card()!.id.indexOf('RG-yz-') === 0, 'seed' + i);
        }
    });

    suite.test('無地區的目的地仍走原卡池（第一段不強制地區卡）', () => {
        const pool = baseCards();
        const task: BoardTask = { id: 'T-PLAIN', family: 'H', distance: 'far', easy: false, volunteers: [] };
        let anyRegion = false;
        for (let i = 0; i < 10; i++) {
            const s = new OutingSession(pool, {} as never, task, ACTOR, '無名之地', 'seed' + i);
            if (s.card()!.id.indexOf('RG-') === 0) anyRegion = true;
        }
        assert.isFalse(anyRegion);
    });

    return suite;
}
