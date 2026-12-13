/**
 * AcademyKnowledgeShopView — 學識點商店（買戰法、升學堂）畫面元件
 *
 * 涵蓋：價格與折扣價走 purchaseTacticWithKnowledge／季折扣（學堂等級）、買不了的原因
 * （奧義、已學會、點數不足、單季上限、學堂滿級）、點選只回呼 onBuy／onUpgrade 且不改帳本、
 * 分頁、版面節點與 skin 槽齊全、四語系語系鍵齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    KNOWLEDGE_SHOP_FACILITY_ID,
    KNOWLEDGE_SHOP_FALLBACK_ZH_TW,
    KNOWLEDGE_SHOP_ROW_SLOTS,
    academyKnowledgeShopView,
    buildKnowledgeShopModel,
    dispatchKnowledgeShopTap,
    type KnowledgeShopHandlers,
    type KnowledgeShopViewModel,
} from '../assets/scripts/ui/core/AcademyKnowledgeShopView';
import {
    facilityUpgradePrice,
    purchaseTacticWithKnowledge,
    type AcademyKnowledgeLedger,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { seasonDiscountPctOf } from '../assets/scripts/core/systems/nurture/AcademyFacilityBonus';

const ROOT = path.resolve(__dirname, '..');
const SPEC = path.join(ROOT, 'assets/resources/ui-spec');
const I18N = path.join(ROOT, 'assets/resources/i18n');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

interface LayoutNode {
    name?: string;
    id?: string;
    skinSlot?: string;
    styleSlot?: string;
    children?: LayoutNode[];
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function allNodes(): LayoutNode[] {
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => {
        out.push(n);
        for (const c of n.children ?? []) walk(c);
    };
    walk(readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-knowledge-shop-main.json')).root);
    return out;
}

const identity = (key: string): string => key;
const ledgerOf = (balance: number): AcademyKnowledgeLedger => ({ balance, earned: balance, spent: 0, entries: [] });

const SECRET = 'tactic-tpl-cao-cao-ult-control';

const vm = (patch: Partial<KnowledgeShopViewModel> = {}): KnowledgeShopViewModel => ({
    tab: 'tactic',
    page: 0,
    ledger: ledgerOf(100),
    facilityLevel: 4,
    tactics: [
        { id: 'tactic-spear-phalanx', tier: 'small' },
        { id: 'tactic-fire-scheme', tier: 'medium' },
        { id: 'tactic-battle-roar', tier: 'large' },
    ],
    purchasesThisSeason: 0,
    spentThisSeason: 0,
    ...patch,
});

export function createAcademyKnowledgeShopViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyKnowledgeShopView (學識點商店)');

    suite.test('價格與折扣價：學堂 4 級季折扣 9%，原價 15／30、折後 14／27，與 purchaseTacticWithKnowledge 實扣一致', () => {
        const model = buildKnowledgeShopModel(vm());
        assert.equals(9, model.seasonDiscountPct, '季折扣來自學堂等級');
        assert.equals(9, seasonDiscountPctOf(4), '對照共用查表');
        const [small, medium] = model.rows;
        assert.equals(15, small.originalPrice, '小檔原價');
        assert.equals(14, small.price, '小檔折後');
        assert.equals(30, medium.originalPrice, '中檔原價');
        assert.equals(27, medium.price, '中檔折後');
        const paid = purchaseTacticWithKnowledge(ledgerOf(100), 'tactic-spear-phalanx', 'small', {
            purchasesThisSeason: 0, spentThisSeason: 0, seasonDiscountPct: 9,
        });
        assert.isTrue(paid.ok, '實扣可成交');
        assert.equals(paid.price, small.price, '預覽價＝實扣價');
        assert.equals('none', small.reason, '可買');
        assert.isTrue(small.canAct, '可點');
    });

    suite.test('學堂 0～1 級沒有折扣：不顯示原價欄', () => {
        const model = buildKnowledgeShopModel(vm({ facilityLevel: 1 }));
        assert.equals(0, model.seasonDiscountPct, '無折扣');
        assert.equals(model.rows[0].originalPrice, model.rows[0].price, '原價＝現價');
        const view = academyKnowledgeShopView(vm({ facilityLevel: 1 }), identity);
        assert.isFalse(view.actives.shopRowOrig0, '原價欄隱藏');
        const discounted = academyKnowledgeShopView(vm(), identity);
        assert.isTrue(discounted.actives.shopRowOrig0, '有折扣才顯示原價欄');
    });

    suite.test('同季買得越多越貴：累計計價走 purchaseTacticWithKnowledge', () => {
        const model = buildKnowledgeShopModel(vm({ purchasesThisSeason: 2 }));
        const paid = purchaseTacticWithKnowledge(ledgerOf(100), 'tactic-spear-phalanx', 'small', {
            purchasesThisSeason: 2, spentThisSeason: 0, seasonDiscountPct: 9,
        });
        assert.equals(paid.price, model.rows[0].price, '折後價');
        const base = purchaseTacticWithKnowledge(ledgerOf(100), 'tactic-spear-phalanx', 'small', {
            purchasesThisSeason: 2, spentThisSeason: 0, seasonDiscountPct: 0,
        });
        assert.equals(base.price, model.rows[0].originalPrice, '原價');
    });

    suite.test('買不了的原因：奧義、已學會、點數不足、單季上限', () => {
        const model = buildKnowledgeShopModel(vm({
            ledger: ledgerOf(20),
            tactics: [
                { id: SECRET, tier: 'medium' },
                { id: 'tactic-archer-volley', tier: 'small' },
                { id: 'tactic-fire-scheme', tier: 'medium' },
                { id: 'tactic-battle-roar', tier: 'large' },
            ],
            learnedIds: ['tactic-archer-volley', SECRET],
        }));
        const reasons = model.rows.map((r) => r.reason);
        assert.equals('secret', reasons[0], '奧義優先於已學會');
        assert.equals('learned', reasons[1], '已學會');
        assert.equals('insufficient', reasons[2], '點數不足');
        assert.equals(27 - 20, model.rows[2].shortBy, '還差點數');
        assert.equals('season-cap', reasons[3], '單季上限');
        for (const row of model.rows) assert.isFalse(row.canAct, `${row.id} 不可點`);
        const view = academyKnowledgeShopView(vm({ ledger: ledgerOf(20), tactics: [{ id: SECRET, tier: 'medium' }], learnedIds: [] }), identity);
        assert.isTrue(view.texts.shopRowReason0.indexOf('奧義') >= 0, '奧義原因文字');
        assert.isFalse(view.enabled.shopRowAct0, '按鈕停用');
    });

    suite.test('奧義與已學會的列不顯示價格', () => {
        const view = academyKnowledgeShopView(vm({ tactics: [{ id: SECRET, tier: 'medium' }, { id: 'x-learned', tier: 'small' }], learnedIds: ['x-learned'] }), identity);
        assert.equals('', view.texts.shopRowPrice0, '奧義無價');
        assert.equals('', view.texts.shopRowPrice1, '已學會無價');
        assert.isFalse(view.actives.shopRowOrig0, '奧義無原價');
    });

    suite.test('點選可買列只回呼 onBuy，帶戰法與預覽價；不改傳入帳本', () => {
        const input = vm();
        const frozen = JSON.stringify(input);
        const calls: string[] = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: (p) => calls.push(`buy:${p.tacticId}:${p.price}:${p.tier}`),
            onUpgrade: () => calls.push('upgrade'),
        };
        assert.isTrue(dispatchKnowledgeShopTap('shopRowAct1', input, handlers), '有處理');
        assert.equals('buy:tactic-fire-scheme:27:medium', calls.join('|'), '只回呼 onBuy');
        assert.equals(frozen, JSON.stringify(input), '輸入不變');
    });

    suite.test('點選不可買列或空格：不回呼', () => {
        const calls: string[] = [];
        const handlers: KnowledgeShopHandlers = { onBuy: () => calls.push('buy'), onUpgrade: () => calls.push('up') };
        const poor = vm({ ledger: ledgerOf(1) });
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', poor, handlers), '點數不足');
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct5', vm(), handlers), '空格');
        assert.isFalse(dispatchKnowledgeShopTap('unknownNode', vm(), handlers), '不認得的節點');
        assert.equals(0, calls.length, '無回呼');
    });

    suite.test('升學堂頁：價格走 facilityUpgradePrice，升級後季折扣走 seasonDiscountPctOf', () => {
        const model = buildKnowledgeShopModel(vm({ tab: 'facility', facilityLevel: 2, ledger: ledgerOf(30) }));
        assert.lengthEquals(1, model.rows, '只有一列學堂');
        const row = model.rows[0];
        assert.equals(KNOWLEDGE_SHOP_FACILITY_ID, row.id, '學堂 id');
        assert.equals(facilityUpgradePrice(3), row.price, '升 3 級價格');
        assert.equals('none', row.reason, '點數夠');
        assert.equals(seasonDiscountPctOf(3), row.nextDiscountPct, '升級後季折扣');
        const view = academyKnowledgeShopView(vm({ tab: 'facility', facilityLevel: 2, ledger: ledgerOf(30) }), identity);
        assert.isTrue(view.actives.shopRow0, '第一列顯示');
        assert.isFalse(view.actives.shopRow1, '其餘隱藏');
        assert.isTrue(view.texts.shopRowName0.indexOf('2') >= 0, '名稱帶目前等級');
    });

    suite.test('升學堂頁：點選只回呼 onUpgrade；點數不足與滿級不回呼並顯示原因', () => {
        const calls: string[] = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: () => calls.push('buy'),
            onUpgrade: (p) => calls.push(`up:${p.facilityId}:${p.fromLevel}>${p.toLevel}:${p.price}`),
        };
        const rich = vm({ tab: 'facility', facilityLevel: 2, ledger: ledgerOf(30) });
        assert.isTrue(dispatchKnowledgeShopTap('shopRowAct0', rich, handlers), '可升');
        assert.equals(`up:${KNOWLEDGE_SHOP_FACILITY_ID}:2>3:${facilityUpgradePrice(3)}`, calls.join('|'), '只回呼 onUpgrade');

        const poor = vm({ tab: 'facility', facilityLevel: 2, ledger: ledgerOf(1) });
        assert.equals('insufficient', buildKnowledgeShopModel(poor).rows[0].reason, '點數不足');
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', poor, handlers), '不足不回呼');

        const maxed = vm({ tab: 'facility', facilityLevel: 5, ledger: ledgerOf(999) });
        const maxedRow = buildKnowledgeShopModel(maxed).rows[0];
        assert.equals('max-level', maxedRow.reason, '滿級');
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', maxed, handlers), '滿級不回呼');
        assert.equals(1, calls.length, '只有第一次回呼');
    });

    suite.test('頁籤與翻頁、關閉：只回呼畫面狀態，不碰引擎', () => {
        const calls: string[] = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: () => calls.push('buy'),
            onUpgrade: () => calls.push('up'),
            onTab: (tab) => calls.push(`tab:${tab}`),
            onPage: (page) => calls.push(`page:${page}`),
            onClose: () => calls.push('close'),
        };
        const many = vm({
            page: 1,
            tactics: Array.from({ length: 8 }, (_v, i) => ({ id: `t${i}`, tier: 'small' as const })),
        });
        assert.isTrue(dispatchKnowledgeShopTap('shopTabFacility', many, handlers), '切升學堂');
        assert.isTrue(dispatchKnowledgeShopTap('shopPagePrev', many, handlers), '上一頁');
        assert.isFalse(dispatchKnowledgeShopTap('shopPageNext', many, handlers), '最後一頁不能再翻');
        assert.isTrue(dispatchKnowledgeShopTap('shopClose', many, handlers), '關閉');
        assert.equals('tab:facility|page:0|close', calls.join('|'), '回呼順序');
    });

    suite.test('分頁：每頁固定格數，超出者排下一頁，空格隱藏', () => {
        const tactics = Array.from({ length: KNOWLEDGE_SHOP_ROW_SLOTS + 2 }, (_v, i) => ({ id: `t${i}`, tier: 'small' as const }));
        const first = academyKnowledgeShopView(vm({ tactics }), identity);
        assert.isTrue(first.actives[`shopRow${KNOWLEDGE_SHOP_ROW_SLOTS - 1}`], '第一頁滿格');
        assert.isTrue(first.enabled.shopPageNext, '可翻下一頁');
        assert.isFalse(first.enabled.shopPagePrev, '第一頁不能往前');
        const second = academyKnowledgeShopView(vm({ tactics, page: 1 }), identity);
        assert.isTrue(second.actives.shopRow1, '第二頁有 2 列');
        assert.isFalse(second.actives.shopRow2, '其餘隱藏');
        assert.equals(`t${KNOWLEDGE_SHOP_ROW_SLOTS}`, buildKnowledgeShopModel(vm({ tactics, page: 1 })).rows[0].id, '第二頁起點');
        const clamped = buildKnowledgeShopModel(vm({ tactics, page: 99 }));
        assert.equals(1, clamped.page, '頁碼夾在範圍內');
    });

    suite.test('沒有可買戰法時顯示空狀態；頁籤亮起對應一頁', () => {
        const empty = academyKnowledgeShopView(vm({ tactics: [] }), identity);
        assert.isTrue(empty.actives.shopEmpty, '空狀態');
        assert.isTrue(empty.actives.shopTabTacticOn, '買戰法頁籤亮');
        assert.isFalse(empty.actives.shopTabFacilityOn, '升學堂頁籤不亮');
        const fac = academyKnowledgeShopView(vm({ tab: 'facility' }), identity);
        assert.isFalse(fac.actives.shopEmpty, '升學堂頁不顯示空狀態');
        assert.isTrue(fac.actives.shopTabFacilityOn, '升學堂頁籤亮');
    });

    suite.test('頂部資訊：餘額、季折扣、本季已花', () => {
        const view = academyKnowledgeShopView(vm({ spentThisSeason: 14 }), identity);
        assert.isTrue(view.texts.shopBalance.indexOf('100') >= 0, '餘額');
        assert.isTrue(view.texts.shopSeasonDiscount.indexOf('9') >= 0, '季折扣');
        assert.isTrue(view.texts.shopSeasonSpent.indexOf('14') >= 0, '本季已花');
    });

    suite.test('元件不 import 引擎與 GameSession，也不自己寫價格公式', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/core/AcademyKnowledgeShopView.ts'), 'utf8');
        for (const banned of ['AcademyTrainingEngine', 'GameSession', 'GameAcademySaveStore', 'cumulativeLearnPrice', 'applySeasonDiscount', 'discountedPrice']) {
            assert.isFalse(src.indexOf(banned) >= 0, `不應出現 ${banned}`);
        }
    });

    suite.test('View 產生的每個 key 都是版面的節點 id', () => {
        const ids = new Set(allNodes().map((n) => n.id).filter(Boolean));
        const many = vm({
            ledger: ledgerOf(20),
            tactics: [
                { id: SECRET, tier: 'medium' },
                { id: 'tactic-fire-scheme', tier: 'medium' },
                { id: 'tactic-spear-phalanx', tier: 'small' },
            ],
        });
        for (const v of [many, vm({ tab: 'facility' }), vm({ tab: 'spend' }), vm({ tactics: [] })]) {
            const view = academyKnowledgeShopView(v, identity);
            for (const bag of [view.texts, view.actives, view.enabled, view.fills ?? {}]) {
                for (const key of Object.keys(bag)) assert.isTrue(ids.has(key), `版面缺節點 ${key}`);
            }
        }
    });

    suite.test('版面每一格都有名稱／價格／原價／原因／按鈕節點，skin 槽齊全，screen 指向版面', () => {
        const ids = new Set(allNodes().map((n) => n.id).filter(Boolean));
        for (let i = 0; i < KNOWLEDGE_SHOP_ROW_SLOTS; i++) {
            for (const key of ['shopRow', 'shopRowName', 'shopRowPrice', 'shopRowOrig', 'shopRowReason', 'shopRowAct', 'shopRowActLabel']) {
                assert.isTrue(ids.has(`${key}${i}`), `缺節點 ${key}${i}`);
            }
        }
        const slots = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC, 'skins/academy-knowledge-shop-default.json')).slots;
        for (const n of allNodes()) {
            for (const slot of [n.skinSlot, n.styleSlot]) {
                if (slot) assert.isTrue(slots[slot] !== undefined, `skin 缺 ${slot}`);
            }
        }
        const screen = readJson<{ layout: string; skin: string }>(path.join(SPEC, 'screens/academy-knowledge-shop-screen.json'));
        assert.equals('academy-knowledge-shop-main', screen.layout, 'screen→layout');
        assert.equals('academy-knowledge-shop-default', screen.skin, 'screen→skin');
    });

    suite.test('四語系都有商店語系鍵，鍵集合一致，zh-TW 與程式後備字相同，文案不含「AI」「系統」', () => {
        const keys = Object.keys(KNOWLEDGE_SHOP_FALLBACK_ZH_TW).sort();
        assert.greaterOrEqual(20, keys.length, '鍵數');
        for (const locale of LOCALES) {
            const part = readJson<Record<string, string>>(path.join(I18N, 'parts', `ACADSHOP.${locale}.json`));
            assert.equals(keys.join(','), Object.keys(part).sort().join(','), `${locale} 鍵集合`);
            for (const key of keys) {
                assert.isTrue(typeof part[key] === 'string' && part[key].length > 0, `${locale} ${key} 有字`);
                assert.isFalse(/AI|系統|系统|システム/.test(part[key]), `${locale} ${key} 不含禁字`);
            }
        }
        const zh = readJson<Record<string, string>>(path.join(I18N, 'parts', 'ACADSHOP.zh-TW.json'));
        for (const key of keys) assert.equals(KNOWLEDGE_SHOP_FALLBACK_ZH_TW[key], zh[key], `zh-TW ${key}`);
        const index = readJson<{ parts: string[] }>(path.join(I18N, 'parts', 'index.json'));
        assert.isTrue(index.parts.indexOf('ACADSHOP') >= 0, 'parts/index.json 已登記');
    });

    suite.test('奧義文案寫「只能透過事件取得」，按鈕停用，點了也不回呼', () => {
        const secretVm = vm({ tactics: [{ id: SECRET, tier: 'medium' }] });
        const view = academyKnowledgeShopView(secretVm, identity);
        assert.equals('奧義只能透過事件取得', view.texts.shopRowReason0, '奧義原因文字');
        assert.isFalse(view.enabled.shopRowAct0, '奧義按鈕停用');
        const calls: string[] = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: () => calls.push('buy'),
            onUpgrade: () => calls.push('up'),
            onPendingReplace: () => calls.push('pending'),
        };
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', secretVm, handlers), '奧義不可買');
        assert.equals(0, calls.length, '無回呼');
    });

    suite.test('戰法格滿：可買列仍可點，改發 onPendingReplace（候選＋已學戰法），不發 onBuy、不改輸入', () => {
        const full = vm({ learnedIds: ['learned-a', 'learned-b', 'learned-c'] });
        const row = buildKnowledgeShopModel(full).rows[0];
        assert.isTrue(row.needsReplace, '格滿需替換');
        assert.isTrue(row.canAct, '仍可點');
        const view = academyKnowledgeShopView(full, identity);
        assert.equals('戰法格已滿，點下去選要替換哪一招', view.texts.shopRowReason0, '替換提示');
        const frozen = JSON.stringify(full);
        const seen: string[] = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: () => seen.push('buy'),
            onUpgrade: () => seen.push('up'),
            onPendingReplace: (p) => seen.push(`pending:${p.candidateId}:${p.currentTactics.join(',')}`),
        };
        assert.isTrue(dispatchKnowledgeShopTap('shopRowAct0', full, handlers), '有處理');
        assert.equals('pending:tactic-spear-phalanx:learned-a,learned-b,learned-c', seen.join('|'), '只發 pendingReplace');
        assert.equals(frozen, JSON.stringify(full), '輸入不變');
        const noReplaceHandler: KnowledgeShopHandlers = { onBuy: () => seen.push('buy'), onUpgrade: () => seen.push('up') };
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', full, noReplaceHandler), '沒接替換事件就不動作');
    });

    suite.test('戰法格未滿：照常發 onBuy，不發 onPendingReplace', () => {
        const seen: string[] = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: (p) => seen.push(`buy:${p.tacticId}`),
            onUpgrade: () => seen.push('up'),
            onPendingReplace: () => seen.push('pending'),
        };
        assert.isFalse(buildKnowledgeShopModel(vm({ learnedIds: ['learned-a', 'learned-b'] })).rows[0].needsReplace, '未滿');
        assert.isTrue(dispatchKnowledgeShopTap('shopRowAct0', vm({ learnedIds: ['learned-a', 'learned-b'] }), handlers), '有處理');
        assert.equals('buy:tactic-spear-phalanx', seen.join('|'), '只發 onBuy');
    });

    suite.test('花用明細分頁：列出買戰法的花用紀錄，只讀、按鈕停用；沒有紀錄顯示空狀態', () => {
        const spent = purchaseTacticWithKnowledge(ledgerOf(100), 'tactic-spear-phalanx', 'small', {
            purchasesThisSeason: 0, spentThisSeason: 0, seasonDiscountPct: 9,
        });
        assert.isTrue(spent.ok, '先買一筆');
        const ledger = spent.ledger;
        const view = academyKnowledgeShopView(vm({ tab: 'spend', ledger }), identity);
        assert.isTrue(view.actives.shopTabSpendOn, '明細頁籤亮');
        assert.isFalse(view.actives.shopTabTacticOn, '買戰法頁籤不亮');
        assert.isTrue(view.actives.shopRow0, '第一列有資料');
        assert.isFalse(view.actives.shopRow1, '其餘隱藏');
        assert.equals('-14 點', view.texts.shopRowPrice0, '花用金額');
        assert.equals(`花用後餘額 ${ledger.balance} 點`, view.texts.shopRowNote0, '花用後餘額');
        assert.isFalse(view.enabled.shopRowAct0, '明細列不能按');

        const calls: string[] = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: () => calls.push('buy'),
            onUpgrade: () => calls.push('up'),
            onTab: (tab) => calls.push(`tab:${tab}`),
        };
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', vm({ tab: 'spend', ledger }), handlers), '明細列不回呼');
        assert.isTrue(dispatchKnowledgeShopTap('shopTabSpend', vm({ ledger }), handlers), '可切到明細頁籤');
        assert.equals('tab:spend', calls.join('|'), '只回呼頁籤');

        const empty = academyKnowledgeShopView(vm({ tab: 'spend' }), identity);
        assert.isTrue(empty.actives.shopEmpty, '空狀態');
        assert.equals('還沒有花用紀錄', empty.texts.shopEmpty, '空狀態文字');
    });

    suite.test('邊界：點數剛好等於折後價可買；少 1 點就買不了並顯示差額', () => {
        // 學堂 4 級折扣 9%，小檔折後 14
        const exact = buildKnowledgeShopModel(vm({ ledger: ledgerOf(14), tactics: [{ id: 'tactic-spear-phalanx', tier: 'small' }] }));
        assert.equals('none', exact.rows[0].reason, '剛好夠');
        assert.equals(0, exact.rows[0].shortBy, '不欠點');
        assert.isTrue(exact.rows[0].canAct, '可點');

        const short = buildKnowledgeShopModel(vm({ ledger: ledgerOf(13), tactics: [{ id: 'tactic-spear-phalanx', tier: 'small' }] }));
        assert.equals('insufficient', short.rows[0].reason, '差 1 點');
        assert.equals(1, short.rows[0].shortBy, '還差 1 點');
        assert.isFalse(short.rows[0].canAct, '不可點');

        const calls: number[] = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: (p) => calls.push(p.price),
            onUpgrade: () => calls.push(-1),
        };
        assert.isTrue(dispatchKnowledgeShopTap('shopRowAct0', vm({ ledger: ledgerOf(14), tactics: [{ id: 'tactic-spear-phalanx', tier: 'small' }] }), handlers), '剛好夠可買');
        assert.equals('14', calls.join(','), '實付 14 點');
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', vm({ ledger: ledgerOf(13), tactics: [{ id: 'tactic-spear-phalanx', tier: 'small' }] }), handlers), '少 1 點不買');
        assert.equals(1, calls.length, '只有剛好夠的那次回呼');
    });

    suite.test('邊界：全部買不起（餘額 0）時每列都不可點，逐列顯示差額，點了都不回呼', () => {
        const broke = vm({ ledger: ledgerOf(0), tactics: [{ id: 'tactic-spear-phalanx', tier: 'small' }, { id: 'tactic-fire-scheme', tier: 'medium' }] });
        const model = buildKnowledgeShopModel(broke);
        assert.equals('insufficient', model.rows[0].reason, '小檔買不起');
        assert.equals('insufficient', model.rows[1].reason, '中檔買不起');
        assert.equals(14, model.rows[0].shortBy, '小檔還差 14');
        assert.equals(27, model.rows[1].shortBy, '中檔還差 27');
        const view = academyKnowledgeShopView(broke, identity);
        assert.equals('點數不足，還差 14 點', view.texts.shopRowReason0, '第一列原因');
        assert.isFalse(view.enabled.shopRowAct0, '第一列按鈕停用');
        assert.isFalse(view.enabled.shopRowAct1, '第二列按鈕停用');
        const calls: string[] = [];
        const handlers: KnowledgeShopHandlers = { onBuy: () => calls.push('buy'), onUpgrade: () => calls.push('up') };
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', broke, handlers), '小檔不回呼');
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct1', broke, handlers), '中檔不回呼');
        assert.equals(0, calls.length, '全部買不起時沒有任何回呼');
    });

    suite.test('邊界：沒有任何戰法（空清單）時不產生列、翻頁與點選都無效', () => {
        const none = vm({ tactics: [] });
        const model = buildKnowledgeShopModel(none);
        assert.equals(0, model.totalRows, '0 列');
        assert.equals(1, model.pageCount, '仍算一頁');
        assert.equals(0, model.rows.length, '沒有列');
        const calls: string[] = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: () => calls.push('buy'),
            onUpgrade: () => calls.push('up'),
            onPage: (p) => calls.push(`page:${p}`),
        };
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', none, handlers), '空列不可點');
        assert.isFalse(dispatchKnowledgeShopTap('shopPageNext', none, handlers), '只有一頁不能翻');
        assert.isFalse(dispatchKnowledgeShopTap('shopPagePrev', none, handlers), '第一頁不能往前');
        assert.equals(0, calls.length, '無回呼');
    });

    suite.test('邊界：連點兩次——第一次成交後，呼叫端換成新餘額的畫面，第二次點選被擋下', () => {
        const before = vm({ ledger: ledgerOf(14), tactics: [{ id: 'tactic-spear-phalanx', tier: 'small' }] });
        const calls: number[] = [];
        const handlers: KnowledgeShopHandlers = { onBuy: (p) => calls.push(p.price), onUpgrade: () => calls.push(-1) };
        assert.isTrue(dispatchKnowledgeShopTap('shopRowAct0', before, handlers), '第一次成交');
        // 呼叫端扣款後以新狀態重畫（餘額歸零），第二次點同一列應無效
        const after = { ...before, ledger: ledgerOf(0) };
        assert.isFalse(dispatchKnowledgeShopTap('shopRowAct0', after, handlers), '第二次點選被擋');
        assert.equals(1, calls.length, '總共只回呼一次');
    });

    suite.test('邊界：超長戰法 id 與超大餘額不丟錯，文字與 payload 原樣帶過', () => {
        const longId = `tactic-${'x'.repeat(300)}`;
        const big = vm({ ledger: ledgerOf(Number.MAX_SAFE_INTEGER), tactics: [{ id: longId, tier: 'small' }] });
        const view = academyKnowledgeShopView(big, identity);
        assert.isTrue(view.texts.shopRowName0.length > 0, '超長名稱有字');
        assert.isTrue(view.texts.shopBalance.indexOf(String(Number.MAX_SAFE_INTEGER)) >= 0, '超大餘額完整顯示');
        let got = '';
        const handlers: KnowledgeShopHandlers = {
            onBuy: (p) => { got = p.tacticId; },
            onUpgrade: () => undefined,
        };
        assert.isTrue(dispatchKnowledgeShopTap('shopRowAct0', big, handlers), '超長 id 可買');
        assert.equals(longId, got, 'payload 的 id 原樣');
    });

    suite.test('敏學：畫面價格帶折扣，onBuy 帶回 quickLearnAfter；沒帶特質時價格與舊版相同', () => {
        const plainRow = buildKnowledgeShopModel(vm({ ledger: ledgerOf(1000) })).rows[0];
        const sharpVm = vm({ ledger: ledgerOf(1000), quickLearn: { points: 6, tier: 'SHARP' } });
        const sharpRow = buildKnowledgeShopModel(sharpVm).rows[0];
        assert.isTrue(sharpRow.price < plainRow.price, '敏學列價格較低');
        const got: Array<{ price: number; after?: { points: number; tier: string } }> = [];
        const handlers: KnowledgeShopHandlers = {
            onBuy: (p) => got.push({ price: p.price, after: p.quickLearnAfter }),
            onUpgrade: () => got.push({ price: -1 }),
        };
        assert.isTrue(dispatchKnowledgeShopTap('shopRowAct0', sharpVm, handlers), '有處理');
        assert.equals(sharpRow.price, got[0].price, 'onBuy 價格同畫面價格');
        assert.isTrue(got[0].after !== undefined, '帶回買後特質');
        const withHint = vm({ tactics: [{ id: 'tactic-spear-phalanx', tier: 'small', hintLevel: 1 }] });
        const got2: Array<number | undefined> = [];
        dispatchKnowledgeShopTap('shopRowAct0', withHint, { onBuy: (p) => got2.push(p.quickLearnAfter?.points), onUpgrade: () => undefined });
        assert.equals(1, got2[0] as number, '有提示買下記一點');
    });

    return suite;
}
