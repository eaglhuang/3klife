/**
 * AcademyGradScreens.test.ts — 結業後畫面群（PROG-2-11605）：典禮、成績單、因子抽取、天賦覺醒、傳承入口五個獨立畫面元件
 *
 * 涵蓋：文字與數字走既有引擎／傳承模組、因子 3 星以上才可傳承（讀 academy-factor-inheritance.json）、
 * 點選只回呼不改資料、版面節點與 skin 槽齊全、四語系語系鍵齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    CEREMONY_LINE_SLOTS,
    CEREMONY_STAT_SLOTS,
    academyCeremonyScreenView,
    ceremonyStepsOf,
    dispatchCeremonyTap,
} from '../assets/scripts/ui/core/AcademyCeremonyScreen';
import {
    REPORT_CARD_TAG_SLOTS,
    academyReportCardScreenView,
    dispatchReportCardTap,
} from '../assets/scripts/ui/core/AcademyReportCardScreen';
import {
    FACTOR_DRAW_SCREEN_SLOTS,
    academyFactorDrawScreenView,
    dispatchFactorDrawTap,
    factorInheritability,
} from '../assets/scripts/ui/core/AcademyFactorDrawScreen';
import {
    academyTalentAwakenScreenView,
    dispatchTalentAwakenTap,
} from '../assets/scripts/ui/core/AcademyTalentAwakenScreen';
import {
    LINEAGE_ENTRY_FACTOR_SLOTS,
    academyLineageEntryScreenView,
    dispatchLineageEntryTap,
} from '../assets/scripts/ui/core/AcademyLineageEntryScreen';
import { GRAD_SCREEN_FALLBACK_ZH_TW } from '../assets/scripts/ui/core/AcademyGradScreenText';
import { buildAcademyCeremonyViewModel } from '../assets/scripts/core/systems/nurture/AcademyCeremonyViewModel';
import { buildGraduationCeremonyModel } from '../assets/scripts/core/systems/nurture/AcademyCeremonyViewModel';
import { settleAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { buildAcademyLineageEntryViewModel } from '../assets/scripts/core/systems/nurture/AcademyLineageEntryView';
import { DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyFactorInheritance';
import { ACADEMY_TALENT_AWAKEN_RULES } from '../assets/scripts/core/systems/nurture/AcademyTalentAwaken';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { SHARED_BASE_SAVE_KEYS, type LineageSaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import type { ISaveSlicePort } from '../assets/scripts/core/shared-base/SharedBasePorts';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { AcademyFactorRecord } from '../assets/scripts/core/systems/nurture/AcademyGraduationFactors';
import type { AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';

const ROOT = path.resolve(__dirname, '..');
const SPEC = path.join(ROOT, 'assets/resources/ui-spec');
const I18N = path.join(ROOT, 'assets/resources/i18n');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

/** zh-TW 主檔＋分檔合成的查表（找不到回 key，與執行期語系服務一致） */
function zhLookup(): (key: string) => string {
    const table: Record<string, string> = { ...readJson<Record<string, string>>(path.join(I18N, 'zh-TW.json')) };
    const parts = readJson<{ parts: string[] }>(path.join(I18N, 'parts/index.json')).parts;
    for (const p of parts) {
        const file = path.join(I18N, 'parts', `${p}.zh-TW.json`);
        if (fs.existsSync(file)) Object.assign(table, readJson<Record<string, string>>(file));
    }
    return (key) => table[key] ?? key;
}
const lookup = zhLookup();

interface LayoutNode { name?: string; id?: string; type?: string; skinSlot?: string; styleSlot?: string; children?: LayoutNode[] }
function layoutNodes(layoutId: string): LayoutNode[] {
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => { out.push(n); (n.children ?? []).forEach(walk); };
    walk(readJson<{ root: LayoutNode }>(path.join(SPEC, `layouts/${layoutId}.json`)).root);
    return out;
}

function kid(): GeneralConfig {
    return { id: 'k', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [] } as unknown as GeneralConfig;
}
function baseSnapshot(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'gw', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 150, lea: 150, int: 150, pol: 150, cha: 150 },
    });
}
function settled(patch: Partial<AcademyStateSnapshot> = {}) {
    const snap = { ...baseSnapshot(), ...patch } as AcademyStateSnapshot;
    return settleAcademyGraduation(kid(), snap, { year: 1, prayerMentors: [] });
}
function sliceOf(lineage: Partial<LineageSaveSlice>): ISaveSlicePort {
    return {
        read: <T,>(key: string): T | undefined => (key === SHARED_BASE_SAVE_KEYS.lineage ? (lineage as unknown as T) : undefined),
        write: () => ({ ok: true } as never),
    } as unknown as ISaveSlicePort;
}

function viewIds(view: AcademyFlowViewState): string[] {
    return [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.enabled), ...Object.keys(view.fills ?? {})];
}

/** 版面 id 對照：view 吐出的每個節點 id 都要在版面裡；每個 styleSlot／skinSlot 都要在 skin 裡 */
function assertLayoutCovers(layoutId: string, screenId: string, skinId: string, views: AcademyFlowViewState[]): void {
    const nodes = layoutNodes(layoutId);
    const ids = new Set(nodes.map((n) => n.id).filter((v): v is string => !!v));
    for (const view of views) {
        for (const id of viewIds(view)) assert.isTrue(ids.has(id), `${layoutId} 缺節點 ${id}`);
    }
    const slots = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC, `skins/${skinId}.json`)).slots;
    for (const n of nodes) {
        for (const slot of [n.skinSlot, n.styleSlot]) if (slot) assert.isTrue(slots[slot] !== undefined, `${skinId} 缺 ${slot}`);
    }
    const screen = readJson<{ layout: string; skin: string }>(path.join(SPEC, `screens/${screenId}.json`));
    assert.equals(layoutId, screen.layout, 'screen→layout');
    assert.equals(skinId, screen.skin, 'screen→skin');
}

const FACTORS: AcademyFactorRecord[] = [
    { color: 'blue', key: 'str', stars: 4 },
    { color: 'red', key: 'life', stars: 2 },
    { color: 'green', key: 'TAC_X', stars: 5 },
];

export function createAcademyGradScreensSuite(): TestSuite {
    const suite = new TestSuite('AcademyGradScreens (結業後畫面群)');

    // ───────── 典禮 ─────────
    suite.test('典禮：結算有祈禱、評級、師恩三段（因子留給因子抽取畫面），文字走結算結果', () => {
        const s = settled();
        const model = buildGraduationCeremonyModel(s);
        const steps = ceremonyStepsOf(model);
        assert.equals('prayer,rating,mentor', steps.map((x) => x.id).join(','), '三段順序');
        const ceremony = buildAcademyCeremonyViewModel(s.snapshot);
        const v0 = academyCeremonyScreenView({ ceremony, settle: model, step: 0, generalName: '少主' }, lookup);
        assert.contains(v0.texts.ceremonyTitle, '結業典禮');
        assert.contains(v0.texts.ceremonyTitle, '少主');
        assert.equals(ceremony.grade, v0.texts.ceremonyGrade, '評級字');
        assert.equals('慈音女神祈禱', v0.texts.ceremonySectionTitle);
        assert.equals('第 1／3 段', v0.texts.ceremonyStepInfo);
        for (let i = 0; i < CEREMONY_STAT_SLOTS; i++) {
            assert.equals(String(ceremony.stats[i].value), v0.texts[`ceremonyStatValue${i}`], `五維數值 ${i}`);
            assert.equals(ceremony.stats[i].ratio, (v0.fills ?? {})[`ceremonyStatFill${i}`], `五維條 ${i}`);
        }
        const v1 = academyCeremonyScreenView({ ceremony, settle: model, step: 1 }, lookup);
        assert.equals('評級', v1.texts.ceremonySectionTitle);
        const rating = model.sections.find((x) => x.id === 'rating') as { score: number } | undefined;
        assert.contains(v1.texts.ceremonyLine0, String(rating?.score));
        const v2 = academyCeremonyScreenView({ ceremony, settle: model, step: 2 }, lookup);
        assert.equals('教官師恩', v2.texts.ceremonySectionTitle);
        assert.equals('領取成績單', v2.texts.ceremonyNextLabel, '最後一段按鈕改成領取成績單');
        assert.equals('下一段', v0.texts.ceremonyNextLabel);
        assert.isTrue(CEREMONY_LINE_SLOTS >= 6, '祈禱五維加上夾掉提示至少 6 行');
    });

    suite.test('典禮：期中扣分顯示、天賦覺醒顯示稱號、沒覺醒不顯示', () => {
        const s = settled({ midtermMissed: true });
        const model = buildGraduationCeremonyModel(s);
        const ceremony = buildAcademyCeremonyViewModel(s.snapshot);
        const ratingView = academyCeremonyScreenView({ ceremony, settle: model, step: 1 }, lookup);
        assert.contains(`${ratingView.texts.ceremonyLine0}${ratingView.texts.ceremonyLine1}`, '期中未達標');
        assert.isFalse(ratingView.actives.ceremonyHonor, '沒覺醒不顯示稱號');
        const awakened = buildAcademyCeremonyViewModel({ ...s.snapshot, talentAwaken: { awakened: true, awakenings: 1, level: 2 } } as AcademyStateSnapshot);
        const v = academyCeremonyScreenView({ ceremony: awakened, settle: model, step: 0 }, lookup);
        assert.isTrue(v.actives.ceremonyHonor);
        assert.equals('稱號「才高」', v.texts.ceremonyHonor);
    });

    suite.test('典禮：點下一段依序推進，最後一段回 onDone；沒有結算資料時直接 onDone', () => {
        const s = settled();
        const model = buildGraduationCeremonyModel(s);
        const ceremony = buildAcademyCeremonyViewModel(s.snapshot);
        const calls: string[] = [];
        const handlers = { onStep: (n: number) => calls.push(`step${n}`), onDone: () => calls.push('done') };
        assert.isTrue(dispatchCeremonyTap('ceremonyNext', { ceremony, settle: model, step: 0 }, handlers));
        assert.isTrue(dispatchCeremonyTap('ceremonyNext', { ceremony, settle: model, step: 2 }, handlers));
        assert.isFalse(dispatchCeremonyTap('nope', { ceremony, settle: model, step: 0 }, handlers));
        assert.isTrue(dispatchCeremonyTap('ceremonyNext', { ceremony, settle: null, step: 0 }, handlers));
        assert.equals('step1,done,done', calls.join(','));
        const none = academyCeremonyScreenView({ ceremony, settle: null, step: 0 }, lookup);
        assert.isFalse(none.actives.ceremonySection, '沒有結算資料不顯示段落');
    });

    // ───────── 成績單 ─────────
    suite.test('成績單：評級、評價分、五維、標籤（最多三個）、期中扣分，數字取自 reportCard', () => {
        const s = settled({ midtermMissed: true });
        const card = buildAcademyCeremonyViewModel(s.snapshot, { careerClass: 'Warrior' }).reportCard;
        const v = academyReportCardScreenView({ card, generalName: '少主' }, lookup);
        assert.contains(v.texts.reportName, '少主');
        assert.equals(`評級 ${card.grade}`, v.texts.reportGrade);
        assert.equals(`評價分 ${card.ratingScore}`, v.texts.reportScore);
        assert.equals(`五維合計 ${card.statTotal}`, v.texts.reportTotal);
        assert.equals(String(card.stats.str), v.texts.reportStatValue0);
        assert.isTrue(v.fills !== undefined && v.fills.reportStatFill0 >= 0 && v.fills.reportStatFill0 <= 1);
        assert.isTrue(card.tags.length <= REPORT_CARD_TAG_SLOTS, '標籤不超過格數');
        card.tags.forEach((t, i) => { assert.equals(t, v.texts[`reportTag${i}`]); assert.isTrue(v.actives[`reportTag${i}`]); });
        assert.isTrue(v.actives.reportPenalty, '期中扣分顯示');
        assert.contains(v.texts.reportPenalty, '期中未達標');
        const clean = academyReportCardScreenView({ card: { ...card, midtermPenalty: 0 } }, lookup);
        assert.isFalse(clean.actives.reportPenalty);
    });

    suite.test('成績單：收下只回呼 onKeep 一次且之後鎖住；下一步回呼 onNext', () => {
        const card = buildAcademyCeremonyViewModel(settled().snapshot).reportCard;
        const calls: string[] = [];
        const handlers = { onKeep: () => calls.push('keep'), onNext: () => calls.push('next') };
        const fresh = academyReportCardScreenView({ card }, lookup);
        assert.isTrue(fresh.enabled.reportKeep);
        assert.isTrue(dispatchReportCardTap('reportKeep', { card }, handlers));
        assert.isFalse(dispatchReportCardTap('reportKeep', { card, kept: true }, handlers), '已收下不再回呼');
        const kept = academyReportCardScreenView({ card, kept: true }, lookup);
        assert.isFalse(kept.enabled.reportKeep);
        assert.equals('已收下', kept.texts.reportKeepLabel);
        assert.isTrue(dispatchReportCardTap('reportNext', { card, kept: true }, handlers));
        assert.equals('keep,next', calls.join(','));
    });

    // ───────── 因子抽取 ─────────
    suite.test('因子抽取：只有藍紅因子且星數達 academy-factor-inheritance.json 的 minStars 才可傳承', () => {
        const min = DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG.minStars;
        assert.equals(3, min, '12/09 裁決：3 星以上');
        assert.equals('ok', factorInheritability('blue', min));
        assert.equals('ok', factorInheritability('red', 5));
        assert.equals('stars', factorInheritability('blue', min - 1));
        assert.equals('color', factorInheritability('green', 5), '綠因子不傳承');
        const view = academyFactorDrawScreenView({ draw: { generalName: '少主', grade: 'A', factors: FACTORS }, step: 1 }, lookup);
        assert.equals('可傳給下一代', view.texts.factorCardInherit0);
        assert.contains(view.texts.factorCardInherit1, '未滿 3 星', '紅因子 2 星');
        assert.contains(view.texts.factorCardInherit2, '綠因子只留給本人');
    });

    suite.test('因子抽取：三步演出（翻牌、飛入、寫入）切換牌面旗標，空因子顯示空訊息', () => {
        const input = (step: 1 | 2 | 3) => ({ draw: { generalName: '少主', grade: 'S' as const, factors: FACTORS }, step });
        const v1 = academyFactorDrawScreenView(input(1), lookup);
        assert.equals('藍因子', v1.texts.factorCardColor0);
        assert.equals('★★★★☆', v1.texts.factorCardStars0);
        assert.isTrue(v1.actives.factorCardFlash0, '4 星閃光');
        assert.isFalse(v1.actives.factorCardFlash1);
        assert.isTrue(v1.actives.factorCard2);
        assert.isFalse(v1.actives.factorCard3 ?? false);
        assert.isFalse(v1.actives.factorCardFly0);
        assert.isTrue(academyFactorDrawScreenView(input(2), lookup).actives.factorCardFly0, '第二步飛入');
        const v3 = academyFactorDrawScreenView(input(3), lookup);
        assert.isTrue(v3.actives.factorCardDone0, '第三步已寫入');
        assert.contains(v3.texts.factorTitle, '少主');
        assert.equals('完成', v3.texts.factorNextLabel);
        const empty = academyFactorDrawScreenView({ draw: { generalName: '少主', grade: 'C', factors: [] }, step: 1 }, lookup);
        assert.isTrue(empty.actives.factorEmpty);
        assert.isFalse(empty.actives.factorCard0);
        assert.isTrue(FACTOR_DRAW_SCREEN_SLOTS >= 3);
    });

    suite.test('因子抽取：天賦覺醒一行與按鈕推進（步 1→2→3→完成）', () => {
        const draw = { generalName: '少主', grade: 'A' as const, factors: FACTORS, talentAwaken: { level: 2, stat: 'str' as const } };
        const v = academyFactorDrawScreenView({ draw, step: 1 }, lookup);
        assert.isTrue(v.actives.factorTalent);
        assert.contains(v.texts.factorTalent, '天賦覺醒');
        const calls: string[] = [];
        const handlers = { onStep: (n: number) => calls.push(`s${n}`), onDone: () => calls.push('done') };
        [1, 2, 3].forEach((s) => dispatchFactorDrawTap('factorNext', { draw, step: s as 1 | 2 | 3 }, handlers));
        assert.equals('s2,s3,done', calls.join(','));
        const noTalent = academyFactorDrawScreenView({ draw: { ...draw, talentAwaken: null }, step: 1 }, lookup);
        assert.isFalse(noTalent.actives.factorTalent);
    });

    // ───────── 天賦覺醒 ─────────
    suite.test('天賦覺醒：顯示主修、學識點、訓練收益與等級次數；未覺醒顯示未覺醒', () => {
        const effect = { turn: 20, stat: 'int' as const, statDelta: 8, skillPoints: 6, trainGainPct: 120 };
        const state = { awakened: true, awakenings: 1, level: 2 };
        const v = academyTalentAwakenScreenView({ state, effect, generalName: '少主' }, lookup);
        assert.contains(v.texts.awakenName, '少主');
        assert.contains(v.texts.awakenStat, '智力');
        assert.contains(v.texts.awakenStat, '8');
        assert.contains(v.texts.awakenSkill, '6');
        assert.contains(v.texts.awakenTrain, '20%');
        assert.contains(v.texts.awakenTimes, `1／${ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings}`);
        assert.isTrue(v.actives.awakenStat);
        assert.equals('稱號「才高」', v.texts.awakenHonor);
        const none = academyTalentAwakenScreenView({ state: { awakened: false, awakenings: 0 }, effect: null }, lookup);
        assert.equals('這次修業沒有天賦覺醒', none.texts.awakenResult);
        assert.isFalse(none.actives.awakenStat);
        assert.isFalse(none.actives.awakenHonor);
        const noGain = academyTalentAwakenScreenView({ state, effect: { ...effect, trainGainPct: 100 } }, lookup);
        assert.isFalse(noGain.actives.awakenTrain, '收益不加成時不顯示');
        const calls: string[] = [];
        assert.isTrue(dispatchTalentAwakenTap('awakenNext', { state, effect }, { onDone: () => calls.push('done') }));
        assert.isFalse(dispatchTalentAwakenTap('x', { state, effect }, { onDone: () => calls.push('x') }));
        assert.equals('done', calls.join(','));
    });

    // ───────── 傳承入口 ─────────
    suite.test('傳承入口：開蒙、因子、家學奧義三塊狀態與按鈕可否來自 AcademyLineageEntryViewModel', () => {
        const snap = { ...settled().snapshot, graduatedFactors: FACTORS } as AcademyStateSnapshot;
        const vm = buildAcademyLineageEntryViewModel(snap, sliceOf({}));
        const v = academyLineageEntryScreenView({ vm, generalName: '少主' }, lookup);
        assert.equals('開蒙：可以開始', v.texts.lineageKaimeng);
        assert.equals('結業因子：已抽出，待寫回', v.texts.lineageFactorSummary);
        assert.equals('家學奧義：尚未取得', v.texts.lineageFamilyArt);
        assert.isTrue(v.enabled.lineageEnter);
        assert.isTrue(v.enabled.lineageKaimengBtn);
        assert.isTrue(v.enabled.lineageFactorBtn);
        assert.isFalse(v.enabled.lineageFamilyArtBtn);
        assert.isTrue(v.enabled.lineageClose);
        assert.isTrue(LINEAGE_ENTRY_FACTOR_SLOTS >= 3);
        assert.contains(v.texts.lineageFactorLine0, '藍因子');
        assert.contains(v.texts.lineageFactorLine0, '可傳給下一代');
        assert.contains(v.texts.lineageFactorLine1, '未滿 3 星');
        assert.contains(v.texts.lineageFactorLine2, '綠因子只留給本人');
        const ungrad = buildAcademyLineageEntryViewModel({ ...snap, graduated: false } as AcademyStateSnapshot, sliceOf({}));
        const locked = academyLineageEntryScreenView({ vm: ungrad }, lookup);
        assert.isFalse(locked.enabled.lineageEnter);
        assert.isFalse(locked.enabled.lineageKaimengBtn);
    });

    suite.test('傳承入口：因子第 2 代起標出世代，第 1 代與缺表不標', () => {
        const snap = { ...settled().snapshot, graduatedFactors: FACTORS } as AcademyStateSnapshot;
        const vm = buildAcademyLineageEntryViewModel(snap, sliceOf({}));
        const plain = academyLineageEntryScreenView({ vm, generalName: '少主' }, lookup);
        const first = FACTORS[0] as { color: string; key: string };
        const gen = academyLineageEntryScreenView({ vm, generalName: '少主', generations: { [`${first.color}:${first.key}`]: 3 } }, lookup);
        assert.contains(gen.texts.lineageFactorLine0, '第3代');
        const one = academyLineageEntryScreenView({ vm, generalName: '少主', generations: { [`${first.color}:${first.key}`]: 1 } }, lookup);
        assert.equals(plain.texts.lineageFactorLine0, one.texts.lineageFactorLine0);
    });

    suite.test('傳承入口：點選只回呼；不可點的按鈕不回呼', () => {
        const snap = { ...settled().snapshot, graduatedFactors: FACTORS } as AcademyStateSnapshot;
        const vm = buildAcademyLineageEntryViewModel(snap, sliceOf({}));
        const calls: string[] = [];
        const h = {
            onEnter: () => calls.push('enter'), onKaimeng: () => calls.push('kaimeng'), onWriteFactors: () => calls.push('factors'),
            onActivateFamilyArt: () => calls.push('art'), onClose: () => calls.push('close'),
        };
        for (const id of ['lineageEnter', 'lineageKaimengBtn', 'lineageFactorBtn', 'lineageFamilyArtBtn', 'lineageClose', 'nope']) {
            dispatchLineageEntryTap(id, { vm }, h);
        }
        assert.equals('enter,kaimeng,factors,close', calls.join(','), '家學奧義尚未取得，不回呼');
    });

    // ───────── 版面與語系 ─────────
    suite.test('版面：五個畫面的節點 id、skin 槽、screen 對應都齊全', () => {
        const s = settled({ midtermMissed: true });
        const model = buildGraduationCeremonyModel(s);
        const ceremony = buildAcademyCeremonyViewModel(s.snapshot, { careerClass: 'Warrior' });
        assertLayoutCovers('academy-ceremony-main', 'academy-ceremony-screen', 'academy-ceremony-default', [
            academyCeremonyScreenView({ ceremony, settle: model, step: 0, generalName: '少主' }, lookup),
            academyCeremonyScreenView({ ceremony, settle: model, step: 1 }, lookup),
            academyCeremonyScreenView({ ceremony, settle: null, step: 0 }, lookup),
        ]);
        assertLayoutCovers('academy-reportcard-main', 'academy-reportcard-screen', 'academy-reportcard-default', [
            academyReportCardScreenView({ card: ceremony.reportCard, generalName: '少主' }, lookup),
            academyReportCardScreenView({ card: ceremony.reportCard, kept: true }, lookup),
        ]);
        const draw = { generalName: '少主', grade: 'A' as const, factors: FACTORS, talentAwaken: { level: 2, stat: 'str' as const } };
        assertLayoutCovers('academy-factordraw-main', 'academy-factordraw-screen', 'academy-factordraw-default', [
            academyFactorDrawScreenView({ draw, step: 1 }, lookup),
            academyFactorDrawScreenView({ draw, step: 3 }, lookup),
            academyFactorDrawScreenView({ draw: { ...draw, factors: [] }, step: 1 }, lookup),
        ]);
        const effect = { turn: 20, stat: 'int' as const, statDelta: 8, skillPoints: 6, trainGainPct: 120 };
        assertLayoutCovers('academy-talentawaken-main', 'academy-talentawaken-screen', 'academy-talentawaken-default', [
            academyTalentAwakenScreenView({ state: { awakened: true, awakenings: 1, level: 2 }, effect }, lookup),
            academyTalentAwakenScreenView({ state: { awakened: false, awakenings: 0 }, effect: null }, lookup),
        ]);
        const vm = buildAcademyLineageEntryViewModel({ ...s.snapshot, graduatedFactors: FACTORS } as AcademyStateSnapshot, sliceOf({}));
        assertLayoutCovers('academy-lineageentry-main', 'academy-lineageentry-screen', 'academy-lineageentry-default', [
            academyLineageEntryScreenView({ vm }, lookup),
        ]);
    });

    suite.test('四語系都有 GRADSCR 語系鍵，鍵集合一致，zh-TW 與程式後備字相同，文案不含「AI」「系統」；引用的既有鍵四語系都在', () => {
        const keys = Object.keys(GRAD_SCREEN_FALLBACK_ZH_TW).sort();
        assert.greaterOrEqual(30, keys.length, '鍵數');
        for (const locale of LOCALES) {
            const part = readJson<Record<string, string>>(path.join(I18N, 'parts', `GRADSCR.${locale}.json`));
            assert.equals(keys.join(','), Object.keys(part).sort().join(','), `${locale} 鍵集合`);
            for (const key of keys) {
                assert.isTrue(typeof part[key] === 'string' && part[key].length > 0, `${locale} ${key} 有字`);
                assert.isFalse(/AI|系統|系统|システム/.test(part[key]), `${locale} ${key} 不含禁字`);
            }
            const main = readJson<Record<string, string>>(path.join(I18N, `${locale}.json`));
            for (const key of ['ui.academy.ceremony.title', 'ui.academy.factordraw.note', 'ui.academy.lineageentry.title', 'ui.academy.awakenview.title', 'ui.academy.settle.rating', 'ui.stat.str']) {
                assert.isTrue(typeof main[key] === 'string', `${locale} 主檔有 ${key}`);
            }
        }
        const zh = readJson<Record<string, string>>(path.join(I18N, 'parts', 'GRADSCR.zh-TW.json'));
        for (const key of keys) assert.equals(GRAD_SCREEN_FALLBACK_ZH_TW[key], zh[key], `zh-TW ${key}`);
        const index = readJson<{ parts: string[] }>(path.join(I18N, 'parts', 'index.json'));
        assert.isTrue(index.parts.indexOf('GRADSCR') >= 0, 'parts/index.json 已登記');
    });

    return suite;
}
