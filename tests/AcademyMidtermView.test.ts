/**
 * AcademyMidtermView — 學府期中考評畫面的 FlowView 與版面對照
 *
 * 涵蓋：門檻讀資料（換門檻即改判定與指針）、指針夾在兩端內、三張方針卡的啟用與已選框、
 * 確認鈕啟用條件、每個 key 都有版面節點、兩段分數條與版面分界一致、百分比版面與 skin 槽齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_MIDTERM_MARKER_MAX,
    ACADEMY_MIDTERM_MARKER_MIN,
    ACADEMY_MIDTERM_PASS_AT,
    academyMidtermView,
    type AcademyMidtermViewModel,
} from '../assets/scripts/ui/core/AcademyMidtermView';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import type { AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const SPEC = path.resolve(__dirname, '../assets/resources/ui-spec');

interface LayoutNode {
    name?: string;
    id?: string;
    skinSlot?: string;
    styleSlot?: string;
    widget?: Record<string, unknown>;
    children?: LayoutNode[];
}

function readJson<T>(rel: string): T {
    return JSON.parse(fs.readFileSync(path.join(SPEC, rel), 'utf8')) as T;
}

function allNodes(): LayoutNode[] {
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => {
        out.push(n);
        for (const c of n.children ?? []) walk(c);
    };
    walk(readJson<{ root: LayoutNode }>('layouts/academy-midterm-main.json').root);
    return out;
}

const identity = (key: string): string => key;
const goal = (threshold: number): typeof ACADEMY_GROWTH_RULES.midtermGoal => ({
    ...ACADEMY_GROWTH_RULES.midtermGoal,
    fiveStatTotalAtLeast: threshold,
});
const stats = (each: number): AcademyStats => ({ str: each, lea: each, int: each, pol: each, cha: each });
const vm = (patch: Partial<AcademyMidtermViewModel> = {}): AcademyMidtermViewModel => ({
    turn: 12,
    stats: stats(20),
    options: ['STRENGTH', 'BALANCE', 'NOURISH'],
    picked: null,
    ...patch,
});

export function createAcademyMidtermViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyMidtermView (學府期中考評畫面)');

    suite.test('不給門檻時讀 academy-growth-rules.json 的 midtermGoal', () => {
        const threshold = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        const view = academyMidtermView(vm(), identity);
        assert.equals(`達標下限 ${threshold}`, view.texts.midtermTickPass, '刻度');
        assert.equals(`合計 100／達標 ${threshold}`, view.texts.midtermStatsTotal, '合計');
    });

    suite.test('換門檻即改判定與指針位置；剛好等於門檻算達標、指針落在分界', () => {
        const exact = academyMidtermView(vm(), identity, goal(100));
        assert.equals(ACADEMY_MIDTERM_PASS_AT, exact.fills?.midtermMarker as number, '分界');
        assert.isTrue(exact.texts.midtermResult.indexOf('獎勵已入帳') >= 0, '達標文字');
        const miss = academyMidtermView(vm(), identity, goal(200));
        assert.equals(0.25, miss.fills?.midtermMarker as number, '一半門檻');
        assert.isTrue(miss.texts.midtermResult.indexOf('未達標') >= 0, '未達標文字');
    });

    suite.test('指針不貼到兩端', () => {
        assert.equals(ACADEMY_MIDTERM_MARKER_MIN, academyMidtermView(vm({ stats: stats(0) }), identity).fills?.midtermMarker as number, '下限');
        assert.equals(ACADEMY_MIDTERM_MARKER_MAX, academyMidtermView(vm({ stats: stats(500) }), identity, goal(100)).fills?.midtermMarker as number, '上限');
    });

    suite.test('五維格子顯示數值', () => {
        const view = academyMidtermView(vm({ stats: { str: 11, lea: 22, int: 33, pol: 44, cha: 55 } }), identity);
        assert.equals('11', view.texts.midtermStatValue_str, 'str');
        assert.equals('55', view.texts.midtermStatValue_cha, 'cha');
        assert.equals('武力', view.texts.midtermStatName_str, '名稱');
    });

    suite.test('未選方針不能看結果；選定後可按且只亮該卡的框', () => {
        const idle = academyMidtermView(vm(), identity);
        assert.isFalse(idle.enabled.interruptConfirm, '未選');
        const picked = academyMidtermView(vm({ picked: 'BALANCE' }), identity);
        assert.isTrue(picked.enabled.interruptConfirm, '已選');
        assert.isFalse(picked.actives.midtermPicked0, '框 0');
        assert.isTrue(picked.actives.midtermPicked1, '框 1');
        assert.isFalse(picked.actives.midtermPicked2, '框 2');
        assert.equals('均', picked.texts.midtermSeal1, '圓章字');
    });

    suite.test('候選不足三個或不認得的 id：該卡隱藏、不露出內部 id', () => {
        const view = academyMidtermView(vm({ options: ['STRENGTH', 'SOMETHING'] }), identity);
        assert.isTrue(view.actives.interruptOption0, '卡 0');
        assert.isFalse(view.actives.interruptOption1, '卡 1');
        assert.isFalse(view.actives.interruptOption2, '卡 2');
        assert.equals('', view.texts.midtermPolicyName1, '名稱留空');
    });

    suite.test('View 產生的每個 key 都是版面的節點 id', () => {
        const ids = new Set(allNodes().map((n) => n.id).filter(Boolean));
        const view = academyMidtermView(vm({ picked: 'NOURISH' }), identity);
        for (const bag of [view.texts, view.actives, view.enabled, view.fills ?? {}]) {
            for (const key of Object.keys(bag)) assert.isTrue(ids.has(key), `版面缺節點 ${key}`);
        }
    });

    suite.test('兩段分數條的分界與指針換算一致，指針軌道為分數條兩倍寬', () => {
        const byName = new Map(allNodes().map((n) => [n.name, n]));
        const split = `${ACADEMY_MIDTERM_PASS_AT * 100}%`;
        assert.equals(split, byName.get('MidtermSegMissBg')?.widget?.right as string, '未達標段');
        assert.equals(split, byName.get('MidtermSegPassBg')?.widget?.left as string, '達標段');
        assert.equals('-100%', byName.get('MidtermMarkerRail')?.widget?.right as string, '軌道');
    });

    suite.test('版面引用的 skin 槽都存在', () => {
        const slots = readJson<{ slots: Record<string, unknown> }>('skins/academy-midterm-default.json').slots;
        for (const n of allNodes()) {
            for (const slot of [n.skinSlot, n.styleSlot]) {
                if (slot) assert.isTrue(slots[slot] !== undefined, `skin 缺 ${slot}`);
            }
        }
    });

    suite.test('看結果鈕高度至少畫面高的 12.8%', () => {
        const byName = new Map(allNodes().map((n) => [n.name, n]));
        const span = (name: string): number => {
            const w = byName.get(name)?.widget ?? {};
            return 1 - (parseFloat(String(w.top ?? 0)) + parseFloat(String(w.bottom ?? 0))) / 100;
        };
        assert.isTrue(span('MidtermBottomBar') * span('MidtermConfirm') >= 0.128, '觸控高度');
    });

    return suite;
}
