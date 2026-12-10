// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §2、§4、§7、實作卡 PROG-2-11486
/**
 * VictoryResultLayout.test.ts — 勝利結算版面資料與資料接線（純邏輯，不跑 cc）。
 * 驗證：版面 JSON 結構與 id 唯一、screen 指向正確、textKey 在四語系都有、
 * presenter 的顯示規則（經驗 4 位上限、戰利品格數、聲望列隱藏、經驗條比例）。
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    BattleVictoryResultConfig,
    VictoryBattleResult,
    VictoryParticipant,
    computeVictoryRewards,
} from '../assets/scripts/core/systems/BattleVictoryRewards';
import {
    VictoryNameResolver,
    VictoryTranslate,
    buildVictoryResultPresentation,
    itemNameKey,
    resolveItemDisplayName,
} from '../assets/scripts/ui/components/VictoryResultPresenter';

const ROOT = join(__dirname, '..');
const readJson = (rel: string): any => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));

const cfg = readJson('assets/resources/data/battle-victory-result.json') as BattleVictoryResultConfig;
const layout = readJson('assets/resources/ui-spec/layouts/result-popup-victory.json');
const screen = readJson('assets/resources/ui-spec/screens/result-popup-victory-screen.json');
const locales = ['zh-TW', 'zh-CN', 'en', 'ja'].map((loc) => ({
    loc,
    dict: readJson(`assets/resources/i18n/${loc}.json`) as Record<string, string>,
}));

/** 收集版面所有節點（深度優先） */
function collectNodes(node: any, out: any[] = []): any[] {
    out.push(node);
    for (const child of node.children ?? []) collectNodes(child, out);
    return out;
}

const REQUIRED_IDS = [
    'titleLabel', 'star0', 'star1', 'star2', 'heroAvatar', 'heroName', 'sectionExp', 'expPanel',
    'lootPanel', 'sectionLoot', 'lootMore', 'lootEmpty', 'prestigePanel', 'sectionPrestige',
    'prestigeFame', 'prestigeRankUp', 'prestigeCity', 'prestigeFaction', 'prestigeWorld',
    'btnReportToggle', 'reportBody', 'btnHome', 'btnAgain',
];

function winRewards(participants: VictoryParticipant[], over: Partial<VictoryBattleResult> = {}) {
    const battle: VictoryBattleResult = {
        outcome: 'win',
        participants,
        ourAvgLevel: 10,
        enemyAvgLevel: 10,
        lostTroopsRate: 0.3,
        commanderAlive: true,
        roundsUsedRatio: 0.5,
        generalsFallen: 0,
        enemyCommandersSlain: 1,
        cityCaptured: true,
        ...over,
    };
    // 固定亂數 0.99：擲骰項目全部不掉落，只剩固定糧草與黃金
    return computeVictoryRewards(battle, cfg, { random: () => 0.99 });
}

const commander: VictoryParticipant = { generalId: 'g_zhao', role: 'commander', level: 12, expInLevel: 60 };

/** 假翻譯：key 加參數值，方便斷言用到哪些鍵 */
const t: VictoryTranslate = (key, params) => (params ? `${key}:${Object.values(params).join('|')}` : key);
const names: VictoryNameResolver = {
    general: (id) => `名_${id}`,
    item: (id) => `物_${id}`,
};

export function createVictoryResultLayoutSuite(): TestSuite {
    const suite = new TestSuite('VictoryResultLayout (勝利結算版面與資料接線)');

    suite.test('版面：所有必要節點 id 都存在且唯一', () => {
        const nodes = collectNodes(layout.root);
        const ids = nodes.map((n) => n.id).filter((id) => typeof id === 'string');
        const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
        assert.equals(0, dup.length, `重複 id: ${dup.join(',')}`);
        for (const id of REQUIRED_IDS) {
            assert.isTrue(ids.includes(id), `缺少節點 id: ${id}`);
        }
    });

    suite.test('版面：經驗 4 格、戰利品 8 格＋全部格（與 maxVisibleSlots 一致）', () => {
        const ids = collectNodes(layout.root).map((n) => n.id);
        for (let i = 0; i < 4; i++) assert.isTrue(ids.includes(`expCell${i}`), `expCell${i}`);
        for (let i = 0; i < 8; i++) assert.isTrue(ids.includes(`lootSlot${i}`), `lootSlot${i}`);
        assert.equals(cfg.loot.maxVisibleSlots, 8);
    });

    suite.test('版面：所有 textKey 在 zh-TW／zh-CN／en／ja 都有譯文', () => {
        const keys = collectNodes(layout.root)
            .map((n) => n.textKey)
            .filter((k): k is string => typeof k === 'string');
        assert.isTrue(keys.length > 0, '版面應至少有一個 textKey');
        for (const { loc, dict } of locales) {
            for (const key of keys) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${loc} 缺少 ${key}`);
            }
        }
    });

    suite.test('版面：戰報與按鈕預設（戰報本文隱藏、按鈕可見）', () => {
        const byId = new Map(collectNodes(layout.root).map((n) => [n.id, n]));
        assert.equals(false, byId.get('reportBody').active);
        assert.equals(undefined, byId.get('btnHome').active);
        assert.equals('ui.result.victory.btn.home', byId.get('btnHome').textKey);
    });

    suite.test('screen：指向 result-popup-victory 版面與既有皮膚，版面檔存在', () => {
        assert.equals('result-popup-victory', screen.layout);
        assert.equals('result-popup-default', screen.skin);
        assert.equals('result-popup-victory-screen', screen.id);
        assert.isTrue(existsSync(join(ROOT, 'assets/resources/ui-spec/layouts/result-popup-victory.json')));
    });

    suite.test('資料接線：三星勝利為「大勝」，三顆星全亮', () => {
        const rewards = winRewards([commander]);
        const view = buildVictoryResultPresentation(rewards, cfg, names, t, 'g_zhao');
        assert.equals('ui.result.victory.title', view.title);
        assert.equals('1,1,1', view.starsFilled.map((v) => (v ? 1 : 0)).join(','));
        assert.equals('名_g_zhao', view.heroName ?? '');
    });

    suite.test('資料接線：一星勝利為「勝利」，只亮一顆星', () => {
        const rewards = winRewards([commander], { lostTroopsRate: 0.9, commanderAlive: false });
        const view = buildVictoryResultPresentation(rewards, cfg, names, t);
        assert.equals('ui.result.victory.title.win', view.title);
        assert.equals('1,0,0', view.starsFilled.map((v) => (v ? 1 : 0)).join(','));
        assert.equals(null, view.heroName);
    });

    suite.test('資料接線：經驗最多 4 位，依經驗由高到低，其餘折成「另有 N 位」', () => {
        const ps: VictoryParticipant[] = [
            { generalId: 'a', role: 'deployed', level: 5, expInLevel: 0 },
            { generalId: 'b', role: 'commander', level: 5, expInLevel: 0 },
            { generalId: 'c', role: 'deployed', level: 5, expInLevel: 0 },
            { generalId: 'd', role: 'reserve', level: 5, expInLevel: 0 },
            { generalId: 'e', role: 'reserve', level: 5, expInLevel: 0 },
        ];
        const view = buildVictoryResultPresentation(winRewards(ps), cfg, names, t);
        assert.equals(4, view.exp.length);
        assert.equals('b', view.exp[0].generalId, '主將經驗最高應排第一');
        assert.equals('ui.result.victory.exp.more:1', view.expMoreText ?? '');
    });

    suite.test('資料接線：升級與「再 N 經驗升級」文字，經驗條比例不超過 1', () => {
        const rewards = winRewards([{ generalId: 'g', role: 'commander', level: 1, expInLevel: 60 }]);
        const view = buildVictoryResultPresentation(rewards, cfg, names, t);
        const cell = view.exp[0];
        assert.isTrue(cell.gainText.startsWith('ui.result.victory.exp.gain:'));
        assert.isTrue(cell.barRatio >= 0 && cell.barRatio <= 1, '經驗條比例應在 0～1');
        // 升級時文字必須是升級句型，或未升級時是 near／空
        const wentUp = rewards.exp[0].levelUp;
        assert.equals(wentUp, cell.levelUpText !== null);
    });

    suite.test('資料接線：已達最高等級的經驗條為滿格（ratio 1）', () => {
        const maxLv = cfg.exp.levelCurve.maxLevel;
        const rewards = winRewards([{ generalId: 'g', role: 'commander', level: maxLv, expInLevel: 0 }]);
        const view = buildVictoryResultPresentation(rewards, cfg, names, t);
        assert.equals(1, view.exp[0].barRatio);
    });

    suite.test('資料接線：戰利品最多 8 格，超過時顯示「全部」格', () => {
        const rewards = winRewards([commander]);
        const view = buildVictoryResultPresentation(rewards, cfg, names, t);
        assert.isTrue(view.loot.length <= cfg.loot.maxVisibleSlots);
        const overflowed = rewards.lootOverflow > 0;
        assert.equals(overflowed ? 'ui.result.victory.loot.all' : null, view.lootAllText);
        assert.equals(null, view.lootEmptyText);
        assert.equals('物_food', view.loot[0].name, '固定糧草應排第一格');
    });

    suite.test('資料接線：聲望列沒有內容時回傳 null（整列隱藏）', () => {
        const view = buildVictoryResultPresentation(winRewards([commander]), cfg, names, t);
        assert.isTrue(view.prestige.fameText !== null, '勝利必有名聲');
        assert.isTrue(view.prestige.worldText !== null, '勝利必有天下影響');
        assert.equals(null, view.prestige.rankUpText);
        assert.equals(null, view.prestige.cityText);
        assert.equals(null, view.prestige.factionText);
    });

    suite.test('資料接線：將階、城池、勢力有資料才顯示', () => {
        const view = buildVictoryResultPresentation(winRewards([commander]), cfg, names, t, null, {
            rankUpTitle: '裨將校尉',
            cityName: '汝南',
            faction: { name: '曹魏', delta: -2 },
        });
        assert.equals('ui.result.victory.prestige.rankup:裨將校尉', view.prestige.rankUpText ?? '');
        assert.equals('ui.result.victory.prestige.city:汝南', view.prestige.cityText ?? '');
        assert.equals('ui.result.victory.prestige.faction:曹魏|-2', view.prestige.factionText ?? '');
    });

    suite.test('資料接線：展示用 key 全部存在於四語系', () => {
        const usedKeys = new Set<string>();
        const recorder: VictoryTranslate = (key) => {
            usedKeys.add(key);
            return key;
        };
        const rewards = winRewards([commander]);
        buildVictoryResultPresentation(rewards, cfg, names, recorder, 'g', {
            rankUpTitle: 'x',
            cityName: 'y',
            faction: { name: 'z', delta: 1 },
        });
        buildVictoryResultPresentation(winRewards([{ generalId: 'a', role: 'reserve', level: 1, expInLevel: 0 }]), cfg, names, recorder);
        buildVictoryResultPresentation(winRewards(Array.from({ length: 5 }, (_, i) => ({ generalId: `g${i}`, role: 'deployed' as const, level: 1, expInLevel: 0 }))), cfg, names, recorder);
        const required = [...usedKeys];
        assert.isTrue(required.length > 5);
        for (const { loc, dict } of locales) {
            for (const key of required) {
                assert.isTrue(typeof dict[key] === 'string', `${loc} 缺少展示鍵 ${key}`);
            }
        }
    });

    suite.test('版面：戰利品為 8 格固定方格（不隨寬度拉成膠囊）、有圖示與右下數量節點', () => {
        const byId = new Map(collectNodes(layout.root).map((n) => [n.id, n]));
        for (let i = 0; i < 8; i++) {
            const slot = byId.get(`lootSlot${i}`);
            assert.equals('number', typeof slot.width, `lootSlot${i} 寬度應為固定像素`);
            assert.equals(slot.width, slot.height, `lootSlot${i} 應為方格`);
            for (const id of [`lootIcon${i}`, `lootName${i}`, `lootQty${i}`]) assert.isTrue(byId.has(id), id);
            assert.equals(6, byId.get(`lootQty${i}`).widget.right, '數量貼右下角');
        }
    });

    suite.test('版面：經驗頭像圓形遮罩節點、標題置中容器、主將留位與彩帶層', () => {
        const byId = new Map(collectNodes(layout.root).map((n) => [n.id, n]));
        for (let i = 0; i < 4; i++) {
            for (const id of [`expAvatarRing${i}`, `expAvatarMask${i}`, `expAvatar${i}`, `expLv${i}`, `expMvp${i}`]) {
                assert.isTrue(byId.has(id), id);
            }
        }
        assert.equals('center', byId.get('titleRow').layout.justifyContent, '標題列置中');
        assert.isTrue(byId.has('heroPoseSlot') && byId.has('ribbonLayer'), '留給勝利姿勢與彩帶');
        // 三星是空容器（星形由 Graphics 畫），不再是帶字元的按鈕
        for (const id of ['star0', 'star1', 'star2']) assert.equals('container', byId.get(id).type);
    });

    suite.test('版面：主列三欄寬度合計不超過 100%（含欄距不裁掉右欄）', () => {
        const byId = new Map(collectNodes(layout.root).map((n) => [n.id, n]));
        const pct = (v: string) => parseFloat(v);
        const total = ['poseColumn', 'centerColumn', 'prestigePanel'].reduce((sum, id) => sum + pct(byId.get(id).width), 0);
        assert.isTrue(total <= 98, `三欄合計 ${total}% 太寬，加上欄距會溢出`);
        // 主列內經驗＋戰利品高度合計要留欄距空間
        assert.isTrue(pct(byId.get('expPanel').height) + pct(byId.get('lootPanel').height) <= 98);
    });

    suite.test('i18n：戰利品道具名每個 id 在四語都有鍵，且不是中文原名以外的原鍵', () => {
        const ids = ['food', 'gold', ...cfg.loot.rolls.map((r) => r.itemId)];
        for (const { loc, dict } of locales) {
            for (const id of ids) {
                const key = itemNameKey(id);
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${loc} 缺少 ${key}`);
                assert.isTrue(dict[key] !== id, `${loc} ${key} 不應是原鍵`);
            }
        }
        // en／ja 不可留中文（例：石材）
        const en = locales.find((l) => l.loc === 'en')!.dict;
        assert.isFalse(/[一-鿿]/.test(en[itemNameKey('ITEM_STONE')]), 'en 石材應為英文');
    });

    suite.test('資料接線：道具名走 i18n，缺鍵退回資料表原名再退回 id；圖示取名稱首字', () => {
        const tr: VictoryTranslate = (key) => (key === 'item.name.food' ? 'Grain' : key);
        assert.equals('Grain', resolveItemDisplayName('food', tr, '糧草'));
        assert.equals('木材', resolveItemDisplayName('ITEM_WOOD', tr, '木材'));
        assert.equals('ITEM_X', resolveItemDisplayName('ITEM_X', tr, null));
        const view = buildVictoryResultPresentation(winRewards([commander]), cfg, { general: names.general, item: (id) => resolveItemDisplayName(id, tr, '糧') }, t);
        assert.equals('Grain', view.loot[0].name);
        assert.equals('G', view.loot[0].iconText);
    });

    return suite;
}
