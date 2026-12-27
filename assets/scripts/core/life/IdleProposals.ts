// @spec-source → Q版閒置武將季初舉手提案規格書 QLIFE-04（見 docs/遊戲規格文件/系統規格書/Q版閒置武將季初提案規格書.md）；PROG-2-10347
/**
 * IdleProposals.ts — 閒置武將每季「舉手」提案：挑人、挑提案、帳本、結算（純邏輯，不依賴 cc）
 *
 * 職責：每季從閒置武將挑 1～3 位，各提 1 件事（練技能／約同好／拜訪／休養）；種子＝(季, 武將 id) 存讀檔不重抽；
 *       帳本記錄回覆（准了／下次吧，同季不再問）；准了的在季末結算技能經驗、精力、配對友誼。
 * 不負責：占用登記（GameSession 走人員占用框架）、友誼寫入（回呼給友誼框架）、泡泡節點（大廳）。
 * Unity 對照：一個帶 ScriptableObject 設定的 ProposalGenerator，加上可序列化的回覆帳本。
 */
import { isLineBlockedFor } from '../systems/AdultGate';
import configData from '../../../resources/data/idle-proposals.json';
import { createLifeRngFor, type LifeRng } from './LifeClock';
import type { EnergyLevel, LifeEnergyBook } from './LifeEnergy';
import type { LifeSkillBook, LifeSkillsConfig, PracticeResult } from './LifeSkills';

export const IDLE_PROPOSAL_TYPES = ['practice', 'pair', 'visit', 'rest'] as const;
export type IdleProposalType = (typeof IDLE_PROPOSAL_TYPES)[number];
export type IdlePersonality = 'Loyal' | 'Brave' | 'Wise' | 'Playful';
const PERSONALITIES: readonly IdlePersonality[] = ['Loyal', 'Brave', 'Wise', 'Playful'];

export interface IdleTypeDef {
    weight: number;
    slots?: number;
    energyEvent: string;
    pairAction?: string;
    needsScene?: boolean;
}

export interface IdleProposalsConfig {
    schema: string;
    minAge: number;
    pickCount: Array<[number, number]>;
    types: Record<IdleProposalType, IdleTypeDef>;
    weights: Record<string, number>;
    personalityMul: Record<IdlePersonality, Record<IdleProposalType, number>>;
    adoptedAction: string;
    occupancyKind: string;
    labels: { accept: string; decline: string };
    lines: Record<IdleProposalType, Record<IdlePersonality, string[]>>;
    /** 被拜訪者的回應，依性別選句；{general}{partner} 代入 */
    visitReplies: { male: string[]; female: string[] };
    doneLines: { accepted: string[]; declined: string[]; settled: Record<IdleProposalType, string> };
}

const WEIGHT_KEYS = ['hobbySkill', 'perSkillLevel', 'sceneAffinityDiv', 'pairShared', 'visitLowFriendBoost', 'tiredRest', 'exhaustedRest', 'freshRest', 'sociabilityBase'];
const BANNED_WORDS = ['AI', '系統', '血統', '遺傳'];

/** 載入即檢查：缺欄位、型別錯、台詞空、含禁用詞一律丟錯（fail-fast）。 */
export function validateIdleProposalsConfig(c: IdleProposalsConfig): IdleProposalsConfig {
    const errs: string[] = [];
    if (c.schema !== 'idle-proposals.v1') errs.push('schema 必須是 idle-proposals.v1');
    if (!(c.minAge >= 0)) errs.push('minAge 必須是非負數');
    if (!Array.isArray(c.pickCount) || c.pickCount.length === 0) errs.push('pickCount 不可為空');
    else {
        const sum = c.pickCount.reduce((a, e) => a + e[1], 0);
        if (Math.abs(sum - 1) > 1e-9) errs.push(`pickCount 機率總和必須為 1（現為 ${sum}）`);
        if (c.pickCount.some(e => !(e[0] >= 1 && e[0] <= 3))) errs.push('pickCount 人數必須在 1～3');
    }
    for (const t of IDLE_PROPOSAL_TYPES) {
        const d = c.types?.[t];
        if (!d) { errs.push(`types.${t} 缺少`); continue; }
        if (!(d.weight >= 0)) errs.push(`types.${t}.weight 必須是非負數`);
        if (typeof d.energyEvent !== 'string' || !d.energyEvent) errs.push(`types.${t}.energyEvent 缺少`);
        if ((t === 'practice' || t === 'pair') && !(d.slots! >= 1)) errs.push(`types.${t}.slots 必須 ≥ 1`);
        if ((t === 'pair' || t === 'visit') && !d.pairAction) errs.push(`types.${t}.pairAction 缺少`);
        for (const p of PERSONALITIES) if (!(c.personalityMul?.[p]?.[t] >= 0)) errs.push(`personalityMul.${p}.${t} 缺少`);
        for (const p of PERSONALITIES) {
            const ls = c.lines?.[t]?.[p];
            if (!Array.isArray(ls) || ls.length === 0) errs.push(`lines.${t}.${p} 至少一句`);
            else for (const l of ls) for (const w of BANNED_WORDS) if (l.indexOf(w) >= 0) errs.push(`lines.${t}.${p} 含禁用詞「${w}」`);
        }
        if (typeof c.doneLines?.settled?.[t] !== 'string') errs.push(`doneLines.settled.${t} 缺少`);
    }
    for (const k of WEIGHT_KEYS) if (typeof c.weights?.[k] !== 'number') errs.push(`weights.${k} 缺少`);
    if (!c.adoptedAction) errs.push('adoptedAction 缺少');
    if (!c.occupancyKind) errs.push('occupancyKind 缺少');
    if (!c.labels?.accept || !c.labels?.decline) errs.push('labels 缺少');
    for (const g of ['male', 'female'] as const) if (!c.visitReplies?.[g]?.length) errs.push(`visitReplies.${g} 至少一句`);
    if (!c.doneLines?.accepted?.length || !c.doneLines?.declined?.length) errs.push('doneLines.accepted/declined 至少一句');
    if (errs.length > 0) throw new Error(`idle-proposals.json 無效：${errs.join('；')}`);
    return c;
}

export const DEFAULT_IDLE_PROPOSALS: IdleProposalsConfig = validateIdleProposalsConfig(configData as unknown as IdleProposalsConfig);

// ───────────────────────── 資料型別 ─────────────────────────

export type IdleProposalStatus = 'pending' | 'accepted' | 'declined' | 'settled' | 'failed';

export interface IdleProposal {
    season: number;
    generalId: string;
    type: IdleProposalType;
    sceneId?: string;
    skillId?: string;
    /** pair＝約的同好；visit＝拜訪對象 */
    partnerId?: string;
    /** 台詞索引（存起來，重讀檔不換句） */
    lineIdx: number;
    status: IdleProposalStatus;
}

/** 候選人（呼叫端已排除出征、占用、孩童）。 */
export interface IdleCandidate {
    id: string;
    personality: IdlePersonality;
    /** 0～100 */
    sociability: number;
    energyLevel: EnergyLevel;
    skillLevels: Record<string, number>;
    hobby: string[];
    affinityScene: Record<string, number>;
}

export interface IdleWorld {
    season: number;
    /** 閒置候選（順序不拘，內部排序） */
    candidates: IdleCandidate[];
    /** 可拜訪的人（名冊成人）；拜訪不要求對方閒置 */
    visitTargets: string[];
    /** life-scenes.json 內實際存在的場景 id */
    sceneIds: string[];
    /** 兩位武將間目前的友誼（-100～100） */
    pairFriendship: (a: string, b: string) => number;
}

// ───────────────────────── 挑人與挑提案 ─────────────────────────

function weightedIndex(ws: number[], rng: LifeRng): number {
    const total = ws.reduce((a, b) => a + b, 0);
    if (total <= 0) return -1;
    let r = rng() * total;
    for (let i = 0; i < ws.length; i++) { r -= ws[i]; if (r < 0) return i; }
    return ws.length - 1;
}

function pickHowMany(cfg: IdleProposalsConfig, rng: LifeRng): number {
    let r = rng();
    for (const [n, p] of cfg.pickCount) { r -= p; if (r < 0) return n; }
    return cfg.pickCount[cfg.pickCount.length - 1][0];
}

function sceneOf(skill: { scenes: string[] }, world: IdleWorld): string | null {
    for (const s of skill.scenes) if (world.sceneIds.indexOf(s) >= 0) return s;
    return null;
}

interface Option { w: number; p: Omit<IdleProposal, 'season' | 'generalId' | 'lineIdx' | 'status'> }

function practiceOption(cfg: IdleProposalsConfig, sk: LifeSkillsConfig, g: IdleCandidate, world: IdleWorld, rng: LifeRng): Option | null {
    if (g.energyLevel === 'exhausted') return null;
    const W = cfg.weights;
    const opts: Option[] = [];
    for (const s of sk.skills) {
        const lv = g.skillLevels[s.id] ?? 0;
        if (lv >= sk.maxLevel) continue;
        for (const scene of s.scenes) {
            if (world.sceneIds.indexOf(scene) < 0) continue;
            const w = 1 + (g.hobby.indexOf(s.id) >= 0 ? W.hobbySkill : 0) + lv * W.perSkillLevel + (g.affinityScene[scene] ?? 0) / W.sceneAffinityDiv;
            opts.push({ w, p: { type: 'practice', skillId: s.id, sceneId: scene } });
        }
    }
    if (opts.length === 0) return null;
    const i = weightedIndex(opts.map(o => o.w), rng);
    const top = Math.max(...opts.map(o => o.w));
    return { w: top, p: opts[i].p };
}

function pairOption(cfg: IdleProposalsConfig, sk: LifeSkillsConfig, g: IdleCandidate, pool: IdleCandidate[], world: IdleWorld, rng: LifeRng): Option | null {
    if (g.energyLevel === 'exhausted') return null;
    const opts: Array<{ w: number; partner: string; skillId: string; sceneId: string }> = [];
    for (const o of pool) {
        if (o.id === g.id || o.energyLevel === 'exhausted') continue;
        let best: { skillId: string; sceneId: string; sum: number } | null = null;
        let shared = 0;
        for (const s of sk.skills) {
            const a = g.skillLevels[s.id] ?? 0;
            const b = o.skillLevels[s.id] ?? 0;
            const scene = sceneOf(s, world);
            if (a < 1 || b < 1 || !scene) continue;
            shared++;
            if (!best || a + b > best.sum) best = { skillId: s.id, sceneId: scene, sum: a + b };
        }
        if (best) opts.push({ w: 0.5 + shared * cfg.weights.pairShared, partner: o.id, skillId: best.skillId, sceneId: best.sceneId });
    }
    if (opts.length === 0) return null;
    const i = weightedIndex(opts.map(o => o.w), rng);
    const o = opts[i];
    return { w: Math.max(...opts.map(x => x.w)), p: { type: 'pair', partnerId: o.partner, skillId: o.skillId, sceneId: o.sceneId } };
}

function visitOption(cfg: IdleProposalsConfig, g: IdleCandidate, world: IdleWorld, rng: LifeRng): Option | null {
    const ts = world.visitTargets.filter(t => t !== g.id).sort();
    if (ts.length === 0) return null;
    // 友誼越低越想去拜訪（提升友誼）：1 + boost × clamp((50 − 友誼) / 50, 0, 2)
    const ws = ts.map(t => 1 + cfg.weights.visitLowFriendBoost * Math.max(0, Math.min(2, (50 - world.pairFriendship(g.id, t)) / 50)));
    const i = weightedIndex(ws, rng);
    return { w: 1, p: { type: 'visit', partnerId: ts[i] } };
}

function restWeight(cfg: IdleProposalsConfig, g: IdleCandidate): number {
    const W = cfg.weights;
    return g.energyLevel === 'exhausted' ? W.exhaustedRest : g.energyLevel === 'tired' ? W.tiredRest : W.freshRest;
}

/**
 * 每季開始呼叫一次：回傳本季的提案（0～3 筆）。
 * 同樣的 (季, 閒置名單) 永遠得到同樣結果：人數與挑人用 (季) 派生的亂數流，各人挑提案用 (季, 武將 id) 派生的亂數流。
 */
export function rollIdleProposals(cfg: IdleProposalsConfig, sk: LifeSkillsConfig, world: IdleWorld): IdleProposal[] {
    const pool = [...world.candidates].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (pool.length === 0) return [];
    const want = Math.min(pickHowMany(cfg, createLifeRngFor('*', world.season, 0, 'idle-count')), pool.length);
    // 挑人：愛交際、累癱的人更常舉手（加權不重複抽樣）
    const pickRng = createLifeRngFor('*', world.season, 0, 'idle-pick');
    const left = [...pool];
    const order: IdleCandidate[] = [];
    while (left.length > 0) {
        const i = weightedIndex(left.map(g => cfg.weights.sociabilityBase + g.sociability / 100 + (g.energyLevel === 'exhausted' ? 1 : 0)), pickRng);
        order.push(left.splice(i, 1)[0]);
    }
    const used = new Set<string>();
    const out: IdleProposal[] = [];
    for (const g of order) {
        if (out.length >= want) break;
        if (used.has(g.id)) continue;
        const rng = createLifeRngFor(g.id, world.season, 0, 'idle-type');
        const free = pool.filter(o => !used.has(o.id));
        const pm = cfg.personalityMul[g.personality] ?? cfg.personalityMul.Loyal;
        const cands: Array<{ w: number; p: Option['p'] }> = [];
        const add = (t: IdleProposalType, o: Option | null): void => {
            if (o) cands.push({ w: cfg.types[t].weight * pm[t] * o.w * (t === 'practice' ? 1 : t === 'rest' ? 1 : cfg.weights.sociabilityBase + g.sociability / 100), p: o.p });
        };
        add('practice', practiceOption(cfg, sk, g, world, rng));
        add('pair', pairOption(cfg, sk, g, free, world, rng));
        add('visit', visitOption(cfg, g, world, rng));
        cands.push({ w: cfg.types.rest.weight * pm.rest * restWeight(cfg, g), p: { type: 'rest' } });
        const pick = cands[Math.max(0, weightedIndex(cands.map(c => c.w), rng))];
        const lines = cfg.lines[pick.p.type][g.personality] ?? cfg.lines[pick.p.type].Loyal;
        used.add(g.id);
        if (pick.p.type === 'pair' && pick.p.partnerId) used.add(pick.p.partnerId);
        out.push({ season: world.season, generalId: g.id, ...pick.p, lineIdx: Math.floor(rng() * lines.length), status: 'pending' });
    }
    return out;
}

// ───────────────────────── 台詞 ─────────────────────────

export interface IdleNames { general?: string; scene?: string; skill?: string; partner?: string }

function fill(tpl: string, n: IdleNames): string {
    return tpl.replace(/\{(\w+)\}/g, (whole, k: string) => {
        const v = k === 'name' ? n.general : k === 'scene' ? n.scene : k === 'skill' ? n.skill : k === 'partner' ? n.partner : undefined;
        return v ?? whole;
    });
}

/** 提案泡泡上的白話台詞（依個性、提案類型）。 */
export function proposalLine(cfg: IdleProposalsConfig, p: IdleProposal, personality: IdlePersonality, n: IdleNames): string {
    const ls = cfg.lines[p.type][personality] ?? cfg.lines[p.type].Loyal;
    // 邀酒這類句子：開口的人與被邀的對象都要滿 18；擋下就往後挑同一池的下一句
    const people = p.type === 'pair' || p.type === 'visit' ? [p.generalId, p.partnerId ?? ''] : [p.generalId];
    for (let i = 0; i < ls.length; i++) {
        const line = fill(ls[(p.lineIdx + i) % ls.length], n);
        if (!people.some((id) => isLineBlockedFor(id, line))) return line;
    }
    return '';
}

/** 回覆後武將的一句反應；idx 由呼叫端給（例如 lineIdx），避免每次同一句。 */
export function replyLine(cfg: IdleProposalsConfig, accepted: boolean, idx: number): string {
    const ls = accepted ? cfg.doneLines.accepted : cfg.doneLines.declined;
    return ls[Math.abs(idx) % ls.length];
}

/** 被拜訪者回的一句；gender 為 'female' 走女句，其餘走男句。 */
export function visitReplyLine(cfg: IdleProposalsConfig, gender: string | undefined, idx: number, n: { general: string; partner: string }): string {
    const ls = gender === 'female' ? cfg.visitReplies.female : cfg.visitReplies.male;
    return ls[Math.abs(idx) % ls.length].replace(/\{general\}/g, n.general).replace(/\{partner\}/g, n.partner);
}

// ───────────────────────── 帳本 ─────────────────────────

export interface IdleLedgerSnapshot { season: number | null; entries: IdleProposal[] }

const STATUSES: readonly IdleProposalStatus[] = ['pending', 'accepted', 'declined', 'settled', 'failed'];

function normalizeEntry(raw: unknown): IdleProposal | null {
    const r = raw as Partial<IdleProposal> | null;
    if (!r || typeof r.generalId !== 'string' || typeof r.season !== 'number') return null;
    if (IDLE_PROPOSAL_TYPES.indexOf(r.type as IdleProposalType) < 0) return null;
    if (STATUSES.indexOf(r.status as IdleProposalStatus) < 0) return null;
    const e: IdleProposal = { season: r.season, generalId: r.generalId, type: r.type as IdleProposalType, lineIdx: Math.max(0, Math.floor(Number(r.lineIdx) || 0)), status: r.status as IdleProposalStatus };
    if (typeof r.sceneId === 'string') e.sceneId = r.sceneId;
    if (typeof r.skillId === 'string') e.skillId = r.skillId;
    if (typeof r.partnerId === 'string') e.partnerId = r.partnerId;
    return e;
}

export class IdleProposalLedger {
    private _season: number | null = null;
    private _entries: IdleProposal[] = [];

    public get season(): number | null { return this._season; }
    public entries(): readonly IdleProposal[] { return this._entries; }

    /** 該季已有帳本就原樣回傳（不重抽）；沒有才呼叫 roll。換季前呼叫端要先結算上一季已准的提案。 */
    public ensure(season: number, roll: () => IdleProposal[]): readonly IdleProposal[] {
        if (this._season === season) return this._entries;
        this._season = season;
        this._entries = roll();
        return this._entries;
    }

    public pendingFor(generalId: string): IdleProposal | null {
        return this._entries.find(e => e.generalId === generalId && e.status === 'pending') ?? null;
    }

    /** 某人本季提案（含已回覆）。 */
    public of(generalId: string): IdleProposal | null {
        return this._entries.find(e => e.generalId === generalId) ?? null;
    }

    /** 只有 pending 能回覆；同季回覆過就不再問。ok=false 時回 null。 */
    public answer(generalId: string, status: 'accepted' | 'declined' | 'failed'): IdleProposal | null {
        const e = this.pendingFor(generalId);
        if (!e) return null;
        e.status = status;
        return e;
    }

    public accepted(): IdleProposal[] { return this._entries.filter(e => e.status === 'accepted'); }

    public markSettled(generalId: string): void {
        const e = this._entries.find(x => x.generalId === generalId && x.status === 'accepted');
        if (e) e.status = 'settled';
    }

    public snapshot(): IdleLedgerSnapshot {
        return { season: this._season, entries: this._entries.map(e => ({ ...e })) };
    }

    public restore(raw: unknown): void {
        const r = raw as Partial<IdleLedgerSnapshot> | null;
        this._season = r && typeof r.season === 'number' ? r.season : null;
        this._entries = r && Array.isArray(r.entries) ? r.entries.map(normalizeEntry).filter((e): e is IdleProposal => e !== null) : [];
    }
}

// ───────────────────────── 結算 ─────────────────────────

export interface IdleSettleDeps {
    skills: LifeSkillBook;
    energy: LifeEnergyBook;
    /** 兩位武將配對友誼寫入（走友誼框架的 actionId） */
    applyPairFriendship: (a: string, b: string, actionId: string) => void;
}

export interface IdleSettleResult {
    generalId: string;
    type: IdleProposalType;
    gained: PracticeResult[];
    partnerGained: PracticeResult[];
    energyBefore: number;
    energyAfter: number;
    levelUps: number;
    text: string;
}

function practiceBlock(book: LifeSkillBook, id: string, sceneId: string, slots: number, level: EnergyLevel): PracticeResult[] {
    const sum = new Map<string, PracticeResult>();
    for (let i = 0; i < slots; i++) {
        for (const r of book.practiceSlot(id, sceneId, { energyLevel: level })) {
            const prev = sum.get(r.skillId);
            sum.set(r.skillId, prev ? { skillId: r.skillId, gained: prev.gained + r.gained, levelBefore: prev.levelBefore, levelAfter: r.levelAfter } : { ...r });
        }
    }
    return Array.from(sum.values());
}

/** 季末結算一筆「已准」的提案：技能經驗（吃愛好、精力、場景）、精力、配對友誼，回報用的摘要。 */
export function settleIdleProposal(cfg: IdleProposalsConfig, p: IdleProposal, deps: IdleSettleDeps, names: IdleNames): IdleSettleResult {
    const def = cfg.types[p.type];
    const before = deps.energy.raw(p.generalId);
    // 精力等級以開始時為準，整季一致
    const level = deps.energy.level(p.generalId);
    let gained: PracticeResult[] = [];
    let partnerGained: PracticeResult[] = [];
    if ((p.type === 'practice' || p.type === 'pair') && p.sceneId) {
        gained = practiceBlock(deps.skills, p.generalId, p.sceneId, def.slots ?? 1, level);
        if (p.type === 'pair' && p.partnerId) {
            partnerGained = practiceBlock(deps.skills, p.partnerId, p.sceneId, def.slots ?? 1, deps.energy.level(p.partnerId));
            deps.energy.applyEvent(p.partnerId, def.energyEvent);
        }
    }
    if ((p.type === 'pair' || p.type === 'visit') && p.partnerId && def.pairAction) {
        deps.applyPairFriendship(p.generalId, p.partnerId, def.pairAction);
    }
    const after = deps.energy.applyEvent(p.generalId, def.energyEvent);
    const levelUps = [...gained, ...partnerGained].filter(r => r.levelAfter > r.levelBefore).length;
    return { generalId: p.generalId, type: p.type, gained, partnerGained, energyBefore: before, energyAfter: after, levelUps, text: fill(cfg.doneLines.settled[p.type], names) };
}

// ───────────────────────── 存檔 ─────────────────────────

/** 存檔欄位：帳本＋精力。技能經驗走共用存檔欄位 lifeSkills，不在這裡。 */
export interface IdleProposalSave {
    ledger: IdleLedgerSnapshot;
    energy: Record<string, number>;
}

/** 讀檔正規化：壞資料丟棄；全空回 null（不寫進存檔）。 */
export function normalizeIdleProposalSave(raw: unknown): IdleProposalSave | null {
    const r = raw as Partial<IdleProposalSave> | null;
    if (!r || typeof r !== 'object') return null;
    const ledger = new IdleProposalLedger();
    ledger.restore(r.ledger);
    const energy: Record<string, number> = {};
    if (r.energy && typeof r.energy === 'object') for (const k of Object.keys(r.energy)) if (typeof r.energy[k] === 'number') energy[k] = r.energy[k];
    const snap = ledger.snapshot();
    if (snap.season === null && Object.keys(energy).length === 0) return null;
    return { ledger: snap, energy };
}
