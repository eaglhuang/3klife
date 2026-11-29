// @spec-source → Q版閒置武將季初提案規格書 QLIFE-04；PROG-2-10347
/**
 * IdleProposalHost.ts — 閒置提案的宿主：持有帳本、技能經驗、精力，串接占用／友誼框架（純邏輯，不依賴 cc）
 *
 * GameSession 只需提供 IdleHostDeps（名冊、占用、友誼），其餘規則都在這裡與 idle-proposals.json。
 * 流程：view/pendingIds（必要時當季首次擲骰）→ answer（准了＝占用＋好感）→ settleAll（換季結算並釋放占用）。
 */
import profileData from '../../../resources/data/life-profile.json';
import scenesData from '../../../resources/data/life-scenes.json';
import { resolveProfile } from './LifeFactors';
import { LifeEnergyBook } from './LifeEnergy';
import { DEFAULT_LIFE_SKILLS, LifeSkillBook, type LifeSkillsConfig } from './LifeSkills';
import {
    DEFAULT_IDLE_PROPOSALS, IdleProposalLedger, normalizeIdleProposalSave, proposalLine, replyLine, rollIdleProposals, settleIdleProposal,
    type IdleCandidate, type IdleNames, type IdlePersonality, type IdleProposal, type IdleProposalSave, type IdleProposalsConfig, type IdleSettleResult,
} from './IdleProposals';
import type { LifeProfileFile } from './types';

const PROFILE = profileData as unknown as LifeProfileFile;
const SCENE_IDS: string[] = ((scenesData as unknown as { scenes: Array<{ id: string }> }).scenes).map(s => s.id);

/** 名冊上的一位成人武將（呼叫端已排除不可部署者） */
export interface IdleGeneralView {
    id: string;
    name: string;
    personality: IdlePersonality;
    stats: Record<string, number>;
}

export interface IdleHostDeps {
    season(): number;
    /** 可參與的成人武將；孩童、死亡、被囚、培育中等已排除 */
    adults(): IdleGeneralView[];
    /** 任何來源（出征、任務、派遣、學府、哺乳…）都算忙 */
    isBusy(generalId: string): boolean;
    /** 登記占用；失敗（衝突）回 false */
    acquire(generalId: string, refId: string, since: number, until: number): boolean;
    release(generalId: string, refId: string): void;
    pairFriendship(a: string, b: string): number;
    applyPairFriendship(a: string, b: string, actionId: string): void;
    /** 玩家採納提案的好感（走友誼框架） */
    applyAdopted(generalId: string, actionId: string): void;
    /** 場景／技能顯示名（走 i18n）；沒給就回 id */
    nameOf?(kind: 'scene' | 'skill', id: string): string;
}

export interface IdleProposalView {
    proposal: IdleProposal;
    generalName: string;
    text: string;
    acceptLabel: string;
    declineLabel: string;
}

export interface IdleAnswerResult {
    ok: boolean;
    reason?: 'none' | 'busy' | 'partner-busy';
    reply: string;
}

export const idleRefId = (season: number, generalId: string): string => `idle:${season}:${generalId}`;

export class IdleProposalHost {
    public readonly ledger = new IdleProposalLedger();
    public readonly skills: LifeSkillBook;
    public readonly energy: LifeEnergyBook;

    public constructor(
        private readonly _deps: IdleHostDeps,
        private readonly _cfg: IdleProposalsConfig = DEFAULT_IDLE_PROPOSALS,
        private readonly _skillCfg: LifeSkillsConfig = DEFAULT_LIFE_SKILLS,
        save?: unknown,
    ) {
        const s = normalizeIdleProposalSave(save);
        this.skills = new LifeSkillBook(_skillCfg, undefined, s?.skills);
        this.energy = new LifeEnergyBook(undefined, s?.energy);
        if (s) this.ledger.restore(s.ledger);
    }

    private _name(id: string): string { return this._deps.adults().find(g => g.id === id)?.name ?? id; }

    private _names(p: IdleProposal): IdleNames {
        const nm = this._deps.nameOf;
        return {
            general: this._name(p.generalId),
            ...(p.sceneId ? { scene: nm ? nm('scene', p.sceneId) : p.sceneId } : {}),
            ...(p.skillId ? { skill: nm ? nm('skill', p.skillId) : p.skillId } : {}),
            ...(p.partnerId ? { partner: this._name(p.partnerId) } : {}),
        };
    }

    private _hobbyOf(g: IdleGeneralView): string[] {
        return this._skillCfg.skills.filter(s => this.skills.isHobby(g.id, s.id, g.stats)).map(s => s.id);
    }

    /** 當季首次呼叫時擲骰並寫入帳本；之後（含讀檔後）原樣回傳，不重抽。 */
    public ensureSeason(): readonly IdleProposal[] {
        const season = this._deps.season();
        return this.ledger.ensure(season, () => {
            const adults = this._deps.adults();
            const candidates: IdleCandidate[] = adults.filter(g => !this._deps.isBusy(g.id)).map(g => {
                const prof = resolveProfile(PROFILE, g.id);
                return {
                    id: g.id,
                    personality: g.personality,
                    sociability: prof.sociability,
                    energyLevel: this.energy.level(g.id),
                    skillLevels: this.skills.levels(g.id, g.stats),
                    hobby: this._hobbyOf(g),
                    affinityScene: prof.affinityScene,
                };
            });
            return rollIdleProposals(this._cfg, this._skillCfg, {
                season, candidates, sceneIds: SCENE_IDS,
                visitTargets: adults.map(g => g.id),
                pairFriendship: (a, b) => this._deps.pairFriendship(a, b),
            });
        });
    }

    /** 本季還在等回覆的提案武將 id（大廳頭頂掛標記用） */
    public pendingIds(): string[] {
        this.ensureSeason();
        return this.ledger.entries().filter(e => e.status === 'pending').map(e => e.generalId);
    }

    /** 點到該武將時的泡泡內容；沒有待回覆提案回 null */
    public view(generalId: string): IdleProposalView | null {
        this.ensureSeason();
        const p = this.ledger.pendingFor(generalId);
        const g = this._deps.adults().find(x => x.id === generalId);
        if (!p || !g) return null;
        return { proposal: { ...p }, generalName: g.name, text: proposalLine(this._cfg, p, g.personality, this._names(p)), acceptLabel: this._cfg.labels.accept, declineLabel: this._cfg.labels.decline };
    }

    /** 玩家回覆。准了：占用（本人＋約的同好）、記好感；下次吧：沒有任何懲罰，同季不再問。 */
    public answer(generalId: string, accept: boolean): IdleAnswerResult {
        this.ensureSeason();
        const p = this.ledger.pendingFor(generalId);
        if (!p) return { ok: false, reason: 'none', reply: '' };
        if (!accept) {
            this.ledger.answer(generalId, 'declined');
            return { ok: true, reply: replyLine(this._cfg, false, p.lineIdx) };
        }
        const refId = idleRefId(p.season, generalId);
        const partner = p.type === 'pair' ? p.partnerId : undefined;
        if (this._deps.isBusy(generalId)) { this.ledger.answer(generalId, 'failed'); return { ok: false, reason: 'busy', reply: '' }; }
        if (partner && this._deps.isBusy(partner)) { this.ledger.answer(generalId, 'failed'); return { ok: false, reason: 'partner-busy', reply: '' }; }
        if (!this._deps.acquire(generalId, refId, p.season, p.season + 1)) { this.ledger.answer(generalId, 'failed'); return { ok: false, reason: 'busy', reply: '' }; }
        if (partner && !this._deps.acquire(partner, refId, p.season, p.season + 1)) {
            this._deps.release(generalId, refId);
            this.ledger.answer(generalId, 'failed');
            return { ok: false, reason: 'partner-busy', reply: '' };
        }
        this.ledger.answer(generalId, 'accepted');
        this._deps.applyAdopted(generalId, this._cfg.adoptedAction);
        return { ok: true, reply: replyLine(this._cfg, true, p.lineIdx) };
    }

    /** 換季：結算所有已准的提案、釋放占用；回報供季報顯示。 */
    public settleAll(): IdleSettleResult[] {
        const out: IdleSettleResult[] = [];
        for (const p of this.ledger.accepted()) {
            const r = settleIdleProposal(this._cfg, p, { skills: this.skills, energy: this.energy, applyPairFriendship: (a, b, act) => this._deps.applyPairFriendship(a, b, act) }, this._names(p));
            const refId = idleRefId(p.season, p.generalId);
            this._deps.release(p.generalId, refId);
            if (p.type === 'pair' && p.partnerId) this._deps.release(p.partnerId, refId);
            this.ledger.markSettled(p.generalId);
            out.push(r);
        }
        return out;
    }

    public save(): IdleProposalSave | null {
        return normalizeIdleProposalSave({ ledger: this.ledger.snapshot(), skills: this.skills.snapshot(), energy: this.energy.snapshot() });
    }
}
