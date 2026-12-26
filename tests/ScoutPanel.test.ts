/**
 * ScoutPanel — 大廳出征前的戰前偵查面板（LVL-03；PROG-2-2076）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { EncounterConfig } from '../assets/scripts/shared/BattleEntryParams';
import { findScoutLeaks } from '../assets/scripts/core/systems/ScoutIntel';
import { buildLobbyScout, ScoutPanelController, SCOUT_PANEL_TEXTS } from '../assets/scripts/ui/core/ScoutPanelController';

import { readLobbySceneSources } from './helpers/readLobbySceneSources';
const UI_SPEC = path.resolve(__dirname, '../assets/resources/ui-spec');

interface SpecNode {
    id?: string;
    children?: SpecNode[];
}

function ids(node: SpecNode, out = new Set<string>()): Set<string> {
    if (node.id) out.add(node.id);
    for (const child of node.children ?? []) ids(child, out);
    return out;
}

const readSpec = <T>(rel: string): T => JSON.parse(fs.readFileSync(path.join(UI_SPEC, rel), 'utf8')) as T;

const SIEGE = {
    id: 'encounter-001', name: '虎牢關之戰', theme: '攻城', battleKind: 'siege',
    playerGeneralId: 'zhang-fei', enemyGeneralId: 'lu-bu',
    requiredLoadout: ['破城'], highlyRecommendedLoadout: ['鼓舞'],
    enemyInitialDeployment: [{ type: 'cavalry', lane: 3 }],
} as unknown as EncounterConfig;

const TAGS = { TAC_SIEGE: ['破城'], TAC_RALLY: ['鼓舞'] };
const LU_BU = { name: '呂布', title: '飛將' };

export function createScoutPanelSuite(): TestSuite {
    const suite = new TestSuite('ScoutPanel (戰前偵查面板 LVL-03 PROG-2-2076)');

    suite.test('直式偵察面板：四塊內容、說明、自動補與底部按鈕由上到下互不重疊，按鈕至少 88 高', () => {
        const nodes: Record<string, any> = {};
        const walk = (n: any): void => { nodes[n.name] = n; (n.children ?? []).forEach(walk); };
        walk(JSON.parse(fs.readFileSync('assets/resources/ui-spec/layouts/scout-panel-main.portrait.json', 'utf8')).root);
        const cardH = nodes.ScoutPanelCard.height as number;
        const order = ['ScoutTitle', 'ScoutEnemyBlock', 'ScoutMechanicBlock', 'ScoutRiskBlock', 'ScoutLoadoutBlock', 'ScoutLoadoutHelp', 'BtnScoutAutofill', 'BtnScoutCancel'];
        const top = (n: any): number => n.widget.top ?? cardH - n.widget.bottom - n.height;
        order.slice(1).forEach((name, i) => {
            const prev = nodes[order[i]];
            assert.isTrue(top(prev) + prev.height <= top(nodes[name]), `${order[i]} 壓到 ${name}`);
        });
        for (const name of Object.keys(nodes).filter((n) => n.startsWith('Btn') && !n.endsWith('Label'))) assert.isTrue(nodes[name].height >= 88, `${name} 太矮`);
    });

    suite.test('view key 全部對得到 layout 節點 id；screen 指向自己的 layout/skin', () => {
        const layoutIds = ids(readSpec<{ root: SpecNode }>('layouts/scout-panel-main.json').root);
        const ctrl = new ScoutPanelController();
        void ctrl.ask(buildLobbyScout(SIEGE, LU_BU, [], TAGS));
        const view = ctrl.getView();
        for (const key of [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.enabled)]) {
            assert.isTrue(layoutIds.has(key), key);
        }
        const screen = readSpec<{ layout: string; skin: string }>('screens/scout-panel-screen.json');
        assert.equals('scout-panel-main', screen.layout);
        assert.equals('scout-panel-screen.skin', screen.skin);
        const skin = readSpec<{ slots: Record<string, unknown> }>('skins/scout-panel-screen.skin.json');
        const layoutText = fs.readFileSync(path.join(UI_SPEC, 'layouts/scout-panel-main.json'), 'utf8');
        for (const slot of layoutText.match(/"(?:skinSlot|styleSlot)": "([^"]+)"/g) ?? []) {
            const name = slot.replace(/^.*: "|"$/g, '');
            assert.isTrue(name in skin.slots, name);
        }
    });

    suite.test('四區塊情資：敵將、主題、風險、三態檢核；站位不進面板', () => {
        const scout = buildLobbyScout(SIEGE, LU_BU, ['TAC_SIEGE'], TAGS);
        assert.equals('missing', scout.intel.loadoutState);
        assert.equals(0, findScoutLeaks(scout.intel).length);
        assert.isFalse(JSON.stringify(scout.intel).includes('cavalry'));
        const ctrl = new ScoutPanelController();
        void ctrl.ask(scout);
        const view = ctrl.getView();
        assert.equals('呂布・飛將', view.texts.scoutEnemyBody);
        assert.equals('攻城', view.texts.scoutMechanicBody);
        assert.equals(SCOUT_PANEL_TEXTS.noIntel, view.texts.scoutRiskBody);
        assert.equals('⚠ 可再加強：鼓舞（提振士氣）', view.texts.scoutLoadoutMissing);
        assert.isTrue(view.actives.scoutLoadoutMissing);
        assert.isFalse(view.actives.scoutLoadoutReady || view.actives.scoutLoadoutRisk || view.actives.scoutLoadoutNone);
    });

    suite.test('沒主題時用戰場類型；沒填推薦對策顯示未指定', () => {
        const plain = { ...SIEGE, theme: undefined, requiredLoadout: [], highlyRecommendedLoadout: [], riskTags: ['騎兵衝擊'] } as EncounterConfig;
        const ctrl = new ScoutPanelController();
        void ctrl.ask(buildLobbyScout(plain, null, [], TAGS));
        const view = ctrl.getView();
        assert.equals('攻城戰', view.texts.scoutMechanicBody);
        assert.equals('【騎兵衝擊】', view.texts.scoutRiskBody);
        assert.equals(SCOUT_PANEL_TEXTS.noIntel, view.texts.scoutEnemyBody);
        assert.isTrue(view.actives.scoutLoadoutNone);
    });

    suite.test('已具備或缺少：按出征直接出發', async () => {
        const ctrl = new ScoutPanelController();
        const result = ctrl.ask(buildLobbyScout(SIEGE, LU_BU, ['TAC_SIEGE', 'TAC_RALLY'], TAGS));
        assert.isTrue(ctrl.getView().actives.scoutLoadoutReady);
        ctrl.sortie();
        assert.isTrue(await result);
        assert.isFalse(ctrl.isOpen());
    });

    suite.test('高風險：警告寫在推薦檢核，按出征直接出發，不再跳強行出征', async () => {
        const ctrl = new ScoutPanelController();
        const result = ctrl.ask(buildLobbyScout(SIEGE, LU_BU, [], TAGS));
        const view = ctrl.getView();
        assert.isTrue(view.actives.scoutLoadoutRisk);
        assert.equals('⚠ 建議先換上：破城（攻城門用）、鼓舞（提振士氣）；不換也能打，只是會比較吃力', view.texts.scoutLoadoutRisk);
        assert.isFalse(view.texts.scoutLoadoutRisk.includes('☠'));
        assert.isTrue(view.enabled.btnScoutSortie);
        ctrl.sortie();
        assert.isTrue(await result);
        assert.isFalse(ctrl.choseQuick);
        for (const f of ['scout-panel-main', 'scout-panel-main.portrait']) {
            assert.isFalse(fs.readFileSync(path.join(UI_SPEC, `layouts/${f}.json`), 'utf8').includes('強行出征'), f);
        }
    });

    suite.test('極速決戰鈕：這關能用才出現，按了就出發並記下選擇；免費次數用完寫明耗軍令狀', async () => {
        const ctrl = new ScoutPanelController();
        const scout = buildLobbyScout(SIEGE, LU_BU, [], TAGS);
        void ctrl.ask(scout, undefined, { allowed: false, usesWrit: false, writCost: 1 });
        assert.isFalse(ctrl.getView().actives.btnScoutQuick);
        assert.isFalse(ctrl.quickSortie());
        assert.isTrue(ctrl.isOpen());
        const result = ctrl.ask(scout, undefined, { allowed: true, usesWrit: true, writCost: 2 });
        assert.isTrue(ctrl.getView().actives.btnScoutQuick);
        assert.equals('極速決戰\n（軍令狀 ×2）', ctrl.getView().texts.scoutQuickLabel);
        assert.isTrue(ctrl.quickSortie());
        assert.isTrue(await result);
        assert.isTrue(ctrl.choseQuick);
        void ctrl.ask(scout);
        assert.isFalse(ctrl.choseQuick || ctrl.getView().actives.btnScoutQuick);
    });

    suite.test('兵力明顯不足：出征鈕旁提醒一句，仍可出征；兵力相當就不提', async () => {
        const ctrl = new ScoutPanelController();
        const scout = buildLobbyScout(SIEGE, LU_BU, [], TAGS);
        const result = ctrl.ask(scout, undefined, null, { player: 1000, enemy: 2000 });
        const view = ctrl.getView();
        assert.isTrue(view.actives.scoutTroopWarn && view.enabled.btnScoutSortie);
        assert.equals('⚠ 敵軍兵力約是我方 2.0 倍，仍可出征', view.texts.scoutTroopWarn);
        ctrl.sortie();
        assert.isTrue(await result);
        for (const troops of [null, { player: 1000, enemy: 1200 }, { player: 0, enemy: 0 }]) {
            void ctrl.ask(scout, undefined, null, troops);
            assert.isFalse(ctrl.getView().actives.scoutTroopWarn);
        }
    });

    suite.test('暫不出征 resolve false；重開時前一輪視為取消', async () => {
        const ctrl = new ScoutPanelController();
        const first = ctrl.ask(buildLobbyScout(SIEGE, LU_BU, [], TAGS));
        const second = ctrl.ask(buildLobbyScout(SIEGE, LU_BU, [], TAGS));
        assert.isFalse(await first);
        ctrl.cancel();
        assert.isFalse(await second);
    });

    suite.test('推薦槽數：標題列顯示建議與主將槽數，不足顯示缺口且仍可出征', () => {
        const ctrl = new ScoutPanelController();
        const enough = buildLobbyScout(SIEGE, LU_BU, ['TAC_SIEGE', 'TAC_RALLY'], TAGS, undefined, 90);
        const result = ctrl.ask(enough);
        assert.equals('推薦檢核　建議對策槽 1・主將可裝 4', ctrl.getView().texts.scoutLoadoutHeading);
        const short = buildLobbyScout({ ...SIEGE, recommendedSlotCount: 3 }, LU_BU, ['TAC_SIEGE', 'TAC_RALLY'], TAGS, undefined, 10);
        void ctrl.ask(short);
        assert.equals('推薦檢核　建議對策槽 3・主將可裝 1（還差 2）', ctrl.getView().texts.scoutLoadoutHeading);
        assert.equals(true, ctrl.getView().enabled.btnScoutSortie);
        ctrl.sortie();
        void ctrl.ask(buildLobbyScout(SIEGE, LU_BU, [], TAGS));
        assert.equals(SCOUT_PANEL_TEXTS.loadoutHeading, ctrl.getView().texts.scoutLoadoutHeading);
        void result;
    });

    suite.test('文案走 i18n：lookup 有翻譯用翻譯，查不到退回 zh-TW；四語系鍵齊全', () => {
        const ctrl = new ScoutPanelController((key, ...args) => (key === 'scout.loadoutRisk' ? `RISK:${args[0]}` : key === 'scout.tag.siege' ? 'gates' : key));
        void ctrl.ask(buildLobbyScout(SIEGE, LU_BU, [], TAGS));
        const view = ctrl.getView();
        assert.equals('RISK:破城（gates）、鼓舞（提振士氣）', view.texts.scoutLoadoutRisk);
        assert.equals('出征', view.texts.scoutSortieLabel);
        const keys = Object.keys(SCOUT_PANEL_TEXTS).map((k) => `scout.${k}`);
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = JSON.parse(fs.readFileSync(path.join(__dirname, `../assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            for (const key of keys) assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${lang} ${key}`);
            for (const code of ['siege', 'anti_stealth', 'breakthrough', 'anti_water', 'night']) assert.isTrue(!!table[`scout.tag.${code}`], `${lang} tag.${code}`);
        }
    });

    suite.test('大廳接線：出征前先開偵查面板，取消就不開戰', () => {
        const lobby = readLobbySceneSources();
        assert.isTrue(lobby.includes("this._mountPreviewScreenHost('ScoutPanelHost', 'scout-panel-screen'"));
        assert.isTrue(lobby.includes('if (!(await this._askScoutBeforeSortie(quick))) return;'));
    });

    return suite;
}
