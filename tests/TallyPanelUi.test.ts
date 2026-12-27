// @spec-source → 戰場UI規格 battle-ui-layout §2.2；PROG-2-10881 虎符卡列正式 UI 面板（外框 7 階、長按快覽、缺口徽章、列寬 14%）
/**
 * 虎符卡列正式面板的純邏輯：外框階對照表、按壓手勢判定、快覽內容、缺口徽章、列寬比例。
 */
import { TestSuite, assert } from './TestRunner';
import {
    TALLY_FRAME_TIER_IDS,
    TALLY_RAINBOW_PERIOD_SEC,
    tallyRainbowTint,
    resolveTallyFrameTier,
    tallyFrameTierRank,
    validateTallyFrameTiers,
    type TallyFrameTierRules,
} from '../assets/scripts/core/systems/TallyFrameTier';
import { buildTallyCardFaceB, tallyFrameTierOfCard, validateTallyCardTheme, type TallyCardTheme } from '../assets/scripts/core/systems/TallyCardStyle';
import {
    CARD_LONG_PRESS_SEC,
    CARD_PRESS_IDLE,
    CARD_PRESS_MOVE_THRESHOLD,
    TallyCardPressController,
    cardPressCancel,
    cardPressDown,
    cardPressHold,
    cardPressMove,
    cardPressUp,
    isCardFloating,
} from '../assets/scripts/core/systems/TallyCardPress';
import {
    buildTallyPeek,
    formatGapShort,
    formatTallyNumber,
    tallyEffectText,
    tallyShortBadgeOf,
} from '../assets/scripts/core/systems/TallyCardPeek';
import { createSortieState, type SortieState } from '../assets/scripts/core/systems/SortieDeploy';
import { describeDeployShortfall } from '../assets/scripts/core/systems/SortieDeployScripts';
import {
    TALLY_COLUMN_MIN_WIDTH,
    TALLY_COLUMN_TOP_RATIO,
    tallyCardHeightFor,
    tallyColumnStackHeight,
    tallyColumnWidth,
    tallyRarityRightInset,
    tallyShortBadgeWidth,
    TALLY_GRAIN_COST_RGBA,
} from '../assets/scripts/core/systems/TallyPanelLayout';
import { CARD_TAP_MAX_MOVE, isCardTap } from '../assets/scripts/ui/components/DeployDragDebug';
import { withTallyCardTextFallback } from '../assets/scripts/core/systems/TallyCardStyle';
import { placeTallyPeek } from '../assets/scripts/core/systems/TallyPeekLayout';
import type { DeployShortfall } from '../assets/scripts/core/systems/SortieDeployScripts';
import {
    QA_MIXED_TALLY_SPECS,
    parseQaTallyPage,
    qaMixedPageSpecIndexes,
    applyQaMixedShortfall,
    buildQaMixedTallyCards,
    parseQaTallyMode,
    qaMixedShortTroopTypes,
} from '../assets/scripts/core/systems/QaTallyFixture';

const fs = require('fs');
const path = require('path');

function readJson(rel: string): any {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
}

// 以 zh-TW 語系表當查詢（battle.deploy.* 鍵不在卡面文字預設表內，執行期走 i18n 服務）
const zhTable = readJson('assets/resources/i18n/zh-TW.json') as Record<string, string>;
const t = withTallyCardTextFallback((key, ...args) => (zhTable[key] ?? key).replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? ''));

function stateWith(patch: Partial<SortieState>): SortieState {
    return { ...createSortieState({ commandCapacity: 9000, cityTroops: 9000, food: 500 }), ...patch };
}

export function createTallyPanelUiSuite(): TestSuite {
    const suite = new TestSuite('TallyPanelUi (虎符卡列正式面板 PROG-2-10881)');
    const theme = readJson('assets/resources/ui-spec/tiger-tally-card-theme.json') as TallyCardTheme;

    // ── 外框 7 階（品階表）────────────────────────────────────────────────────
    suite.test('外框 7 階：順序白綠藍紫金紅彩，主題資料合格且每階色調不同', () => {
        assert.equals('white,green,blue,purple,gold,red,rainbow', TALLY_FRAME_TIER_IDS.join(','));
        assert.equals('', validateTallyCardTheme(theme).join('；'));
        assert.equals('白,綠,藍,紫,金,紅,彩', TALLY_FRAME_TIER_IDS.map((id) => theme.frameTiers[id].name).join(','));
        assert.equals(7, new Set(TALLY_FRAME_TIER_IDS.map((id) => theme.frameTiers[id].tint.join(','))).size);
        assert.equals(1, tallyFrameTierRank('white'));
        assert.equals(7, tallyFrameTierRank('rainbow'));
    });

    suite.test('外框階映射：R／SR／SSR／UR 依星級落在 7 階（建議映射）', () => {
        const rules = theme.frameTierRules;
        const at = (tier: 'R' | 'SR' | 'SSR' | 'UR', star: number) => resolveTallyFrameTier(rules, tier, star);
        assert.equals('white,white,green', [1, 2, 3].map((s) => at('R', s)).join(','));
        assert.equals('blue,blue,purple,purple', [1, 2, 3, 4].map((s) => at('SR', s)).join(','));
        assert.equals('gold,gold,gold,gold,gold', [1, 2, 3, 4, 5].map((s) => at('SSR', s)).join(','));
        assert.equals('red,red,red,red,rainbow', [1, 2, 3, 4, 5].map((s) => at('UR', s)).join(','));
        // 7 階都有至少一個品階＋星級會落進去（沒有死階）
        const hit = new Set<string>();
        for (const tier of ['R', 'SR', 'SSR', 'UR'] as const) for (let s = 1; s <= 5; s++) hit.add(at(tier, s));
        assert.equals(7, hit.size);
    });

    suite.test('外框階映射：星級異常（0、小數、NaN）與規則缺漏都退到安全階', () => {
        const rules = theme.frameTierRules;
        assert.equals('white', resolveTallyFrameTier(rules, 'R', 0));
        assert.equals('green', resolveTallyFrameTier(rules, 'R', 3.9));
        assert.equals('white', resolveTallyFrameTier(rules, 'R', Number.NaN));
        const empty = { R: [], SR: [], SSR: [], UR: [] } as unknown as TallyFrameTierRules;
        assert.equals('white', resolveTallyFrameTier(empty, 'UR', 5));
    });

    suite.test('外框階：卡面（品階＋持有星級）走主題規則；換規則就換結果（資料驅動）', () => {
        const face = buildTallyCardFaceB({ unitName: '陷陣營', rarity: 'legendary', cost: 185, starLevel: 5, stars: '★★★★★' });
        assert.equals('rainbow', tallyFrameTierOfCard(theme, face));
        const faceR = buildTallyCardFaceB({ unitName: '民兵', rarity: 'normal', cost: 20, starLevel: 1, stars: '★' });
        assert.equals('white', tallyFrameTierOfCard(theme, faceR));
        const swapped = { frameTierRules: { ...theme.frameTierRules, UR: [{ minStar: 1, tier: 'purple' as const }] } };
        assert.equals('purple', tallyFrameTierOfCard(swapped, face));
    });

    suite.test('外框階資料驗證：缺階、壞色碼、規則指到不存在的階、minStar 次序都會被抓到', () => {
        assert.isTrue(validateTallyFrameTiers(undefined, undefined).length > 0);
        const bad = JSON.parse(JSON.stringify(theme));
        delete bad.frameTiers.rainbow;
        bad.frameTiers.red.tint = [1, 2, 3];
        bad.frameTierRules.SR = [{ minStar: 2, tier: 'blue' }, { minStar: 1, tier: 'nope' }];
        const problems = validateTallyFrameTiers(bad.frameTiers, bad.frameTierRules).join('；');
        assert.contains(problems, '缺外框階 rainbow');
        assert.contains(problems, 'red.tint');
        assert.contains(problems, '不存在的外框階 nope');
        assert.contains(problems, 'minStar');
    });

    suite.test('尚無新框美術的階用共用框圖暫代：frame 皆為 null 或檔案存在', () => {
        for (const id of TALLY_FRAME_TIER_IDS) {
            const frame = theme.frameTiers[id].frame;
            if (frame === null) continue;
            assert.isTrue(fs.existsSync(path.join(__dirname, '..', 'assets/resources', `${frame}.png`)), `${id} 框圖缺檔 ${frame}`);
        }
        assert.isTrue(fs.existsSync(path.join(__dirname, '..', 'assets/resources', `${theme.placeholderFrame}.png`)));
    });

    // ── 按壓手勢 ──────────────────────────────────────────────────────────────
    suite.test('手勢：門檻與短按判定同一個數字（0.4s、16 畫面單位）', () => {
        assert.equals(0.4, CARD_LONG_PRESS_SEC);
        assert.equals(16, CARD_PRESS_MOVE_THRESHOLD);
        assert.equals(CARD_PRESS_MOVE_THRESHOLD, CARD_TAP_MAX_MOVE);
        assert.isTrue(isCardTap(0, 0, 16, 0));
        assert.isFalse(isCardTap(0, 0, 17, 0));
    });

    suite.test('手勢：按下未滿 0.4s 放開＝短按，不開快覽', () => {
        const s0 = cardPressDown(100, 100);
        const early = cardPressHold(s0, 0.39);
        assert.equals('pressing', early.state.phase);
        assert.equals(0, early.actions.length);
        const up = cardPressUp(early.state);
        assert.equals('tap', up.release);
        assert.equals('idle', up.state.phase);
        assert.equals(0, up.actions.length);
    });

    suite.test('手勢：按住不動滿 0.4s＝長按快覽，放開收快覽且不算短按', () => {
        const s0 = cardPressDown(100, 100);
        const held = cardPressHold(s0, 0.4);
        assert.equals('peek', held.state.phase);
        assert.equals('show-peek', held.actions.join(','));
        // 快覽期間小幅抖動（未超門檻）仍是快覽
        const jitter = cardPressMove(held.state, 108, 106);
        assert.equals('peek', jitter.state.phase);
        assert.equals(0, jitter.actions.length);
        const up = cardPressUp(jitter.state);
        assert.equals('peek-end', up.release);
        assert.equals('hide-peek', up.actions.join(','));
    });

    suite.test('手勢：移動超過門檻轉拖曳（只轉一次），之後不會再進快覽', () => {
        const s0 = cardPressDown(100, 100);
        const small = cardPressMove(s0, 110, 100);
        assert.equals('pressing', small.state.phase);
        const big = cardPressMove(s0, 120, 100);
        assert.equals('drag', big.state.phase);
        assert.equals('begin-drag', big.actions.join(','));
        const again = cardPressMove(big.state, 300, 300);
        assert.equals(0, again.actions.length);
        const late = cardPressHold(again.state, 5);
        assert.equals('drag', late.state.phase);
        assert.equals(0, late.actions.length);
        assert.equals('drag-end', cardPressUp(late.state).release);
    });

    suite.test('手勢：快覽中再移動超過門檻＝先收快覽再轉拖曳', () => {
        const held = cardPressHold(cardPressDown(0, 0), 0.5);
        const moved = cardPressMove(held.state, 0, 40);
        assert.equals('drag', moved.state.phase);
        assert.equals('hide-peek,begin-drag', moved.actions.join(','));
    });

    suite.test('手勢：中斷收快覽、idle 放開無動作、按住中卡片浮起', () => {
        const held = cardPressHold(cardPressDown(0, 0), 0.4);
        assert.equals('hide-peek', cardPressCancel(held.state).actions.join(','));
        assert.equals(0, cardPressCancel(cardPressDown(0, 0)).actions.length);
        assert.equals('none', cardPressUp(CARD_PRESS_IDLE).release);
        assert.isFalse(isCardFloating(CARD_PRESS_IDLE));
        assert.isTrue(isCardFloating(cardPressDown(0, 0)));
        assert.isTrue(isCardFloating(held.state));
        // idle 狀態下的移動與計時都不會誤觸
        assert.equals(0, cardPressMove(CARD_PRESS_IDLE, 999, 999).actions.length);
        assert.equals(0, cardPressHold(CARD_PRESS_IDLE, 9).actions.length);
    });

    // ── 快覽內容 ──────────────────────────────────────────────────────────────
    suite.test('快覽：沒有出征帳本時，投入兵力取帶虎符實扣值（依品階）、糧耗取實際扣糧，限調 1 隊', () => {
        const c = buildTallyPeek({ name: '陷陣營', unitType: 'infantry', tier: 'UR', starLevel: 5, shortfall: null, effectText: '突擊：首擊必中', pending: false }, t);
        assert.equals('陷陣營', c.title);
        assert.equals('投入兵力 1,500', c.lines[0]);
        assert.equals('糧耗 10 斛／次', c.lines[1]);
        assert.equals('全場限調遣 1 隊', c.lines[2]);
        assert.equals('突擊：首擊必中', c.lines[3]);
        assert.equals(4, c.lines.length);
    });

    suite.test('快覽：有出征帳本取實際需求；缺兵缺糧附缺口；殼戰法顯示效果待補', () => {
        const sf = describeDeployShortfall(stateWith({ poolCurrent: 100, food: 5 }), { troopType: 'infantry' });
        const c = buildTallyPeek({ name: '民兵', unitType: 'infantry', tier: 'R', starLevel: 1, shortfall: sf, effectText: '', pending: true }, t);
        assert.contains(c.lines.join('|'), '效果待補');
        assert.contains(c.lines.join('|'), `投入兵力 ${formatTallyNumber(sf.troops.need)}`);
        assert.contains(c.lines.join('|'), `缺 ${sf.troops.gap} 兵`);
        assert.contains(c.lines.join('|'), `缺 ${sf.food.gap} 糧`);
    });

    suite.test('快覽：效果文字取第一個戰法（名：說明），過長截斷、沒有就空', () => {
        assert.equals('火攻：燒敵', tallyEffectText({ abilityDetails: [{ name: '火攻', detail: '燒敵' }] }));
        assert.equals('火攻', tallyEffectText({ abilityDetails: [{ name: '火攻' }] }));
        assert.equals('衝鋒', tallyEffectText({ abilities: ['衝鋒'], desc: 'x' }));
        assert.equals('只有描述', tallyEffectText({ desc: '只有描述' }));
        assert.equals('', tallyEffectText({}));
        const long = tallyEffectText({ desc: '長'.repeat(200) });
        assert.equals(56, Array.from(long).length);
        assert.isTrue(long.endsWith('…'));
        assert.equals('1,500', formatTallyNumber(1500));
        assert.equals('0', formatTallyNumber(-3));
    });

    // ── 缺兵狀態 ──────────────────────────────────────────────────────────────
    suite.test('缺口徽章：缺兵顯示兵缺口數字，缺糧顯示糧缺口，兩者皆缺兵優先，夠付不顯示', () => {
        const troops = describeDeployShortfall(stateWith({ poolCurrent: 0 }), { troopType: 'infantry' });
        assert.equals('troops', tallyShortBadgeOf(troops, t)!.kind);
        assert.equals('缺 ' + formatGapShort(troops.troops.gap), tallyShortBadgeOf(troops, t)!.text);
        const food = describeDeployShortfall(stateWith({ food: 0 }), { troopType: 'infantry' });
        assert.equals('food', tallyShortBadgeOf(food, t)!.kind);
        assert.equals('缺 ' + String(food.food.gap), tallyShortBadgeOf(food, t)!.text);
        const both = describeDeployShortfall(stateWith({ poolCurrent: 0, food: 0 }), { troopType: 'infantry' });
        assert.equals('troops', tallyShortBadgeOf(both, t)!.kind);
        const ok = describeDeployShortfall(stateWith({}), { troopType: 'infantry' });
        assert.equals(null, tallyShortBadgeOf(ok, t));
        assert.equals(null, tallyShortBadgeOf(null, t));
    });

    suite.test('缺口徽章：數字前綴「缺」，場上已滿仍只顯示單字，膠囊寬度依文字且不小於高度', () => {
        const sf = describeDeployShortfall(stateWith({ poolCurrent: 0 }), { troopType: 'infantry' });
        sf.troops.gap = 860;
        assert.equals('缺 860', tallyShortBadgeOf(sf, t)!.text);
        assert.equals('滿', tallyShortBadgeOf({ troops: { need: 0, have: 0, gap: 0 }, food: { need: 0, have: 0, gap: 0 }, fieldFull: true, kind: 'field' }, t)!.text);
        assert.isTrue(tallyShortBadgeWidth('缺 1', 26) >= 26);
        assert.isTrue(tallyShortBadgeWidth('缺 860', 26) > tallyShortBadgeWidth('缺 1', 26));
        assert.isTrue(tallyShortBadgeWidth('缺 1.2k', 26) >= tallyShortBadgeWidth('缺 860', 26));
    });

    suite.test('缺口徽章：場上已滿用單字、大數字縮成 k', () => {
        assert.equals('滿', tallyShortBadgeOf({ troops: { need: 0, have: 0, gap: 0 }, food: { need: 0, have: 0, gap: 0 }, fieldFull: true, kind: 'field' }, t)!.text);
        assert.equals('999', formatGapShort(999));
        assert.equals('1.2k', formatGapShort(1200));
        assert.equals('1.5k', formatGapShort(1500));
        assert.equals('2k', formatGapShort(2000));
        assert.equals('0', formatGapShort(-5));
    });

    suite.test('缺口徽章：顯示時品階字右側內縮讓出徽章，不顯示回到版面預設 12', () => {
        assert.equals(12, tallyRarityRightInset(26, false, 26));
        // 徽章右緣內側 = 26 - 26/4 = 19.5，再留 4
        assert.equals(23.5, tallyRarityRightInset(26, true, 26));
        // 膠囊變寬：右側內縮隨寬度增加，品階字讓出整段膠囊
        assert.equals(53.5, tallyRarityRightInset(56, true, 26));
        const src = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/components/TigerTallyComposite.ts'), 'utf8');
        assert.contains(src, 'tallyRarityRightInset(badgeW, info !== null, SHORT_BADGE_SIZE)');
        assert.contains(src, 'g.roundRect(-badgeW / 2, -SHORT_BADGE_SIZE / 2, badgeW, SHORT_BADGE_SIZE, SHORT_BADGE_SIZE / 2)');
    });

    suite.test('糧耗字色：規格鮮黃高亮（RGBA 255,226,92），缺糧仍改紅', () => {
        assert.equals(255, TALLY_GRAIN_COST_RGBA[0]);
        assert.equals(226, TALLY_GRAIN_COST_RGBA[1]);
        assert.equals(92, TALLY_GRAIN_COST_RGBA[2]);
        const src = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/components/TigerTallyComposite.ts'), 'utf8');
        assert.contains(src, 'foodLabel.color = status.food.gap > 0 ? DEPLOY_SHORT_COLOR : GRAIN_COST_COLOR;');
    });

    suite.test('缺口徽章：卡面不再有蓋住卡名的紅色缺額帶（原始碼不含 ShortBand 節點）', () => {
        const src = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/components/TigerTallyComposite.ts'), 'utf8');
        assert.isFalse(src.includes('ShortBand${slot}'));
        assert.contains(src, 'ShortBadge${slot}');
        assert.contains(src, 'DisabledMask');
    });

    // ── 列寬與版面 ────────────────────────────────────────────────────────────
    suite.test('列寬：14% 螢幕寬、卡比例 287:142，窄視窗夾住下限', () => {
        assert.isTrue(Math.abs(tallyColumnWidth(1920) - 268.8) < 0.01);
        assert.equals(TALLY_COLUMN_MIN_WIDTH, tallyColumnWidth(607));
        assert.isTrue(Math.abs(tallyCardHeightFor(287) - 142) < 1e-9);
        assert.isTrue(Math.abs(tallyCardHeightFor(268.8) * 287 / 268.8 - 142) < 1e-9);
    });

    suite.test('版面：1920x1080 與 812x375 的卡列都在頂列之下、底排之上', () => {
        // 設計單位：fitHeight 時設計高 1080；812x375 的設計寬 = 1080*812/375
        for (const [vw, vh] of [[1920, 1080], [812, 375], [2000, 660]]) {
            const designW = 1080 * vw / vh;
            const width = tallyColumnWidth(designW);
            const top = TALLY_COLUMN_TOP_RATIO * 1080;
            const bottom = top + tallyColumnStackHeight(width);
            assert.isTrue(top >= 112, `${vw}x${vh} 卡列頂邊 ${top} 低於頂列 112`);
            // 底排輔助將領區從設計高約 800 起（簡報 §4.3）
            assert.isTrue(bottom <= 800, `${vw}x${vh} 卡列底邊 ${bottom} 壓到底排`);
        }
    });

    suite.test('版面 JSON：根節點 14% 寬、比例錨點頂邊，4 張卡高度符合 287:142', () => {
        const layout = readJson('assets/resources/ui-spec/layouts/tiger-tally-main.json');
        assert.equals('14%', layout.root.width);
        assert.equals(`${(TALLY_COLUMN_TOP_RATIO * 100).toFixed(1)}%`, layout.root.widget.top);
        assert.equals('string', typeof layout.root.widget.left);
        for (const card of layout.root.children) {
            assert.isTrue(Math.abs(card.height - tallyCardHeightFor(1920 * 0.14)) <= 1, `${card.name} 高度 ${card.height}`);
        }
    });

    // ── 長按快覽狀態機（整列控制器）與快覽定位（PROG-2-10881 審查修正）──────────
    // TestRunner 的 equals 是 !==，陣列一律用 JSON 比對
    const sameActions = (expected: unknown[], actual: unknown[]): void => assert.equals(JSON.stringify(expected), JSON.stringify(actual));

    suite.test('控制器：長按開快覽（show-peek），放開收起且不算短按', () => {
        const c = new TallyCardPressController(4);
        c.down(0, 100, 100);
        assert.equals('pressing', c.phaseOf(0));
        sameActions(['show-peek'], c.hold(0));
        assert.equals('peek', c.phaseOf(0));
        const end = c.up(0);
        assert.equals('peek-end', end.release);
        sameActions(['hide-peek'], end.actions);
        assert.equals('idle', c.phaseOf(0));
    });

    suite.test('控制器：重綁（reset）時快覽開著一定回傳 hide-peek 並歸零（不再卡在畫面上）', () => {
        const c = new TallyCardPressController(4);
        c.down(2, 0, 0);
        c.hold(2);
        assert.equals('peek', c.phaseOf(2));
        sameActions(['hide-peek'], c.reset(2));
        assert.equals('idle', c.phaseOf(2));
        // 重綁後放開：沒有任何動作，也不會誤判成快覽結束
        assert.equals('none', c.up(2).release);
    });

    suite.test('控制器：沒開快覽時重綁或整列重畫不會多送收起動作', () => {
        const c = new TallyCardPressController(4);
        c.down(1, 0, 0);
        sameActions([], c.reset(1));
        sameActions([], c.resetAll());
    });

    suite.test('控制器：整列重畫（resetAll）只送一次收起，所有卡回到 idle', () => {
        const c = new TallyCardPressController(4);
        c.down(0, 0, 0);
        c.hold(0);
        c.down(3, 0, 0);
        sameActions(['hide-peek'], c.resetAll());
        for (let i = 0; i < 4; i++) assert.equals('idle', c.phaseOf(i));
    });

    suite.test('控制器：快覽中移動超過門檻＝先收快覽再轉拖曳，之後不再進快覽', () => {
        const c = new TallyCardPressController(4);
        c.down(0, 0, 0);
        c.hold(0);
        sameActions(['hide-peek', 'begin-drag'], c.move(0, CARD_PRESS_MOVE_THRESHOLD + 5, 0));
        assert.equals('drag', c.phaseOf(0));
        sameActions([], c.hold(0));
        assert.equals('drag-end', c.up(0).release);
    });

    suite.test('控制器：按住未滿 0.4s 小幅移動＝仍是短按，不開快覽', () => {
        const c = new TallyCardPressController(4);
        c.down(0, 10, 10);
        sameActions([], c.move(0, 12, 12));
        assert.equals('tap', c.up(0).release);
    });

    suite.test('控制器：觸控被中斷時快覽收起；銷毀（dispose）時快覽收起且全部歸零', () => {
        const c = new TallyCardPressController(4);
        c.down(0, 0, 0);
        c.hold(0);
        sameActions(['hide-peek'], c.cancel(0));
        c.down(1, 0, 0);
        c.hold(1);
        sameActions(['hide-peek'], c.dispose());
        for (let i = 0; i < 4; i++) assert.equals('idle', c.phaseOf(i));
    });

    suite.test('快覽定位：右邊放得下貼卡片右緣外，不翻面', () => {
        const p = placeTallyPeek({ cardLeft: 100, cardRight: 300, cardCenterY: 500, panelWidth: 260, panelHeight: 150, gap: 8, bounds: { minX: 0, maxX: 1920, minY: 0, maxY: 1080 } });
        assert.equals(308, p.x);
        assert.equals(500, p.y);
        assert.isFalse(p.flipped);
    });

    suite.test('快覽定位：右邊放不下改貼卡片左緣外（翻面）', () => {
        const p = placeTallyPeek({ cardLeft: 1500, cardRight: 1700, cardCenterY: 500, panelWidth: 260, panelHeight: 150, gap: 8, bounds: { minX: 0, maxX: 1920, minY: 0, maxY: 1080 } });
        assert.isTrue(p.flipped);
        assert.equals(1500 - 8 - 260, p.x);
    });

    suite.test('快覽定位：812x375 的設計寬（約 2338）時，快覽不被螢幕邊緣裁切', () => {
        const designW = 1080 * 812 / 375;
        const bounds = { minX: 0, maxX: designW, minY: 0, maxY: 1080 };
        const w = 268.8 * 1.3;
        // 卡貼最右緣：右邊放不下、左邊放得下 → 翻到左側，右緣不超出
        const right = placeTallyPeek({ cardLeft: designW - 300, cardRight: designW - 20, cardCenterY: 500, panelWidth: w, panelHeight: 150, gap: 8, bounds });
        assert.isTrue(right.flipped);
        assert.isTrue(right.x >= 0 && right.x + w <= designW + 1e-9);
        // 卡很寬、兩側都放不下 → 夾在可視範圍內
        const wide = placeTallyPeek({ cardLeft: 100, cardRight: designW - 100, cardCenterY: 500, panelWidth: w, panelHeight: 150, gap: 8, bounds });
        assert.isTrue(wide.x >= 0 && wide.x + w <= designW + 1e-9);
    });

    suite.test('快覽定位：垂直方向夾進可視範圍（卡在底列時快覽不掉出螢幕下緣）', () => {
        const p = placeTallyPeek({ cardLeft: 100, cardRight: 300, cardCenterY: 5, panelWidth: 260, panelHeight: 150, gap: 8, bounds: { minX: 0, maxX: 1920, minY: 0, maxY: 1080 } });
        assert.equals(75, p.y);
    });

    suite.test('快覽定位：卡片右緣（已乘父層縮放）變大時，快覽位置跟著右移', () => {
        const bounds = { minX: -1000, maxX: 1000, minY: -1000, maxY: 1000 };
        const base = placeTallyPeek({ cardLeft: 0, cardRight: 287, cardCenterY: 0, panelWidth: 100, panelHeight: 50, gap: 8, bounds });
        const enlarged = placeTallyPeek({ cardLeft: 0, cardRight: 287 * 1.2, cardCenterY: 0, panelWidth: 100, panelHeight: 50, gap: 8, bounds });
        assert.equals(287 + 8, base.x);
        assert.isTrue(Math.abs(enlarged.x - (287 * 1.2 + 8)) < 1e-9);
    });

    suite.test('元件接線：整列重畫先收快覽、快覽位置走 placeTallyPeek（原始碼鎖住）', () => {
        const src = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/components/TigerTallyComposite.ts'), 'utf8');
        assert.contains(src, 'this._resetPressAll();');
        assert.contains(src, 'placeTallyPeek({');
        assert.contains(src, '_visibleBoundsInSelf()');
        assert.isFalse(src.includes('_pressStates'));
    });

    suite.test('QA 驗收資料：七階各一張，映射到 7 個不同外框階且與規格一致（PROG-2-10881）', () => {
        const theme = readJson('assets/resources/ui-spec/tiger-tally-card-theme.json') as TallyCardTheme;
        const cards = buildQaMixedTallyCards();
        assert.equals(7, cards.length);
        const tiers = cards.map((card) => resolveTallyFrameTier(theme.frameTierRules, card.quality, card.stars ?? 1));
        assert.equals(7, new Set(tiers).size);
        assert.equals(7, TALLY_FRAME_TIER_IDS.filter((id) => tiers.includes(id)).length);
        QA_MIXED_TALLY_SPECS.forEach((spec, i) => assert.equals(spec.frameTier, tiers[i]));
        assert.equals(7, new Set(cards.map((card) => card.uid)).size);
    });

    suite.test('QA mixed 輪播：兩頁各 4 格、合起來涵蓋七階，兵種逐格對齊手牌（PROG-2-11007）', () => {
        const theme = readJson('assets/resources/ui-spec/tiger-tally-card-theme.json') as TallyCardTheme;
        const hand = ['cavalry', 'infantry', 'shield', 'archer'];
        const seen = new Set<string>();
        for (const page of [0, 1]) {
            const cards = buildQaMixedTallyCards(hand, page);
            assert.equals(4, cards.length);
            assert.equals(hand.join(','), cards.map((c) => c.troopType).join(','));
            for (const c of cards) seen.add(resolveTallyFrameTier(theme.frameTierRules, c.quality, c.stars ?? 1));
        }
        assert.equals(TALLY_FRAME_TIER_IDS.join(','), TALLY_FRAME_TIER_IDS.filter((id) => seen.has(id)).join(','));
        assert.equals(JSON.stringify([3, 4, 5, 6]), JSON.stringify(qaMixedPageSpecIndexes(1)));
        assert.equals(JSON.stringify([0, 1, 2, 3]), JSON.stringify(qaMixedPageSpecIndexes(2)));
        assert.equals(7, buildQaMixedTallyCards().length);
        assert.equals(1, parseQaTallyPage('?qaTallyPage=1'));
        assert.equals(0, parseQaTallyPage('?qaTallyPage=9'));
        assert.equals(0, parseQaTallyPage(null));
    });

    suite.test('彩階描邊：色相隨時間循環、週期一圈、光暈錯開、非法輸入不炸（PROG-2-11007）', () => {
        const a = tallyRainbowTint(0);
        assert.equals(255, a[3]);
        assert.equals(a.join(','), tallyRainbowTint(TALLY_RAINBOW_PERIOD_SEC).join(','));
        assert.isTrue(a.join(',') !== tallyRainbowTint(1).join(','));
        assert.isTrue(a.join(',') !== tallyRainbowTint(0, 0.5).join(','));
        const seen = new Set<string>();
        for (let t = 0; t < TALLY_RAINBOW_PERIOD_SEC; t += 0.125) {
            const c = tallyRainbowTint(t);
            assert.isTrue(c.every((n) => n >= 0 && n <= 255 && Number.isInteger(n)));
            seen.add(c.join(','));
        }
        assert.isTrue(seen.size >= 24);
        assert.equals(a.join(','), tallyRainbowTint(Number.NaN).join(','));
        assert.isTrue(tallyRainbowTint(-1).every((n) => n >= 0 && n <= 255));
    });

    suite.test('QA 驗收資料：qaTally 參數解析（mixed／basic／off）', () => {
        assert.equals('mixed', parseQaTallyMode('?qaBattle=1&qaTally=mixed'));
        assert.equals('basic', parseQaTallyMode('?qaBattle=1&qaTally=1'));
        assert.equals('basic', parseQaTallyMode('?qaTally=true'));
        assert.equals('off', parseQaTallyMode('?qaBattle=1'));
        assert.equals('off', parseQaTallyMode('?qaTally=whatever'));
        assert.equals('off', parseQaTallyMode(null));
    });

    suite.test('QA 缺兵覆寫：只在 mixed 模式生效，取手牌前兩個不同兵種，出陣判定不動', () => {
        assert.equals(JSON.stringify(['cavalry', 'infantry']), JSON.stringify(qaMixedShortTroopTypes(['cavalry', 'cavalry', 'infantry', 'shield'])));
        assert.equals(JSON.stringify(['shield']), JSON.stringify(qaMixedShortTroopTypes(['shield', 'shield'])));
        const base: Record<string, DeployShortfall> = { cavalry: { troops: { need: 1, have: 1, gap: 0 }, food: { need: 0, have: 0, gap: 0 }, fieldFull: false, kind: 'ok' } };
        assert.equals(base.cavalry, applyQaMixedShortfall('off', base, ['cavalry', 'infantry']).cavalry);
        const out = applyQaMixedShortfall('mixed', base, ['cavalry', 'infantry', 'shield']);
        assert.equals('troops', out.cavalry.kind);
        assert.equals('troops', out.infantry.kind);
        assert.equals(undefined, out.shield);
        assert.isTrue(out.cavalry.troops.gap > 0);
    });

    suite.test('元件接線：快覽顯示時收起常駐缺兵提示、放開恢復（原始碼鎖住）', () => {
        const tally = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/components/TigerTallyComposite.ts'), 'utf8');
        assert.contains(tally, 'setNeedDeployHintPeekSuppressed(true);');
        assert.contains(tally, 'setNeedDeployHintPeekSuppressed(false);');
        const hint = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/components/NeedDeployHintComposite.ts'), 'utf8');
        assert.contains(hint, 'if (this._peekSuppressed || infoWindowCovers) return false;');
        assert.equals(2, hint.split(/this\.node\.active = (?:this\._visible && )?this\._mayShow\(\);/).length - 1, '兩個顯示入口都要經過 _mayShow');
        const info = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/components/UnitInfoComposite.ts'), 'utf8');
        assert.contains(info, 'setNeedDeployHintInfoCovered(true);');
        assert.contains(info, 'setNeedDeployHintInfoCovered(false);');
    });

    suite.test('i18n：快覽與徽章新增文案四語系皆有', () => {
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = readJson(`assets/resources/i18n/${loc}.json`);
            for (const key of ['ui.tally.peek.troops', 'ui.tally.peek.food', 'ui.tally.peek.limit', 'ui.tally.badge.field']) {
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${loc} 缺 ${key}`);
            }
        }
    });

    return suite;
}
