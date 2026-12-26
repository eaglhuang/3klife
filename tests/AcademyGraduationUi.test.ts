/**
 * AcademyGraduationUi.test.ts — 學府結業結算畫面（PROG-2-1956）：檢視文字與控制器
 */
import { TestSuite, assert } from './TestRunner';
import { academyGraduationTexts } from '../assets/scripts/ui/core/AcademyGraduationView';
import { AcademyGraduationController } from '../assets/scripts/ui/core/AcademyGraduationController';
import type { MentorHoldingsButtonBinding } from '../assets/scripts/ui/core/MentorHoldingsController';
import type { AcademyGraduationResult } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import houseZhTW from '../assets/resources/i18n/parts/HOUSEUI.zh-TW.json';
import houseZhCN from '../assets/resources/i18n/parts/HOUSEUI.zh-CN.json';
import houseEn from '../assets/resources/i18n/parts/HOUSEUI.en.json';
import houseJa from '../assets/resources/i18n/parts/HOUSEUI.ja.json';
import { ACADEMY_GRADUATION_FALLBACK_ZH_TW, academyShopBuyFailedText } from '../assets/scripts/ui/core/AcademyGraduationView';
import { ACADEMY_TACTIC_TIER_TABLE } from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { createKnowledgeLedger, earnKnowledge, type AcademyKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { previewSeasonBuyFromSnapshot } from '../assets/scripts/core/systems/nurture/AcademySkillBuyEntry';
import { settleAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function resultOf(patch: Partial<AcademyGraduationResult> = {}): AcademyGraduationResult {
    return {
        general: { id: 'g1', name: '小曹' } as unknown as GeneralConfig,
        grade: 'A',
        statTotal: 742,
        newTactics: ['TAC_A', 'TAC_B'],
        traits: ['TRT_X'],
        ...patch,
    };
}

function fakeHost() {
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

const SNAPSHOT = { graduated: true, childId: 'g1' } as unknown as AcademyStateSnapshot;


function ledgerOf(points: number): AcademyKnowledgeLedger {
    const r = earnKnowledge(createKnowledgeLedger(), 'course', points);
    if (!r.ok) throw new Error('入帳失敗');
    return r.ledger;
}

const SECRET_ID = ACADEMY_TACTIC_TIER_TABLE.secretTacticIds[0];
const CANDIDATES = [
    { id: 'TAC_BUY_A', tier: 'small' as const, hintLevel: 0 },
    { id: SECRET_ID, tier: 'small' as const, hintLevel: 0 },
    { id: 'TAC_LEARNED', tier: 'small' as const, hintLevel: 0 },
    { id: 'TAC_BUY_B', tier: 'medium' as const, hintLevel: 0 },
];

function shopSnapshot(points: number): AcademyStateSnapshot {
    return { graduated: true, childId: 'g1', knowledgeLedger: ledgerOf(points), learnedTactics: ['TAC_LEARNED'] } as unknown as AcademyStateSnapshot;
}

function priceOf(snapshot: AcademyStateSnapshot, id: string): number {
    const rows = previewSeasonBuyFromSnapshot(snapshot, null, () => null, { purchasesThisSeason: 0, candidates: CANDIDATES, secretIds: [] });
    return rows.find((r) => r.id === id)?.price ?? -1;
}

async function shopController(points: number, grant: (id: string) => boolean = () => true) {
    const { host, texts, actives } = fakeHost();
    let bindings: MentorHoldingsButtonBinding[] = [];
    const granted: string[] = [];
    const saved: AcademyKnowledgeLedger[] = [];
    const toasts: string[] = [];
    const ctrl = new AcademyGraduationController({
        mountHost: async (b) => { bindings = b; return host; },
        graduate: async () => resultOf(),
        view: () => ({ tacticName: (id: string) => `名:${id}` }),
        toast: (m) => { toasts.push(m); },
        shop: {
            candidates: () => CANDIDATES,
            grantTactic: async (_g, id) => { granted.push(id); return grant(id); },
            saveLedger: async (_g, l) => { saved.push(l); },
        },
    });
    await ctrl.mount();
    const snapshot = shopSnapshot(points);
    await ctrl.show('g1', snapshot);
    const click = (i: number) => bindings.find((b) => b.buttonId === `btnAcademyGradBuy${i}`)?.handler();
    return { ctrl, texts, actives, granted, saved, toasts, snapshot, click };
}

export function createAcademyGraduationUiSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationUi (學府結業結算 PROG-2-1956)');

    suite.test('戰法庫 id 查不到名稱時不外露英文鍵', () => {
        const t = academyGraduationTexts({ ...resultOf(), newTactics: ['tactic-insp-fire-attack'] } as never, {});
        assert.isTrue(!t.academyGradTactics.includes('tactic-'), t.academyGradTactics);
        assert.isTrue(t.academyGradTactics.includes('一門戰法'));
    });

    suite.test('檢視文字：評級、總和、戰法名稱查表、特質退回 id', () => {
        const t = academyGraduationTexts(resultOf(), { tacticName: (id) => (id === 'TAC_A' ? '火攻' : undefined), generalName: '小曹' });
        assert.equals('學府結業　小曹', t.academyGradTitle);
        assert.equals('評級 A', t.academyGradGrade);
        assert.equals('五維總和 742', t.academyGradStatTotal);
        assert.equals('新學戰法：火攻、無名戰法', t.academyGradTactics);
        assert.equals('新解鎖特質：TRT_X', t.academyGradTraits);
    });

    suite.test('檢視文字：沒有新戰法與特質顯示「無」；語系表可覆蓋文案', () => {
        const t = academyGraduationTexts(resultOf({ newTactics: [], traits: [] }), {
            lookup: (key) => (key === 'ui.academy.graduation.grade' ? `Grade {0}` : key),
        });
        assert.equals('Grade A', t.academyGradGrade);
        assert.equals('新學戰法：無', t.academyGradTactics);
        assert.equals('新解鎖特質：無', t.academyGradTraits);
        assert.equals('學府結業', t.academyGradTitle);
    });

    suite.test('控制器：掛載隱藏；結業成功後顯示結算並可關閉', async () => {
        let bindings: MentorHoldingsButtonBinding[] = [];
        const { host, texts } = fakeHost();
        const calls: string[] = [];
        const ctrl = new AcademyGraduationController({
            mountHost: async (b) => { bindings = b; return host; },
            graduate: async (id) => { calls.push(id); return resultOf(); },
            view: () => ({}),
            toast: () => { throw new Error('不應提示'); },
        });
        await ctrl.mount();
        assert.isFalse(host.node.active);
        const result = await ctrl.show('g1', SNAPSHOT);
        assert.equals('A', result?.grade);
        assert.equals('g1', calls[0]);
        assert.isTrue(host.node.active);
        assert.equals('學府結業　小曹', texts.academyGradTitle);
        assert.equals('新學戰法：無名戰法、無名戰法', texts.academyGradTactics);
        bindings.find((b) => b.buttonId === 'btnAcademyGradClose')?.handler();
        assert.isFalse(host.node.active);
    });

    suite.test('控制器：查無武將或拋錯時提示且不開窗', async () => {
        for (const graduate of [
            async () => null,
            async (): Promise<AcademyGraduationResult | null> => { throw new Error('學府尚未結業'); },
        ]) {
            const { host } = fakeHost();
            const toasts: string[] = [];
            const ctrl = new AcademyGraduationController({
                mountHost: async () => host,
                graduate,
                view: () => ({}),
                toast: (m) => { toasts.push(m); },
            });
            await ctrl.mount();
            assert.equals(null, await ctrl.show('g1', SNAPSHOT));
            assert.isFalse(host.node.active);
            assert.equals(1, toasts.length);
        }
    });

    suite.test('買戰法：顯示學識點餘額，清單擋掉奧義與已學會', async () => {
        const { texts, actives } = await shopController(100);
        assert.isTrue(texts.academyGradShopBalance.includes('100'), '顯示剩餘學識點');
        assert.isTrue(texts.academyGradShopRow0.includes('TAC_BUY_A'));
        assert.isTrue(texts.academyGradShopRow1.includes('TAC_BUY_B'));
        const all = Object.values(texts).join('|');
        assert.isFalse(all.includes(SECRET_ID), '奧義不列');
        assert.isFalse(all.includes('TAC_LEARNED'), '已學會不列');
        assert.isTrue(actives.btnAcademyGradBuy0);
        assert.isTrue(actives.btnAcademyGradBuy1);
        assert.isFalse(actives.btnAcademyGradBuy2, '沒有第三列');
    });

    suite.test('買戰法：購買後授予、扣點、存帳本並更新畫面，買過的不再列出', async () => {
        const probe = shopSnapshot(100);
        const price = priceOf(probe, 'TAC_BUY_A');
        assert.isTrue(price > 0 && price <= 100);
        const { texts, actives, granted, saved, click } = await shopController(100);
        click(0);
        await new Promise((r) => setTimeout(r, 0));
        assert.equals('TAC_BUY_A', granted[0]);
        assert.equals(100 - price, saved[0].balance);
        assert.isTrue(texts.academyGradShopBalance.includes(String(100 - price)), '餘額更新');
        assert.isFalse(texts.academyGradShopRow0.includes('TAC_BUY_A'), '買過的不再列');
        assert.isTrue(texts.academyGradShopRow0.includes('TAC_BUY_B'));
        assert.isFalse(actives.btnAcademyGradBuy1);
    });

    suite.test('買戰法：授予失敗不扣點、提示玩家', async () => {
        const { texts, saved, toasts, click } = await shopController(100, () => false);
        click(0);
        await new Promise((r) => setTimeout(r, 0));
        assert.equals(0, saved.length);
        assert.equals(1, toasts.length);
        assert.isTrue(texts.academyGradShopBalance.includes('100'));
    });

    suite.test('買戰法：點數不足不授予、提示玩家', async () => {
        const { granted, toasts, click } = await shopController(0);
        click(0);
        await new Promise((r) => setTimeout(r, 0));
        assert.equals(0, granted.length);
        assert.equals(1, toasts.length);
    });

    suite.test('買戰法：沒給 shop 注入時不顯示買戰法區', async () => {
        const { host, actives } = fakeHost();
        const ctrl = new AcademyGraduationController({ mountHost: async () => host, graduate: async () => resultOf(), view: () => ({}), toast: () => undefined });
        await ctrl.mount();
        await ctrl.show('g1', SNAPSHOT);
        assert.isFalse(actives.academyGradShopBox === true);
    });

    suite.test('典禮：結算結果帶回時用 buildGraduationCeremonyModel 組出逐步文字', async () => {
        const kid = { id: 'k', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [] } as unknown as GeneralConfig;
        const snap = createAcademySnapshot({ worldSeed: 'gw', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1, initialStats: { str: 150, lea: 150, int: 150, pol: 150, cha: 150 } });
        const settled = settleAcademyGraduation(kid, snap, { year: 1, prayerMentors: [] });
        const { host, texts } = fakeHost();
        const ctrl = new AcademyGraduationController({
            mountHost: async () => host,
            graduate: async () => ({ ...resultOf({ general: kid }), snapshot: settled.snapshot, steps: settled.steps }),
            view: () => ({ lookup: (k: string) => k }),
            toast: () => undefined,
        });
        await ctrl.mount();
        await ctrl.show('k', snap);
        assert.isTrue(texts.academyGradCeremony.split('\n').length >= 4, '祈禱、評級、師恩、因子四段');
        assert.isTrue(texts.academyGradCeremony.includes(settled.rating.grade));
    });

    suite.test('買戰法：名冊已存帳本時優先採用（重進畫面不回彈）', async () => {
        const { host, texts } = fakeHost();
        const ctrl = new AcademyGraduationController({
            mountHost: async () => host,
            graduate: async () => resultOf({ general: { id: 'g1', name: '小曹', academyKnowledgeLedger: ledgerOf(7) } as unknown as GeneralConfig }),
            view: () => ({}),
            toast: () => undefined,
            shop: { candidates: () => CANDIDATES, grantTactic: async () => true },
        });
        await ctrl.mount();
        await ctrl.show('g1', shopSnapshot(100));
        assert.isTrue(texts.academyGradShopBalance.includes('7'));
        assert.isFalse(texts.academyGradShopBalance.includes('100'));
    });

    suite.test('購買失敗提示不再提季上限；主表未併入時用繁中備援', () => {
        assert.equals('學識點不足，沒有買成', academyShopBuyFailedText((k) => k));
    });

    suite.test('四語系：結業買戰法與結算文案鍵齊全', () => {
        const keys = Object.keys(ACADEMY_GRADUATION_FALLBACK_ZH_TW);
        for (const [name, table] of [['zh-TW', { ...zhTW, ...houseZhTW }], ['zh-CN', { ...zhCN, ...houseZhCN }], ['en', { ...en, ...houseEn }], ['ja', { ...ja, ...houseJa }]] as const) {
            // 家學文字放分檔 HOUSEUI（base 語系檔之外），合併後檢查
            const missing = keys.filter((k) => !(k in (table as Record<string, unknown>)));
            assert.equals('', missing.join(','), name + ' 缺鍵');
        }
    });

    return suite;
}
