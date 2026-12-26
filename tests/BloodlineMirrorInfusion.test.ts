/**
 * BloodlineMirrorInfusion — 血脈灌注結果顯示在命鏡升階頁（DUP-04；PROG-2-2071）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { SpiritCard } from '../assets/scripts/core/models/SpiritCard';
import { applyBloodlineInfusion } from '../assets/scripts/core/systems/BloodlineInfusion';
import { buildMirrorInfusionResultTexts, runMirrorInfusion } from '../assets/scripts/ui/core/UIBloodlineMirrorInfusion';
import { MIRROR_STAGE_RESULT_NODES } from '../assets/scripts/ui/core/UIBloodlineMirrorStageResult';

const LAYOUT = path.resolve(__dirname, '../assets/resources/ui-spec/layouts/bloodline-mirror-loading-main.json');

interface LayoutNode {
    name: string;
    type: string;
    children?: LayoutNode[];
}

function labels(node: LayoutNode, out = new Set<string>()): Set<string> {
    if (node.type === 'label') out.add(node.name);
    for (const child of node.children ?? []) labels(child, out);
    return out;
}

export function createBloodlineMirrorInfusionSuite(): TestSuite {
    const suite = new TestSuite('BloodlineMirrorInfusion (命鏡升階頁灌注結果 DUP-04 PROG-2-2071)');
    const card = { uid: 'sc-1', name: '趙雲', bloodlineLevel: 2, spiritPower: 120, linkedTallyLevel: 1 };

    suite.test('文字：血脈等級、英靈濃度、虎符層級顯示前後值；缺值當 0', () => {
        const texts = buildMirrorInfusionResultTexts('趙雲', card, applyBloodlineInfusion(card, 50));
        assert.equals('趙雲・強化英靈卡', texts.HeaderTitle);
        assert.equals('血脈等級: Lv2 → Lv3', texts.PhaseLabel);
        assert.equals('英靈濃度: 120 → 170', texts.MirrorLabel);
        assert.equals('虎符層級: 1 → 2', texts.CrestLabel);
        assert.equals('強化完成', texts.ProgressLabel);
        assert.equals('血脈等級: Lv0 → Lv1', buildMirrorInfusionResultTexts('甲', {}, applyBloodlineInfusion({}, 0)).PhaseLabel);
    });

    suite.test('和升星結果同一頁：九欄都填，不露出升星頁的預設字', () => {
        const texts = buildMirrorInfusionResultTexts('甲', {}, {});
        assert.equals([...MIRROR_STAGE_RESULT_NODES].sort().join(','), Object.keys(texts).sort().join(','));
        for (const value of Object.values(texts)) assert.isTrue(value.length > 0);
        assert.equals('繼續', texts.PrimaryActionLabel);
    });

    suite.test('翻譯查表有給就用查表結果；新鍵都登記在翻譯請求', () => {
        const seen: string[] = [];
        const texts = buildMirrorInfusionResultTexts('甲', {}, {}, (key) => { seen.push(key); return `[${key}]`; });
        assert.equals('[ui.general.ultimate.result.continue]', texts.PrimaryActionLabel);
        const requested = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../i18n-requests/mirror-infusion-1226e.json'), 'utf8'))
            .requests.map((r: { key: string }) => r.key);
        for (const key of seen.filter((k) => k.includes('.infuse.'))) assert.isTrue(requested.includes(key), key);
    });

    suite.test('文字鍵都是命鏡 layout 的 label 節點', () => {
        const names = labels(JSON.parse(fs.readFileSync(LAYOUT, 'utf8')).root);
        for (const key of Object.keys(buildMirrorInfusionResultTexts('甲', {}, {}))) assert.isTrue(names.has(key), key);
    });

    suite.test('runMirrorInfusion：以 uid 與灌注值呼叫 session；無法灌注時回傳 null', async () => {
        const calls: string[] = [];
        const ok = {
            infuseSpiritCard: async (uid: string, v: number) => {
                calls.push(`${uid}:${v}`);
                return { ...card, ...applyBloodlineInfusion(card, v) } as unknown as SpiritCard;
            },
        };
        const texts = await runMirrorInfusion(ok, card, 30);
        assert.equals('sc-1:30', calls.join(','));
        assert.equals('英靈濃度: 120 → 150', texts?.MirrorLabel);
        assert.equals(null, await runMirrorInfusion({ infuseSpiritCard: async () => null }, card, 30));
    });

    return suite;
}
