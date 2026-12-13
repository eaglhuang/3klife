/**
 * SeasonReportPanel.test.ts — 季結戰報彈窗的列與文字（PROG-2-0963）
 *
 * 鎖住：列數上限與順序、空名冊提示、超過列數的「另有 X 位」提示，
 * 以及彈窗文字的路徑都能在 season-report-main.json 找到（避免 setTextsByPath 寫不進去）。
 *
 * Unity 對照：Presenter 的 EditMode 測試，只驗 label 字串與綁定路徑，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { QuarterlyBattleReportRow } from '../assets/scripts/core/systems/RetireReviewCopy';
import { quarterlyBattleReport } from '../assets/scripts/core/systems/RetireReviewCopy';
import {
    buildSeasonReportPanelRows,
    buildSeasonReportPanelTexts,
    SEASON_REPORT_PANEL_ROWS,
} from '../assets/scripts/core/systems/SeasonReportPanel';

function reportRow(generalId: string, name: string, pct: number): QuarterlyBattleReportRow {
    return { generalId, ...quarterlyBattleReport(name, pct) };
}

function layoutNamePaths(): Set<string> {
    const layoutPath = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'layouts', 'season-report-main.json');
    const layout = JSON.parse(fs.readFileSync(layoutPath, 'utf8')) as { root: LayoutNode };
    const paths = new Set<string>();
    const walk = (node: LayoutNode, prefix: string): void => {
        const current = prefix ? `${prefix}/${node.name}` : node.name;
        paths.add(current);
        for (const child of node.children ?? []) walk(child, current);
    };
    // 根節點（SeasonReportRoot）不屬於 screen 內的路徑，從它的子節點開始算
    for (const child of layout.root.children ?? []) walk(child, '');
    return paths;
}

interface LayoutNode {
    readonly name: string;
    readonly children?: LayoutNode[];
}

interface SeasonReportNode {
    readonly name: string;
    readonly width?: number | string;
    readonly height?: number | string;
    readonly layout?: { type?: string; spacing?: number; paddingLeft?: number; paddingRight?: number; resizeMode?: string };
    readonly children?: SeasonReportNode[];
}

/** 依名稱路徑（不含根節點）取出 season-report-main.json 的版面節點；找不到直接丟錯 */
function findLayoutNode(names: readonly string[]): SeasonReportNode {
    const layoutPath = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'layouts', 'season-report-main.json');
    const layout = JSON.parse(fs.readFileSync(layoutPath, 'utf8')) as { root: SeasonReportNode };
    let node: SeasonReportNode = { name: 'root', children: layout.root.children };
    for (const name of names) {
        const next = node.children?.find(child => child.name === name);
        if (!next) throw new Error(`season-report-main.json 找不到節點 ${names.join('/')}`);
        node = next;
    }
    return node;
}

export function createSeasonReportPanelSuite(): TestSuite {
    const suite = new TestSuite('SeasonReportPanel (季結戰報彈窗 PROG-2-0963)');

    suite.test('列依名冊順序排列，超過上限的武將不列', () => {
        const reports = Array.from({ length: SEASON_REPORT_PANEL_ROWS + 2 }, (_, i) => reportRow(`g${i}`, `武將${i}`, 80));
        const rows = buildSeasonReportPanelRows(reports);
        assert.equals(SEASON_REPORT_PANEL_ROWS, rows.length);
        assert.equals(1, rows[0].rank);
        assert.equals('武將0 精神飽滿，隨時可以去結緣', rows[0].lineText);
        assert.equals(80, rows[0].vitalityPct);
    });

    suite.test('超過列數時底部提示說明「另有 X 位」，列數剛好時不提示人數', () => {
        const reports = Array.from({ length: SEASON_REPORT_PANEL_ROWS + 2 }, (_, i) => reportRow(`g${i}`, `武將${i}`, 80));
        const texts = buildSeasonReportPanelTexts('第 2 年 春季', reports);
        assert.isTrue(texts['DialogCard/FooterBar/HintLabel'].startsWith('另有 2 位精力也夠'));
        const exact = buildSeasonReportPanelTexts('第 2 年 春季', reports.slice(0, SEASON_REPORT_PANEL_ROWS));
        assert.isFalse(exact['DialogCard/FooterBar/HintLabel'].includes('另有'));
        assert.isFalse(exact['DialogCard/FooterBar/HintLabel'].includes('暫定'));
    });

    suite.test('空名冊：空白提示有字，所有列為占位「—」', () => {
        const texts = buildSeasonReportPanelTexts('第 2 年 春季', []);
        assert.equals('本季風平浪靜，無事可報。', texts['DialogCard/ScrollView/ScrollContent/EmptyHintLabel']);
        assert.equals('—', texts['DialogCard/ScrollView/ScrollContent/Row0/LineLabel']);
        assert.equals('—', texts['DialogCard/ScrollView/ScrollContent/Row0/RankLabel']);
    });

    suite.test('有資料時空白提示為空字串，季節字串原樣放進標題列', () => {
        const texts = buildSeasonReportPanelTexts('第 2 年 春季', [reportRow('g1', '趙雲', 90)]);
        assert.equals('', texts['DialogCard/ScrollView/ScrollContent/EmptyHintLabel']);
        assert.equals('第 2 年 春季', texts['DialogCard/HeaderBar/SeasonLabel']);
        assert.equals('趙雲 精神飽滿，隨時可以去結緣', texts['DialogCard/ScrollView/ScrollContent/Row0/LineLabel']);
        assert.equals('90%', texts['DialogCard/ScrollView/ScrollContent/Row0/RankLabel']);
    });

    suite.test('精力 80% 以下用「還撐得住」；語系表有字就用語系表', () => {
        const mid = buildSeasonReportPanelRows([reportRow('g1', '關羽', 72)]);
        assert.equals('關羽 還撐得住，要結緣也行', mid[0].lineText);
        const localized = buildSeasonReportPanelRows([reportRow('g1', 'Guan Yu', 72)], 6, (key, ...args) => key === 'ui.season_report.vitality.mid' ? `${args[0]} is fine` : key);
        assert.equals('Guan Yu is fine', localized[0].lineText);
    });

    suite.test('所有文字路徑都存在於 season-report-main.json（setTextsByPath 寫得進去）', () => {
        const reports = [reportRow('g1', '趙雲', 90)];
        const names = layoutNamePaths();
        const missing = Object.keys(buildSeasonReportPanelTexts('第 2 年 春季', reports)).filter(key => !names.has(key));
        assert.equals(0, missing.length);
    });

    suite.test('版面：標題列寬度加間距加內距不超過彈窗寬，季節字（約 17 字、24 號）一行放得下', () => {
        const card = findLayoutNode(['DialogCard']);
        const header = findLayoutNode(['DialogCard', 'HeaderBar']);
        const children = header.children ?? [];
        const spacing = header.layout?.spacing ?? 0;
        const used = children.reduce((sum, child) => sum + (typeof child.width === 'number' ? child.width : 0), 0)
            + spacing * Math.max(0, children.length - 1)
            + (header.layout?.paddingLeft ?? 0) + (header.layout?.paddingRight ?? 0);
        assert.isTrue(used <= (card.width as number));
        const season = findLayoutNode(['DialogCard', 'HeaderBar', 'SeasonLabel']);
        assert.isTrue((season.width as number) >= 17 * 24);
    });

    suite.test('版面：彈窗三段（標題列、正文、頁尾）高度相加等於彈窗高度，正文不與標題列或頁尾重疊', () => {
        const card = findLayoutNode(['DialogCard']);
        const sections = card.children ?? [];
        const total = sections.reduce((sum, child) => sum + (child.height as number), 0);
        assert.equals(card.height as number, total);
        assert.equals('HeaderBar', sections[0].name);
        assert.equals('ScrollView', sections[1].name);
        assert.equals('FooterBar', sections[2].name);
    });

    suite.test('版面：正文 ScrollContent 寫明 resizeMode=container，內容變長時容器跟著長高、可捲到底', () => {
        const content = findLayoutNode(['DialogCard', 'ScrollView', 'ScrollContent']);
        assert.equals('container', content.layout?.resizeMode);
        const view = findLayoutNode(['DialogCard', 'ScrollView']);
        assert.isTrue((view.height as number) >= (content.height as number));
    });

    return suite;
}
