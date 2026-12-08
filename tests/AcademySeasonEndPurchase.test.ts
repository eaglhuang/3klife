/**
 * AcademySeasonEndPurchase.test.ts — 學府期末加點（學識點購買＋提示折扣）接到結業畫面的控制器行為（gradbuy）
 */
import { TestSuite, assert } from './TestRunner';
import {
    AcademyGraduationController,
    type SeasonEndCommit,
    type SeasonEndHostState,
} from '../assets/scripts/ui/core/AcademyGraduationController';
import type { MentorHoldingsButtonBinding } from '../assets/scripts/ui/core/MentorHoldingsController';
import { createLedger } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import { ACADEMY_TACTIC_TIER_TABLE } from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';

const SMALL = 'tactic-spear-phalanx'; // small：結業自動學（第一個未學的 tier1）
const MEDIUM = 'tactic-fire-scheme'; // medium 基礎 30
const LARGE = 'tactic-battle-roar'; // large 基礎 55
const SECRET = ACADEMY_TACTIC_TIER_TABLE.secretTacticIds[0];

function makeHost() {
    const texts: Record<string, string> = {};
    const actives: Record<string, boolean> = {};
    const host = {
        node: { active: true },
        binder: {
            setTexts: (t: Record<string, string>) => { Object.assign(texts, t); },
            setActives: (a: Record<string, boolean>) => { Object.assign(actives, a); },
        },
    };
    return { host, texts, actives };
}

function makeController(state: Partial<SeasonEndHostState> | null, ledgerBalance = 100) {
    const { host, texts, actives } = makeHost();
    const toasts: string[] = [];
    const commits: SeasonEndCommit[] = [];
    let current: SeasonEndHostState = {
        ledger: createLedger(ledgerBalance),
        purchasesThisSeason: 0,
        spentThisSeason: 0,
        hintCounts: {},
        poolIds: [SMALL, MEDIUM, LARGE, SECRET],
        learnedIds: [],
        ...state,
    };
    const controller = new AcademyGraduationController<typeof host>({
        mountHost: async (_bindings: MentorHoldingsButtonBinding[]) => host,
        graduate: async () => null,
        view: () => ({ lookup: (key: string) => key, tacticName: (id) => id }),
        toast: (m) => { toasts.push(m); },
        seasonEnd: state === null ? undefined : {
            state: () => current,
            commit: (next) => {
                commits.push(next);
                current = {
                    ...current,
                    ledger: next.ledger,
                    purchasesThisSeason: next.purchasesThisSeason,
                    spentThisSeason: next.spentThisSeason,
                };
            },
        },
    });
    return { controller, texts, actives, toasts, commits };
}

export function createAcademySeasonEndPurchaseSuite(): TestSuite {
    const suite = new TestSuite('AcademySeasonEndPurchase (學府期末加點 gradbuy)');

    suite.test('列表：自動學的 tier1 不列為可買；奧義不列；提示折扣反映在價格', async () => {
        const { controller } = makeController({ hintCounts: { [MEDIUM]: 2 } });
        await controller.mount();
        const vm = controller.buildSeasonEnd();
        assert.isTrue(vm !== null, '有注入期末加點才有 view-model');
        const ids = vm!.rows.map((r) => r.id);
        assert.isFalse(ids.includes(SMALL), '第一個 tier1 免費自動學，不在可買列');
        assert.isFalse(ids.includes(SECRET), '奧義不在可買列');
        const medium = vm!.rows.find((r) => r.id === MEDIUM)!;
        assert.equals(24, medium.price, 'medium 30 × 提示 2 級 −20% = 24');
        const large = vm!.rows.find((r) => r.id === LARGE)!;
        assert.equals(55, large.price, 'large 首購學費 55（未提示不打折）');
    });

    suite.test('購買成功：扣點、本季計數累加、交給宿主 commit，並回報 toast', async () => {
        const { controller, commits, toasts } = makeController({ hintCounts: { [MEDIUM]: 2 } }, 100);
        await controller.mount();
        const outcome = await controller.purchaseTactic(MEDIUM);
        assert.isTrue(outcome.ok, '餘額足夠應購買成功');
        assert.equals(1, commits.length, '成功只 commit 一次');
        assert.equals(24, commits[0].price);
        assert.equals(76, commits[0].ledger.balance, '100 − 24');
        assert.equals(24, commits[0].ledger.spent);
        assert.equals(1, commits[0].purchasesThisSeason);
        assert.equals(24, commits[0].spentThisSeason);
        assert.equals(1, toasts.length, '成功要有一則提示');
    });

    suite.test('累計計價：同季已買一次後，下一次學費加 10%（medium 30 → 33）', async () => {
        const { controller, commits } = makeController({ purchasesThisSeason: 1, spentThisSeason: 0 }, 100);
        await controller.mount();
        await controller.purchaseTactic(MEDIUM);
        assert.equals(33, commits[0].price, '30 × (100 + 10 × 1) / 100 = 33');
    });

    suite.test('餘額不足：回報 insufficient，不 commit，宿主帳本不變', async () => {
        const { controller, commits, toasts } = makeController({}, 10);
        await controller.mount();
        const outcome = await controller.purchaseTactic(MEDIUM);
        assert.isFalse(outcome.ok, '10 點買 30 點的戰法應失敗');
        assert.equals(0, commits.length, '失敗不寫回');
        assert.equals(1, toasts.length, '失敗也要提示');
    });

    suite.test('單季上限：花費加上此次價格超過 perSeasonSpendCap（40）即拒絕', async () => {
        const { controller, commits } = makeController({ spentThisSeason: 0 }, 500);
        await controller.mount();
        const outcome = await controller.purchaseTactic(LARGE); // 55 > 40
        assert.isFalse(outcome.ok, '單次 55 超過單季上限 40');
        assert.equals(0, commits.length);
    });

    suite.test('奧義與不在池中的戰法都不能買', async () => {
        const { controller, commits } = makeController({}, 500);
        await controller.mount();
        assert.isFalse((await controller.purchaseTactic(SECRET)).ok, '奧義不可用學識點買');
        assert.isFalse((await controller.purchaseTactic('tactic-not-in-pool')).ok, '不在池中不可買');
        assert.equals(0, commits.length);
    });

    suite.test('畫面文字：學識點餘額與按鈕顯示折扣價；未注入加點時整段隱藏', async () => {
        const withSeason = makeController({ hintCounts: { [MEDIUM]: 2 } }, 100);
        await withSeason.controller.mount();
        withSeason.controller.refreshSeasonEnd();
        assert.equals('學識點：100', withSeason.texts.academyBuyBalance, '餘額文字');
        assert.equals(MEDIUM, withSeason.texts.academyBuyLabel0, '第 0 列為 medium（排除自動學與奧義後的第一個）');
        assert.equals('24 點（提示 −20%）', withSeason.texts.academyBuyBtnLabel0, '提示折扣寫進按鈕');
        assert.equals('本季花費已達上限', withSeason.texts.academyBuyBtnLabel1, '55 超過單季上限 40，按鈕顯示上限原因，不寫折扣');
        assert.isTrue(withSeason.actives.academyBuyRow1, '有 2 個可買戰法，第 1 列顯示');
        assert.isFalse(withSeason.actives.academyBuyRow2, '只有 2 列，第 2 列隱藏');

        const without = makeController(null);
        await without.controller.mount();
        without.controller.refreshSeasonEnd();
        assert.isFalse(without.actives.academyBuyTitle, '未注入時標題隱藏');
        assert.isFalse(without.actives.academyBuyRow0, '未注入時列隱藏');
        assert.isFalse((await without.controller.purchaseSlot(0)).ok, '未注入時購買一律失敗');
    });

    suite.test('結業結果帶回的 seasonEnd 優先；commit 回 false 時回報失敗；授予中不收第二筆', async () => {
        const { host } = makeHost();
        let release: (done: boolean) => void = () => {};
        let commits = 0;
        const state: SeasonEndHostState = { ledger: createLedger(100), purchasesThisSeason: 0, spentThisSeason: 0, hintCounts: {}, poolIds: [SMALL, MEDIUM], learnedIds: [] };
        const controller = new AcademyGraduationController<typeof host>({
            mountHost: async () => host,
            graduate: async () => ({
                general: { id: 'g', name: 'g' }, grade: 'C', statTotal: 0, newTactics: [], traits: [], careerMark: null, aptitudeBoosts: [],
                seasonEnd: { state: () => state, commit: () => { commits++; return new Promise<boolean>((resolve) => { release = resolve; }); } },
            }) as never,
            view: () => ({ lookup: (key: string) => key, tacticName: (id) => id }),
            toast: () => {},
        });
        await controller.mount();
        await controller.show('g', {} as never);
        const first = controller.purchaseTactic(MEDIUM);
        const second = await controller.purchaseTactic(MEDIUM);
        assert.isFalse(second.ok, '授予中第二筆被擋');
        release(false);
        assert.isFalse((await first).ok, '宿主沒成交就回報失敗');
        assert.equals(1, commits);
    });

    suite.test('列按鈕：purchaseSlot 依列購買，成功後刷新餘額文字', async () => {
        const { controller, commits, texts } = makeController({}, 100);
        await controller.mount();
        controller.refreshSeasonEnd();
        const outcome = await controller.purchaseSlot(0);
        assert.isTrue(outcome.ok, '第 0 列是 medium，30 點足夠');
        assert.equals(70, commits[0].ledger.balance, '扣 30 點後餘額 70');
        assert.equals('學識點：70', texts.academyBuyBalance, '餘額文字刷新');
    });

    return suite;
}
