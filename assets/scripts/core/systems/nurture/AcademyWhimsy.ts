// @spec-source → 學府怪答案與童言圖鑑規格書.md (doc_spec_1500)
/**
 * AcademyWhimsy — 學府怪答案（童言圖鑑）× 傳承爆發加成（純邏輯，不依賴 cc）。
 *
 * - 考核節點擲骰決定要不要出怪考卷；種子走 deriveRngSeed（孩子 id＋incarnation＋考核回合），存讀檔不重抽。
 * - 玩家二選一（斥為胡言／默默收下），兩種都收錄進童言圖鑑。
 * - 該學年的怪考卷數換成「靈光乍現」，加進傳承爆發觸發率；與相性、生活白因子等合計受 burstBonusCap 限制。
 * - 畢業時若累計份數與命紋段數達標，解鎖隱藏白因子「異想」。
 * - 設定來自 assets/resources/data/academy-whimsy-config.json；缺欄位或型別不對一律 fail-fast（丟錯）。
 *
 * Unity 對照：像一份 ScriptableObject 設定＋一組無副作用的規則函式，狀態是可序列化的純資料。
 */
import { DeterministicRngSession, deriveRngSeed } from '../../../shared/foundation/DeterministicRng';
import type { AcademyGrade } from './AcademyGraduation';

export const ACADEMY_WHIMSY_JSON = 'data/academy-whimsy-config';

export type WhimsyCategory = 'object' | 'ambition' | 'math';
export type WhimsyChoice = 'scold' | 'keep';

export interface WhimsyEntry {
    id: string;
    category: WhimsyCategory;
    paper: string;
    adult: string;
}

export interface AcademyNpcMentor {
    id: string;
    name: string;
    title: string;
    academyOnly: true;
    inRoster: false;
}

export interface AcademyWhimsyConfig {
    schemaVersion: 1;
    collectionId: string;
    assessmentRounds: readonly number[];
    yearLength: number;
    burstRounds: readonly number[];
    trigger: {
        base: number; selfRaisedBonus: number; resonanceStepPct: number;
        resonanceStepBonus: number; resonanceBonusCap: number; pMin: number; pMax: number;
    };
    choices: {
        scold: { academicExp: number };
        keep: { mentorBond: number; secretHintWeightDelta: number };
    };
    insight: { perPaperBonus: number; cap: number };
    secretHintWeightCap: number;
    burstBonusCap: number;
    duplicateAcademicExp: number;
    whimsyFactor: {
        key: string; color: 'white'; stars: number; minPapers: number; minBeastStage: number;
        /** 戰場效果（暫定，需實測）：該武將第一次施放戰法時 TP 消耗 −tpCut（最低 minTp）；不影響奧義。 */
        battleEffect: { kind: 'firstCastTpCut'; tpCut: number; minTp: number; provisional: boolean };
    };
    familyTalk: { collectionRatio: number; minGraduationGrade: AcademyGrade; requireSecondGen: boolean; unlockEvent: string };
    sageMentors: readonly string[];
    /** 學府專屬 NPC 導師（如司馬徽）：只在學府出場、不入名冊、無戰鬥數值；id 必須同時列在 sageMentors */
    academyNpcs: readonly AcademyNpcMentor[];
    categories: Record<WhimsyCategory, string>;
    entries: readonly WhimsyEntry[];
    texts: {
        popupTitle: string; amiIntro: string; scoldLabel: string; keepLabel: string;
        scoldResult: string; keepResult: string; keepSageResult: Record<string, string>;
        duplicateNote: string; recordedNote: string;
    };
}

/** 學員存檔：whimsy 區塊 */
export interface WhimsyAnswerRecord {
    entryId: string;
    round: number;
    choice: WhimsyChoice;
}

export interface WhimsyState {
    answers: WhimsyAnswerRecord[];
    /** 選「默默收下」的次數 */
    keptCount: number;
    factorUnlocked: boolean;
    /** 已擲出、玩家還沒選的考卷（彈窗中途存檔用） */
    pending?: { entryId: string; round: number };
    /** 下一次傳承爆發的奧義提示權重加成（爆發後清零） */
    secretHintBoost?: number;
}

// ───────────────────────── 設定載入（fail-fast） ─────────────────────────

const GRADE_ORDER: readonly AcademyGrade[] = ['S', 'A', 'B', 'C'];
const CATEGORY_KEYS: readonly WhimsyCategory[] = ['object', 'ambition', 'math'];

function fail(path: string, why: string): never {
    throw new Error(`academy-whimsy-config: ${path} ${why}`);
}
function obj(v: unknown, path: string): Record<string, unknown> {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(path, '必須是物件');
    return v as Record<string, unknown>;
}
function num(v: unknown, path: string, min = 0, max = Number.POSITIVE_INFINITY): number {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(path, `必須是 ${min}～${max} 的數字，收到 ${String(v)}`);
    return v;
}
function str(v: unknown, path: string): string {
    if (typeof v !== 'string' || v.length === 0) fail(path, '必須是非空字串');
    return v;
}
function intList(v: unknown, path: string): number[] {
    if (!Array.isArray(v) || v.length === 0) fail(path, '必須是非空陣列');
    return v.map((x, i) => {
        const n = num(x, `${path}[${i}]`, 1);
        if (!Number.isInteger(n)) fail(`${path}[${i}]`, '必須是整數');
        return n;
    });
}

/** 檢查並整理設定；任何缺漏或型別錯誤都丟錯。 */
export function normalizeWhimsyConfig(raw: unknown): AcademyWhimsyConfig {
    const r = obj(raw, '根');
    if (r.schemaVersion !== 1) fail('schemaVersion', '必須是 1');
    const t = obj(r.trigger, 'trigger');
    const ch = obj(r.choices, 'choices');
    const scold = obj(ch.scold, 'choices.scold');
    const keep = obj(ch.keep, 'choices.keep');
    const ins = obj(r.insight, 'insight');
    const wf = obj(r.whimsyFactor, 'whimsyFactor');
    const be = obj(wf.battleEffect, 'whimsyFactor.battleEffect');
    if (be.kind !== 'firstCastTpCut') fail('whimsyFactor.battleEffect.kind', '必須是 firstCastTpCut');
    const ft = obj(r.familyTalk, 'familyTalk');
    const cats = obj(r.categories, 'categories');
    const tx = obj(r.texts, 'texts');
    const sage = obj(tx.keepSageResult, 'texts.keepSageResult');
    if (!Array.isArray(r.entries) || r.entries.length === 0) fail('entries', '必須是非空陣列');
    const seen = new Set<string>();
    const entries: WhimsyEntry[] = r.entries.map((e, i) => {
        const o = obj(e, `entries[${i}]`);
        const id = str(o.id, `entries[${i}].id`);
        if (seen.has(id)) fail(`entries[${i}].id`, `重複：${id}`);
        seen.add(id);
        const category = str(o.category, `entries[${i}].category`) as WhimsyCategory;
        if (!CATEGORY_KEYS.includes(category)) fail(`entries[${i}].category`, `不認得：${category}`);
        return { id, category, paper: str(o.paper, `entries[${i}].paper`), adult: str(o.adult, `entries[${i}].adult`) };
    });
    for (const c of CATEGORY_KEYS) {
        if (!entries.some((e) => e.category === c)) fail('entries', `類別 ${c} 沒有任何題目`);
    }
    const grade = str(ft.minGraduationGrade, 'familyTalk.minGraduationGrade') as AcademyGrade;
    if (!GRADE_ORDER.includes(grade)) fail('familyTalk.minGraduationGrade', `不認得：${grade}`);
    const pMin = num(t.pMin, 'trigger.pMin', 0, 1);
    const pMax = num(t.pMax, 'trigger.pMax', 0, 1);
    if (pMin > pMax) fail('trigger', 'pMin 不可大於 pMax');
    const sageMentors = Array.isArray(r.sageMentors) ? r.sageMentors.map((s, i) => str(s, `sageMentors[${i}]`)) : fail('sageMentors', '必須是陣列');
    const npcRaw = Array.isArray(r.academyNpcs) ? r.academyNpcs : fail('academyNpcs', '必須是陣列');
    const npcIds = new Set<string>();
    const academyNpcs: AcademyNpcMentor[] = npcRaw.map((n, i) => {
        const o = obj(n, `academyNpcs[${i}]`);
        const id = str(o.id, `academyNpcs[${i}].id`);
        if (npcIds.has(id)) fail(`academyNpcs[${i}].id`, `重複：${id}`);
        npcIds.add(id);
        if (!sageMentors.includes(id)) fail(`academyNpcs[${i}].id`, `必須同時列在 sageMentors：${id}`);
        if (o.academyOnly !== true) fail(`academyNpcs[${i}].academyOnly`, '必須是 true（只在學府出場）');
        if (o.inRoster !== false) fail(`academyNpcs[${i}].inRoster`, '必須是 false（不入名冊）');
        for (const k of ['stats', 'hp', 'str', 'int', 'lea', 'pol', 'cha', 'luk', 'skills', 'troopAptitude']) {
            if (k in o) fail(`academyNpcs[${i}].${k}`, '學府 NPC 不可有戰鬥數值');
        }
        return { id, name: str(o.name, `academyNpcs[${i}].name`), title: str(o.title, `academyNpcs[${i}].title`), academyOnly: true, inRoster: false };
    });
    const keepSage: Record<string, string> = {};
    for (const id of sageMentors) keepSage[id] = str(sage[id], `texts.keepSageResult.${id}`);
    const yearLength = num(r.yearLength, 'yearLength', 1);
    const burstRounds = intList(r.burstRounds, 'burstRounds');
    // 傳承爆發只在第二學年起的學年開春（每學年第一回合）；第一學年不爆發。
    burstRounds.forEach((b, i) => {
        if (b <= yearLength || (b - 1) % yearLength !== 0) {
            fail(`burstRounds[${i}]`, `必須是第二學年以後的開春回合（yearLength=${yearLength}），收到 ${b}`);
        }
    });
    return {
        schemaVersion: 1,
        collectionId: str(r.collectionId, 'collectionId'),
        assessmentRounds: intList(r.assessmentRounds, 'assessmentRounds'),
        yearLength,
        burstRounds,
        trigger: {
            base: num(t.base, 'trigger.base', 0, 1),
            selfRaisedBonus: num(t.selfRaisedBonus, 'trigger.selfRaisedBonus', 0, 1),
            resonanceStepPct: num(t.resonanceStepPct, 'trigger.resonanceStepPct', 1, 100),
            resonanceStepBonus: num(t.resonanceStepBonus, 'trigger.resonanceStepBonus', 0, 1),
            resonanceBonusCap: num(t.resonanceBonusCap, 'trigger.resonanceBonusCap', 0, 1),
            pMin, pMax,
        },
        choices: {
            scold: { academicExp: num(scold.academicExp, 'choices.scold.academicExp') },
            keep: {
                mentorBond: num(keep.mentorBond, 'choices.keep.mentorBond'),
                secretHintWeightDelta: num(keep.secretHintWeightDelta, 'choices.keep.secretHintWeightDelta'),
            },
        },
        insight: { perPaperBonus: num(ins.perPaperBonus, 'insight.perPaperBonus', 0, 1), cap: num(ins.cap, 'insight.cap', 0, 1) },
        secretHintWeightCap: num(r.secretHintWeightCap, 'secretHintWeightCap'),
        burstBonusCap: num(r.burstBonusCap, 'burstBonusCap', 0, 1),
        duplicateAcademicExp: num(r.duplicateAcademicExp, 'duplicateAcademicExp'),
        whimsyFactor: {
            key: str(wf.key, 'whimsyFactor.key'), color: 'white',
            stars: num(wf.stars, 'whimsyFactor.stars', 1, 5),
            minPapers: num(wf.minPapers, 'whimsyFactor.minPapers', 1),
            minBeastStage: num(wf.minBeastStage, 'whimsyFactor.minBeastStage', 1, 3),
            battleEffect: {
                kind: 'firstCastTpCut', tpCut: num(be.tpCut, 'whimsyFactor.battleEffect.tpCut', 0),
                minTp: num(be.minTp, 'whimsyFactor.battleEffect.minTp', 0), provisional: be.provisional !== false,
            },
        },
        familyTalk: {
            collectionRatio: num(ft.collectionRatio, 'familyTalk.collectionRatio', 0, 1),
            minGraduationGrade: grade,
            requireSecondGen: ft.requireSecondGen === true,
            unlockEvent: str(ft.unlockEvent, 'familyTalk.unlockEvent'),
        },
        sageMentors,
        academyNpcs,
        categories: {
            object: str(cats.object, 'categories.object'),
            ambition: str(cats.ambition, 'categories.ambition'),
            math: str(cats.math, 'categories.math'),
        },
        entries,
        texts: {
            popupTitle: str(tx.popupTitle, 'texts.popupTitle'),
            amiIntro: str(tx.amiIntro, 'texts.amiIntro'),
            scoldLabel: str(tx.scoldLabel, 'texts.scoldLabel'),
            keepLabel: str(tx.keepLabel, 'texts.keepLabel'),
            scoldResult: str(tx.scoldResult, 'texts.scoldResult'),
            keepResult: str(tx.keepResult, 'texts.keepResult'),
            keepSageResult: keepSage,
            duplicateNote: str(tx.duplicateNote, 'texts.duplicateNote'),
            recordedNote: str(tx.recordedNote, 'texts.recordedNote'),
        },
    };
}

let _config: AcademyWhimsyConfig | null = null;

/** 套用 JSON 設定；格式不對會丟錯（fail-fast），不退回預設。 */
export function configureAcademyWhimsy(raw: unknown): void {
    _config = normalizeWhimsyConfig(raw);
}

export function academyWhimsyConfig(): AcademyWhimsyConfig {
    if (!_config) throw new Error('academy-whimsy-config 尚未載入（請先呼叫 configureAcademyWhimsy）');
    return _config;
}

export function resetAcademyWhimsy(): void {
    _config = null;
}

// ───────────────────────── 存檔 ─────────────────────────

export function createWhimsyState(): WhimsyState {
    return { answers: [], keptCount: 0, factorUnlocked: false };
}

// ───────────────────────── 觸發 ─────────────────────────

export function isAssessmentRound(round: number, cfg: AcademyWhimsyConfig = academyWhimsyConfig()): boolean {
    return cfg.assessmentRounds.includes(round);
}

export interface WhimsyTriggerInput {
    /** 第 2 代以後、自家養大的孩子 */
    selfRaised: boolean;
    /** 兩位傳承師的最高生命共鳴率，0～100 */
    maxResonancePct: number;
}

/** P = clamp(base + 自養 + 共鳴每 20% 加 0.03（上限 0.15）, pMin, pMax) */
export function computeWhimsyTriggerP(input: WhimsyTriggerInput, cfg: AcademyWhimsyConfig = academyWhimsyConfig()): number {
    const t = cfg.trigger;
    const steps = Math.floor(Math.max(0, Math.min(100, input.maxResonancePct)) / t.resonanceStepPct);
    const resonance = Math.min(t.resonanceBonusCap, steps * t.resonanceStepBonus);
    const p = t.base + (input.selfRaised ? t.selfRaisedBonus : 0) + resonance;
    return Math.min(t.pMax, Math.max(t.pMin, p));
}

export interface WhimsyRollInput extends WhimsyTriggerInput {
    worldSeed: string;
    childId: string;
    incarnation: number;
    round: number;
}

export interface WhimsyRollResult {
    round: number;
    p: number;
    triggered: boolean;
    entry?: WhimsyEntry;
}

/**
 * 考核節點擲骰。只在考核回合擲；孩子已經選過同一回合的考卷（answers 有該回合）不再擲。
 * 同一組輸入永遠同一結果（讀檔不重抽）。
 */
export function rollWhimsyPaper(input: WhimsyRollInput, state: WhimsyState, cfg: AcademyWhimsyConfig = academyWhimsyConfig()): WhimsyRollResult {
    const p = computeWhimsyTriggerP(input, cfg);
    if (!isAssessmentRound(input.round, cfg) || state.answers.some((a) => a.round === input.round)) {
        return { round: input.round, p, triggered: false };
    }
    const rng = new DeterministicRngSession(deriveRngSeed(input.worldSeed, 'whimsy', input.childId, input.incarnation, input.round));
    const permille = Math.round(p * 1000);
    if (!rng.chance(permille, 1000, 'whimsy-trigger')) return { round: input.round, p, triggered: false };
    const own = new Set(state.answers.map((a) => a.entryId));
    let pool = cfg.entries.filter((e) => !own.has(e.id));
    if (pool.length === 0) pool = [...cfg.entries];
    const entry = pool[rng.nextInt(pool.length, 'whimsy-pick')];
    return { round: input.round, p, triggered: true, entry };
}

// ───────────────────────── 選擇與收錄 ─────────────────────────

export interface WhimsyChoiceContext {
    child: string;
    mentorName: string;
    mentorId?: string;
    /** 這題在父母／傳承師的童言圖鑑裡是否已經有了 */
    alreadyCollected: boolean;
}

export interface WhimsyChoiceEffects {
    academicExp: number;
    mentorBond: number;
    secretHintBoostAdded: number;
    duplicate: boolean;
    /** 要交給 COL 框架 collection.unlock 的收錄指令；重複時為 null */
    collectionUnlock: { collectionId: string; entryId: string } | null;
    /** 玩家看到的結果台詞 */
    line: string;
}

function fill(text: string, vars: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (_m, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export function applyWhimsyChoice(
    state: WhimsyState, entry: WhimsyEntry, round: number, choice: WhimsyChoice,
    ctx: WhimsyChoiceContext, cfg: AcademyWhimsyConfig = academyWhimsyConfig(),
): { state: WhimsyState; effects: WhimsyChoiceEffects } {
    if (state.answers.some((a) => a.round === round)) throw new Error(`第 ${round} 回合的考卷已經處理過`);
    let academicExp = 0;
    let mentorBond = 0;
    let boostAdded = 0;
    let line: string;
    const prevBoost = state.secretHintBoost ?? 0;
    let nextBoost = prevBoost;
    if (choice === 'scold') {
        academicExp = cfg.choices.scold.academicExp;
        line = fill(cfg.texts.scoldResult, { mentor: ctx.mentorName, child: ctx.child });
    } else {
        mentorBond = cfg.choices.keep.mentorBond;
        nextBoost = Math.min(cfg.secretHintWeightCap, prevBoost + cfg.choices.keep.secretHintWeightDelta);
        boostAdded = nextBoost - prevBoost;
        const sage = ctx.mentorId && cfg.sageMentors.includes(ctx.mentorId) ? cfg.texts.keepSageResult[ctx.mentorId] : undefined;
        line = sage ?? fill(cfg.texts.keepResult, { child: ctx.child });
    }
    if (ctx.alreadyCollected) academicExp += cfg.duplicateAcademicExp;
    const next: WhimsyState = {
        answers: [...state.answers, { entryId: entry.id, round, choice }],
        keptCount: state.keptCount + (choice === 'keep' ? 1 : 0),
        factorUnlocked: state.factorUnlocked,
    };
    if (nextBoost > 0) next.secretHintBoost = nextBoost;
    return {
        state: next,
        effects: {
            academicExp, mentorBond, secretHintBoostAdded: boostAdded,
            duplicate: ctx.alreadyCollected,
            collectionUnlock: ctx.alreadyCollected ? null : { collectionId: cfg.collectionId, entryId: entry.id },
            line,
        },
    };
}

/** 收錄要同步計入的神秘圖鑑擁有者：孩子的父母與兩位傳承師（去重，孩子自己不開圖鑑）。 */
export function whimsyCollectionOwners(parentIds: readonly string[], teacherIds: readonly string[]): string[] {
    return Array.from(new Set([...parentIds, ...teacherIds]));
}

// ───────────────────────── 傳承爆發加成 ─────────────────────────

/** 該回合是否為傳承爆發回合（時點由設定檔 burstRounds 決定）。 */
export function isBurstRound(round: number, cfg: AcademyWhimsyConfig = academyWhimsyConfig()): boolean {
    return cfg.burstRounds.includes(round);
}

/** 靈光乍現：該學年（爆發前 yearLength 回合內）每份怪考卷 +perPaperBonus，上限 cap。 */
export function insightBurstBonus(state: WhimsyState, burstRound: number, cfg: AcademyWhimsyConfig = academyWhimsyConfig()): number {
    const from = burstRound - cfg.yearLength;
    const n = state.answers.filter((a) => a.round >= from && a.round < burstRound).length;
    return Math.min(cfg.insight.cap, n * cfg.insight.perPaperBonus);
}

export interface BurstBonusParts {
    /** 第 9 章傳承相性總修正（可為負） */
    compat: number;
    /** 靈光乍現 */
    insight: number;
    /** 生活白因子（如「靜候」）等其他加成 */
    life: number;
}

/** 所有爆發加成合計後夾上 burstBonusCap；負的相性照扣（不受下限保護，最終 p 另受 pMin／pMax 夾住）。 */
export function capBurstBonus(parts: BurstBonusParts, cfg: AcademyWhimsyConfig = academyWhimsyConfig()): { bonus: number; capped: boolean } {
    const sum = parts.compat + parts.insight + parts.life;
    const capped = sum > cfg.burstBonusCap;
    return { bonus: capped ? cfg.burstBonusCap : sum, capped };
}

/** 取出並清掉「下一次爆發」的奧義提示權重加成。 */
export function consumeSecretHintBoost(state: WhimsyState): { boost: number; state: WhimsyState } {
    const boost = state.secretHintBoost ?? 0;
    if (boost === 0) return { boost: 0, state };
    const next: WhimsyState = { ...state };
    delete next.secretHintBoost;
    return { boost, state: next };
}

// ───────────────────────── 畢業與後期 ─────────────────────────

export interface WhimsyFactor {
    color: 'white';
    key: string;
    stars: number;
    from: string;
    gen: 1;
}

/** 異想的戰場效果：首次施放戰法的 TP 消耗（只 −tpCut、最低 minTp，不低於 0；原本就不到 minTp 者不調）。 */
export function whimsyFirstCastTpCost(baseTp: number, cfg: AcademyWhimsyConfig): number {
    const e = cfg.whimsyFactor.battleEffect;
    return Math.min(baseTp, Math.max(e.minTp, baseTp - e.tpCut));
}

/** 畢業結算：累計份數與命紋段數達標 → 解鎖「異想」（只解一次）。 */
export function evaluateWhimsyFactor(
    state: WhimsyState, beastStage: number, childId: string, cfg: AcademyWhimsyConfig = academyWhimsyConfig(),
): { state: WhimsyState; factor: WhimsyFactor | null } {
    const f = cfg.whimsyFactor;
    if (state.factorUnlocked || state.answers.length < f.minPapers || beastStage < f.minBeastStage) {
        return { state, factor: null };
    }
    return {
        state: { ...state, factorUnlocked: true },
        factor: { color: 'white', key: f.key, stars: f.stars, from: childId, gen: 1 },
    };
}

export interface FamilyTalkInput {
    collectedCount: number;
    isSecondGen: boolean;
    graduationGrade: AcademyGrade;
}

/** 家族密談：圖鑑達標且第二代成材。 */
export function isFamilyTalkUnlocked(input: FamilyTalkInput, cfg: AcademyWhimsyConfig = academyWhimsyConfig()): boolean {
    const ft = cfg.familyTalk;
    if (ft.requireSecondGen && !input.isSecondGen) return false;
    if (GRADE_ORDER.indexOf(input.graduationGrade) > GRADE_ORDER.indexOf(ft.minGraduationGrade)) return false;
    return input.collectedCount >= Math.ceil(cfg.entries.length * ft.collectionRatio);
}
