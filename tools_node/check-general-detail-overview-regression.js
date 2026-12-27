#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const overviewContractPath = path.join(projectRoot, 'assets/resources/ui-spec/contracts/general-detail-overview-content.schema.json');
const overviewFragmentPath = path.join(projectRoot, 'assets/resources/ui-spec/fragments/layouts/gd-tab-overview.json');
// unified-only 階段：OverviewShell 相容層已刪除，Overview 內容改由 OverviewChild + content contract 綁定。
// 這兩個路徑只用來守門「不應再出現」（與 tests/ucuf/architectureGovernance.test.ts 一致）。
const removedShellPath = path.join(projectRoot, 'assets/scripts/ui/components/GeneralDetailOverviewShell.ts');
const removedShellResourcesPath = path.join(projectRoot, 'assets/scripts/ui/components/general-detail/GeneralDetailOverviewShellResources.ts');
const overviewChildPath = path.join(projectRoot, 'assets/scripts/ui/components/general-detail/GeneralDetailOverviewChild.ts');
const compositePath = path.join(projectRoot, 'assets/scripts/ui/components/GeneralDetailComposite.ts');
const bindPolicyPath = path.join(projectRoot, 'assets/scripts/ui/components/general-detail/GeneralDetailOverviewBindPathPolicy.ts');
const tabBindPolicyInterfacePath = path.join(projectRoot, 'assets/scripts/ui/components/general-detail/TabBindPathPolicy.ts');
const loadingScenePath = path.join(projectRoot, 'assets/scripts/ui/scenes/LoadingScene.ts');

const unifiedLayoutPath = path.join(projectRoot, 'assets/resources/ui-spec/layouts/general-detail-unified-main.json');
const unifiedScreenPath = path.join(projectRoot, 'assets/resources/ui-spec/screens/general-detail-unified-screen.json');

function readJson(filePath) {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

// ─── $ref 解析器（鏡像 UISpecLoader._resolveLayoutRefs） ─────────────
const fragmentsBase = path.join(projectRoot, 'assets/resources/ui-spec');
function resolveRefs(node) {
    if (!node) return;
    if (node.$ref) {
        const fragPath = path.join(fragmentsBase, node.$ref + '.json');
        try {
            const fragment = readJson(fragPath);
            const _originalRef = node.$ref;
            delete node.$ref;
            const merged = { ...fragment, ...node };
            Object.assign(node, merged);
            delete node.$ref;
        } catch (e) {
            console.warn(`[regression] 無法載入碎片: ${node.$ref} — ${e.message}`);
        }
    }
    if (node.children) node.children.forEach(resolveRefs);
    if (node.itemTemplate) resolveRefs(node.itemTemplate);
}

function findNodeByName(node, name) {
    if (!node) {
        return null;
    }
    if (node.name === name) {
        return node;
    }
    for (const child of node.children || []) {
        const found = findNodeByName(child, name);
        if (found) {
            return found;
        }
    }
    return null;
}

function collectPaths(node, prefix = '') {
    if (!node) {
        return [];
    }
    const current = prefix ? `${prefix}/${node.name}` : node.name;
    const paths = [current];
    for (const child of node.children || []) {
        paths.push(...collectPaths(child, current));
    }
    return paths;
}

const failures = [];
const overviewContract = readJson(overviewContractPath);
const overviewFragment = readJson(overviewFragmentPath);
const unifiedLayout = readJson(unifiedLayoutPath);
const unifiedScreen = readJson(unifiedScreenPath);
const overviewChildCode = fs.readFileSync(overviewChildPath, 'utf8');
const compositeCode = fs.readFileSync(compositePath, 'utf8');
const bindPolicyCode = fs.readFileSync(bindPolicyPath, 'utf8');
const tabBindPolicyCode = fs.readFileSync(tabBindPolicyInterfacePath, 'utf8');
const loadingSceneCode = fs.readFileSync(loadingScenePath, 'utf8');

// unified alias 以 GeneralDetailOverviewBindPathPolicy.ts 為唯一真相來源（不在此重抄一份，避免兩邊漂移）
function parseUnifiedAliases(code) {
    const block = code.match(/OVERVIEW_UNIFIED_BIND_PATH_ALIASES[^=]*=\s*\{([\s\S]*?)\n\};/);
    const aliases = {};
    if (!block) {
        return aliases;
    }
    for (const match of block[1].matchAll(/^\s*(\w+):\s*'([^']+)'/gm)) {
        aliases[match[1]] = match[2];
    }
    return aliases;
}

// 這些欄位一定要有 unified alias（刪掉任何一個都視為回歸）
const requiredUnifiedAliasKeys = [
    'headerTitle', 'headerName', 'headerMeta', 'rarityLabel',
    'coreStatsTitle', 'coreStatsValue', 'roleTitle', 'roleValue', 'traitTitle', 'traitValue',
    'bloodlineName', 'awakeningLabel', 'personalityValue', 'bloodlineBody',
    'crestTitle', 'crestHint',
];

// 摘要卡正文已改為 HTML parity 的格狀 / 條列渲染（OverviewChild._applyHtmlParitySummary），
// alias 指向的單一 Value label 不再存在於 fragment；改驗 OverviewChild 有接手這些欄位。
// key = alias 欄位，value = OverviewChild 實際讀取的 state 欄位（核心六維改讀 dualLayerStats）
const htmlParitySummarySources = {
    coreStatsValue: 'dualLayerStats',
    roleValue: 'roleValue',
    traitValue: 'traitValue',
};
const htmlParitySummaryFields = Object.keys(htmlParitySummarySources);

// $ref 展開（解析後與靜態 JSON 行為一致）
resolveRefs(overviewFragment);

const overviewFragmentPaths = new Set(collectPaths(overviewFragment));

function requireContractPath(nodePath) {
    const contractFields = overviewContract?.fields && typeof overviewContract.fields === 'object'
        ? Object.values(overviewContract.fields)
        : [];
    if (!contractFields.some((field) => field?.bindPath === nodePath)) {
        failures.push(`content contract 缺少關鍵 bindPath：${nodePath}`);
    }
}

function requireUnifiedAlias(fieldKey, nodePath) {
    if (!overviewFragmentPaths.has(`OverviewTabContent/${nodePath}`)) {
        failures.push(`unified fragment 缺少 alias 目標節點：OverviewTabContent/${nodePath}`);
    }
}

// ─── 3. 摘要卡正文：HTML parity 格狀 / 條列節點 ─────────────────────
// OverviewChild 直接寫入的 OverviewSummaryModules 路徑，必須都存在於 unified fragment
for (const match of overviewChildCode.matchAll(/'(OverviewSummaryModules\/[^']+)'/g)) {
    const nodePath = match[1];
    if (!overviewFragmentPaths.has(`OverviewTabContent/${nodePath}`)) {
        failures.push(`OverviewChild 引用的摘要卡節點不存在於 unified fragment：OverviewTabContent/${nodePath}`);
    }
}
for (const [fieldKey, sourceKey] of Object.entries(htmlParitySummarySources)) {
    if (!overviewChildCode.includes(`state.${sourceKey}`)) {
        failures.push(`OverviewChild._applyHtmlParitySummary 未接手 ${fieldKey}（應讀取 state.${sourceKey}）`);
    }
}

// ─── 7. 關鍵節點路徑與 content contract 綁定 ──────────────────────────────────

for (const nodePath of [
    'InfoContent/OverviewSummaryModules/CoreStatsCard/CoreStatsTitleBand/CoreStatsTitle',
    'InfoContent/OverviewSummaryModules/RoleCard/RoleTitleBand/RoleTitle',
    'InfoContent/OverviewSummaryModules/TraitCard/TraitTitleBand/TraitTitle',
    'InfoContent/BloodlineOverviewModules/BloodlineRow/BloodlineUnifiedCard/BloodlineSummaryCard/BloodlineSummaryFields/BloodlineTitle',
    'InfoContent/BloodlineOverviewModules/BloodlineRow/BloodlineUnifiedCard/BloodlineSummaryCard/BloodlineSummaryFields/PersonalityLabel'
]) {
    requireContractPath(nodePath);
}

const unifiedBindPathAliases = parseUnifiedAliases(bindPolicyCode);
for (const fieldKey of requiredUnifiedAliasKeys) {
    if (!unifiedBindPathAliases[fieldKey]) {
        failures.push(`bind policy 缺少 unified alias：${fieldKey}`);
    }
}
for (const [fieldKey, nodePath] of Object.entries(unifiedBindPathAliases)) {
    if (htmlParitySummaryFields.includes(fieldKey)) {
        continue;
    }
    requireUnifiedAlias(fieldKey, nodePath);
}

// ─── 8. UCUF 統一架構守門 ─────────────────────────────────────────────

// 8a. Unified layout 必須有 OverviewSlot lazySlot
const unifiedRoot = unifiedLayout.root;
const overviewSlotNode = findNodeByName(unifiedRoot, 'OverviewSlot');
if (!overviewSlotNode) {
    failures.push('general-detail-unified-main.json 缺少 OverviewSlot 節點');
} else {
    if (!overviewSlotNode.lazySlot) {
        failures.push('OverviewSlot 必須設定 lazySlot: true');
    }
    if (overviewSlotNode.defaultFragment !== 'fragments/layouts/gd-tab-overview') {
        failures.push(`OverviewSlot.defaultFragment 應為 fragments/layouts/gd-tab-overview，實為 ${overviewSlotNode.defaultFragment}`);
    }
}

// 8b. Unified screen tabRouting Overview 必須路由到 OverviewSlot
const overviewRoute = unifiedScreen?.tabRouting?.Overview;
if (!overviewRoute) {
    failures.push('general-detail-unified-screen.json 缺少 tabRouting.Overview');
} else if (overviewRoute.slotId !== 'OverviewSlot') {
    failures.push(`tabRouting.Overview.slotId 應為 OverviewSlot，實為 ${overviewRoute.slotId}`);
}

// 8c. Composite 不應再 import GeneralDetailOverviewShell
if (compositeCode.includes("from './GeneralDetailOverviewShell'")) {
    failures.push('GeneralDetailComposite 不應再 import GeneralDetailOverviewShell（已由 UCUF OverviewSlot 取代）');
}

// 8d. Composite 不應再含 _ensureOverviewShell / _showOverviewShell
if (compositeCode.includes('private _ensureOverviewShell()') || compositeCode.includes('_ensureOverviewShell():')) {
    failures.push('GeneralDetailComposite 不應再有 _ensureOverviewShell()（shell bootstrap 已移除）');
}
if (compositeCode.includes('private async _showOverviewShell(') || compositeCode.includes('_showOverviewShell(')) {
    failures.push('GeneralDetailComposite 不應再有 _showOverviewShell()（shell routing 已移除）');
}

// 8e. OverviewShell 相容層已移除（unified-only），不可復活
if (fs.existsSync(removedShellPath)) {
    failures.push('GeneralDetailOverviewShell.ts 應已刪除（unified-only 階段，Overview 由 OverviewChild 綁定）');
}
if (fs.existsSync(removedShellResourcesPath)) {
    failures.push('GeneralDetailOverviewShellResources.ts 應已刪除');
}

// 8f. OverviewChild 走 content contract 綁定（binder-first），並透過 bind policy 轉成 unified 路徑
if (!overviewChildCode.includes('this._contentBinder.bindWithSchema(')) {
    failures.push('GeneralDetailOverviewChild 未透過 UIContentBinder.bindWithSchema 套用 content contract');
}
if (!overviewChildCode.includes("resolveOverviewBindPathForTarget(fieldKey, bindPath, 'unified')")) {
    failures.push('GeneralDetailOverviewChild 未用 resolveOverviewBindPathForTarget 轉成 unified bindPath');
}

// 8g. TabBindPathPolicy 介面與 overviewBindPathPolicy
if (!tabBindPolicyCode.includes('export interface TabBindPathPolicy {')) {
    failures.push('TabBindPathPolicy.ts 缺少 TabBindPathPolicy interface 定義');
}

if (!bindPolicyCode.includes("import type { TabBindPathPolicy }")) {
    failures.push('GeneralDetailOverviewBindPathPolicy 未 import TabBindPathPolicy 介面');
}

if (!bindPolicyCode.includes('export const overviewBindPathPolicy: TabBindPathPolicy = {')) {
    failures.push('GeneralDetailOverviewBindPathPolicy 缺少 overviewBindPathPolicy 物件 export');
}

// 8h. LoadingScene probe 已更新至 UCUF 結構
if (!loadingSceneCode.includes("root.getChildByName('OverviewSlot')")) {
    failures.push('LoadingScene._assertGeneralDetailOverviewVisualReady 未更新至 UCUF OverviewSlot 探針');
}

if (!loadingSceneCode.includes('_assertGeneralDetailOverviewVisualReady(detailPanel);')) {
    failures.push('LoadingScene 缺少 GeneralDetailOverview visual-ready probe');
}

if (!loadingSceneCode.includes("return 'general-detail-unified-screen';")) {
    failures.push('LoadingScene preview fallback screenId 未對齊 general-detail-unified-screen');
}

if (failures.length > 0) {
    console.error('❌ GeneralDetailOverview regression check failed\n');
    for (const failure of failures) {
        console.error(`- ${failure}`);
    }
    process.exit(1);
}

console.log('✅ GeneralDetailOverview regression check passed');