/**
 * ComboRoster.test.ts — 合攻組合與組合奧義的名單、缺件與文字（PROG-2-11201）headless 測試
 */
import * as fs from 'fs';
import * as path from 'path';
import { COMBO_ULTIMATE_PAIRS, comboUltimateLogLine } from '../assets/scripts/battle/shared/ComboUltimate';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import {
    combosOfTally, comboHandSources, comboRowText, listCombos, readyCombos, type ComboContext,
} from '../assets/scripts/core/systems/ComboRoster';
import { HistoricalPairTable } from '../assets/scripts/core/systems/HistoricalPairs';
import { comboSheetLayout, entryButtonBox, entryButtonMetrics } from '../assets/scripts/ui/components/ComboRosterPanel';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.resolve(__dirname, '..');
const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources', file), 'utf8'));
const PAIRS = HistoricalPairTable.load(json('data/historical-relations.json')).table;
const CATALOG_IDS = Array.from(buildTallyCardCatalog().keys());
const TROOPS = Array.from(buildTallyCardCatalog().values()).map((c) => c.unitType);
const tally = (uid: string, templateId: string, troopType: string) => ({ uid, templateId, troopType });
const base: ComboContext = { commanderId: 'liu-bei', handSources: new Set<string>(), pairs: PAIRS, dynamic: [], ultimates: COMBO_ULTIMATE_PAIRS };
const find = (ctx: ComboContext, a: string, b: string, kind: 'ultimate' | 'assist') =>
    listCombos(ctx).find((e) => e.kind === kind && [e.first, e.second].sort().join() === [a, b].sort().join())!;

export function createComboRosterSuite(): TestSuite {
    const suite = new TestSuite('ComboRoster (合攻組合顯示 PROG-2-11201)');

    suite.test('手牌來源武將依卡組兵種綁持有虎符', () => {
        const held = { a: tally('a', 'guan-yu', TROOPS[0]) };
        assert.equals('guan-yu', Array.from(comboHandSources([], held)).join());
        assert.equals('guan-yu', Array.from(comboHandSources([CATALOG_IDS[0]], held)).join());
        const other = CATALOG_IDS[TROOPS.findIndex((type) => type !== TROOPS[0])];
        assert.equals(0, comboHandSources([other], held).size);
    });

    suite.test('兩張虎符都在手牌：合攻可用，觸發率照羈絆等級', () => {
        const ctx = { ...base, handSources: new Set(['guan-yu', 'zhang-fei']) };
        const entry = find(ctx, 'guan-yu', 'zhang-fei', 'assist');
        assert.equals(0, entry.needs.length);
        assert.isTrue(Math.abs((entry.chance ?? 0) - 0.26) < 1e-9);
        assert.equals(1, combosOfTally(ctx, 'guan-yu').length);
        assert.equals(0, readyCombos(ctx)[0].needs.length);
    });

    suite.test('組合奧義：主將與虎符位可對調，缺件列出換主將與未取得', () => {
        const ready = { ...base, commanderId: 'zhuge-liang', handSources: new Set(['zhou-yu']) };
        assert.equals(0, find(ready, 'zhou-yu', 'zhuge-liang', 'ultimate').needs.length);
        assert.equals('ultimate', combosOfTally(ready, 'zhou-yu')[0].kind);
        const missing = find(base, 'zhou-yu', 'zhuge-liang', 'ultimate');
        assert.equals('commander,tally', missing.needs.map((n) => n.kind).join());
        const locked = find({ ...base, deployableIds: new Set(['liu-bei']) }, 'zhou-yu', 'zhuge-liang', 'ultimate');
        assert.equals('commanderUnavailable', locked.needs[0].kind);
    });

    suite.test('持有但沒上手牌：提示帶兵種卡；沒有對應兵種卡則另行說明', () => {
        const held = { a: tally('a', 'guan-yu', TROOPS[0]), b: tally('b', 'zhang-fei', 'no-such-troop') };
        const needs = find({ ...base, held }, 'guan-yu', 'zhang-fei', 'assist').needs;
        assert.equals('deck,noCard', needs.map((n) => n.kind).join());
    });

    suite.test('入口鈕：1920x1080 維持原值；812x375 高度至少 44 實際像素、字級放大', () => {
        const full = entryButtonMetrics(1);
        assert.equals(52, full.height);
        assert.equals(24, full.fontSize);
        const narrow = entryButtonMetrics(375 / 1080);
        assert.isTrue(narrow.height * 375 / 1080 >= 44);
        const mid = entryButtonMetrics(0.8);
        assert.isTrue(mid.height * 0.8 >= 44);
        assert.equals(52, entryButtonMetrics(0.9).height);
        assert.isTrue(narrow.fontSize * 375 / 1080 >= 12);
        assert.isTrue(narrow.fontSize <= 48);
    });

    suite.test('組合奧義名單的武將存在、組合名四語齊全', () => {
        const ids = new Set((json('data/generals.json') as Array<{ id: string }>).map((g) => g.id));
        for (const pair of COMBO_ULTIMATE_PAIRS) {
            for (const id of pair.generals) assert.isTrue(ids.has(id), id);
            for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) assert.isTrue(!!json(`i18n/${lang}.json`)[`combo.name.${pair.id}`], pair.id);
        }
    });

    suite.test('名單文字：觸發率與缺件', () => {
        const dict = json('i18n/zh-TW.json') as Record<string, string>;
        const t = (key: string, ...args: string[]) => args.reduce((s, a, i) => s.split(`{${i}}`).join(a), dict[key] ?? key);
        const row = comboRowText(find(base, 'guan-yu', 'zhang-fei', 'assist'), t, (id) => id, 1.5);
        assert.isTrue(row.title.includes('26%'));
        assert.isTrue(row.status.includes('尚未取得guan-yu虎符'));
    });

    suite.test('組合奧義戰報句四語系；語系表未載入時退回中文', () => {
        const pair = COMBO_ULTIMATE_PAIRS[1];
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = json(`i18n/${lang}.json`) as Record<string, string>;
            const t = (key: string, ...args: string[]) => args.reduce((s, a, i) => s.split(`{${i}}`).join(a), dict[key] ?? key);
            const line = comboUltimateLogLine(pair, t);
            assert.isTrue(line.includes(dict[`combo.name.${pair.id}`]) && line.includes('1.5'), lang);
        }
        assert.equals('組合奧義：苦肉火攻（威力 ×1.5）', comboUltimateLogLine(pair, (key) => key));
    });

    suite.test('直式卡片：入口鈕靠右，不壓到左側標題文字', () => {
        const box = entryButtonBox(1080, 1920, 120);
        assert.isTrue(box.x - box.width / 2 + 540 >= 700, '左緣在標題文字右邊');
        assert.equals(1056, box.x + box.width / 2 + 540);
        assert.equals(432, entryButtonBox(1080, 760, 60).width, '橫式不變');
    });

    suite.test('名單頁版面：手機橫屏底列至少 60px、字至少 11px，名單不壓到底列', () => {
        const scale = 375 / 1080;
        const l = comboSheetLayout(1040, scale);
        assert.isTrue(l.buttonH * scale >= 60);
        assert.isTrue(l.statusFont * scale >= 11);
        assert.isTrue(l.rowTop - l.rowH * 6 >= l.bottomY + l.buttonH / 2);
        assert.equals(60, comboSheetLayout(1040, 1).buttonH);
    });

    return suite;
}
