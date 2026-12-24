/**
 * OutingRegionEvents.test.ts — 出巡地區事件池（每地區至少 3 件、場景圖、翻譯鍵、併入卡池與種子抽卡）。
 */
import { TestSuite, assert } from './TestRunner';
import { OUTING_REGIONS, regionCardsFor, regionTextKey, withRegionCards } from '../assets/scripts/core/outing/OutingRegionEvents';
import { OutingCardPool, pickCard } from '../assets/scripts/core/outing/OutingCardPool';
import { OutingSession } from '../assets/scripts/core/outing/OutingSession';
import { OutingActor } from '../assets/scripts/core/outing/OutingStageFlow';
import type { BoardTask } from '../assets/scripts/core/outing/OutingBoard';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
const ROOT = __dirname + '/..';

function baseCards(): OutingCardPool {
    const raw = JSON.parse(fs.readFileSync(ROOT + '/assets/resources/data/outing-cards.json', 'utf8'));
    return OutingCardPool.fromJson(raw);
}

const ACTOR: OutingActor = { name: '測試武將', personality: 'cautious', stats: { str: 80, lea: 70, int: 60, cha: 60 } };

export function createOutingRegionEventsSuite(): TestSuite {
    const suite = new TestSuite('OutingRegionEvents (出巡地區事件池)');

    suite.test('每個出巡地區至少 3 件不同事件', () => {
        for (const r of OUTING_REGIONS) {
            assert.greaterOrEqual(r.events.length, 3, r.placeName);
            assert.equals(r.events.length, regionCardsFor(r.placeName).length, r.placeName);
        }
    });

    suite.test('地區代號與目的地名不重複；六個目的地都有事件', () => {
        const ids = OUTING_REGIONS.map(r => r.regionId);
        const names = OUTING_REGIONS.map(r => r.placeName);
        assert.equals(ids.length, new Set(ids).size);
        assert.equals(names.length, new Set(names).size);
        assert.equals(6, OUTING_REGIONS.length);
    });

    suite.test('卡號全域唯一、以 RG- 開頭，且不撞既有卡池', () => {
        const all = OUTING_REGIONS.flatMap(r => regionCardsFor(r.placeName));
        const ids = all.map(c => c.id);
        assert.equals(ids.length, new Set(ids).size);
        ids.forEach(id => assert.isTrue(id.indexOf('RG-') === 0, id));
        const base = new Set(baseCards().cards.map(c => c.id));
        ids.forEach(id => assert.isFalse(base.has(id), id));
    });

    suite.test('場景圖都是 life/scenes 下的既有檔（含 .png）', () => {
        for (const c of OUTING_REGIONS.flatMap(r => regionCardsFor(r.placeName))) {
            assert.isTrue(!!c.scene && c.scene.indexOf('life/scenes/') === 0, c.id);
            const file = ROOT + '/assets/resources/' + c.scene + '.png';
            assert.isTrue(fs.existsSync(file), file);
        }
    });

    suite.test('選項 2 至 3 個、代號不重複，且每個選項與卡都有翻譯鍵', () => {
        for (const c of OUTING_REGIONS.flatMap(r => regionCardsFor(r.placeName))) {
            assert.isTrue(c.options.length >= 2 && c.options.length <= 3, c.id);
            const keys = c.options.map(o => o.key);
            assert.equals(keys.length, new Set(keys).size, c.id);
            assert.isTrue(!!c.titleKey && !!c.descKey, c.id);
            c.options.forEach(o => assert.isTrue(!!o.labelKey && o.labelKey.indexOf('ui.outing.region.') === 0, c.id));
        }
    });

    suite.test('翻譯鍵格式與新鍵檔一致（地區代號.事件代號.part）', () => {
        assert.equals('ui.outing.region.xz.e1.title', regionTextKey('xz', 'e1', 'title'));
        assert.equals('ui.outing.region.xz.e1.opt_A', regionTextKey('xz', 'e1', 'opt_A'));
    });

    suite.test('所有地區翻譯鍵都收在 i18n-requests/outing-stages-b2-1224.json', () => {
        const req = JSON.parse(fs.readFileSync(ROOT + '/i18n-requests/outing-stages-b2-1224.json', 'utf8'));
        const keys = new Set<string>(req.requests.map((r: { key: string }) => r.key));
        for (const c of OUTING_REGIONS.flatMap(r => regionCardsFor(r.placeName))) {
            assert.isTrue(keys.has(c.titleKey!), c.titleKey!);
            assert.isTrue(keys.has(c.descKey!), c.descKey!);
            c.options.forEach(o => assert.isTrue(keys.has(o.labelKey!), o.labelKey!));
        }
    });

    suite.test('未知目的地沒有地區事件；卡池原樣回傳', () => {
        const base = baseCards();
        assert.equals(0, regionCardsFor('不存在之地').length);
        assert.equals(base, withRegionCards(base, '不存在之地'));
    });

    suite.test('併入地區事件後卡池變大，原卡不變', () => {
        const base = baseCards();
        const merged = withRegionCards(base, '洛陽');
        assert.equals(base.cards.length + 3, merged.cards.length);
        assert.isTrue(merged.get('RG-ly-e1') !== undefined);
        assert.equals(base.cards.length, base.cards.filter(c => merged.get(c.id) !== undefined).length);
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
            const s = new OutingSession(pool, {} as never, task, ACTOR, '徐州', 'seed' + i);
            assert.isTrue(!!s.card() && s.card()!.id.indexOf('RG-xz-') === 0, 'seed' + i);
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
