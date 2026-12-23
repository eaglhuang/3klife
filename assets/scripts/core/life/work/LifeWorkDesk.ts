/**
 * LifeWorkDesk — 打工的唯一結算入口：檢查能不能打工 → 判定結果 → 發工錢 → 加技能經驗 → 記次數。
 * 純邏輯，不依賴 cc。每個場景建一個；畫面只要呼叫 work()，再照結果播動作、台詞與發事件。
 *
 * 每季次數目前只在記憶體：存檔欄位要使用者核准後才加。quotaState 可取出、可帶入，到時接上即可。
 */
import type { EnergyLevel } from '../LifeEnergy';
import { consumePracticeQuota, normalizePracticeQuota, practiceRemaining } from '../LifeSkillPracticeQuota';
import type { PracticeQuotaConfig, PracticeQuotaState } from '../LifeSkillPracticeQuota';
import { LIFE_WORK, rollWork, workJobOf } from './LifeWork';
import type { LifeWorkFile, LifeWorkResult, LifeWorker } from './LifeWork';
import type { LifePurse } from './LifePurse';

/** 不能打工的原因；顯示文字的翻譯鍵為 life.work.no.<原因> */
export type LifeWorkBlock = 'no_job' | 'tired' | 'quota';

export interface LifeWorkDeskPort {
    readonly purse: LifePurse;
    readonly rng: () => number;
    /** 加技能經驗（接 session.applyLifeSkillPractice） */
    readonly practice: (generalId: string, skillId: string, exp: number) => void;
}

export interface LifeWorkRequest {
    readonly venueId: string;
    readonly worker: LifeWorker;
    readonly energy?: EnergyLevel;
    /** 季別鍵（seasonKeyOf(year, season)） */
    readonly seasonKey: string;
}

export type LifeWorkOutcome =
    | { readonly ok: false; readonly reason: LifeWorkBlock }
    | { readonly ok: true; readonly result: LifeWorkResult; readonly pay: 'paid' | 'pending'; readonly left: number };

/** 事件的時間欄位，由場景提供 */
export interface LifeWorkMoment {
    readonly season: number;
    readonly slotSeq: number;
    readonly atSec: number;
    readonly causeId?: string | null;
}

export class LifeWorkDesk {
    private quota: PracticeQuotaState;
    private readonly limits: PracticeQuotaConfig;

    public constructor(private readonly port: LifeWorkDeskPort, savedQuota: unknown = null, private readonly file: LifeWorkFile = LIFE_WORK) {
        this.quota = normalizePracticeQuota(savedQuota);
        this.limits = { perGeneralPerSeason: file.perSeason, protagonistPerSeason: file.perSeason };
    }

    public get quotaState(): PracticeQuotaState {
        return this.quota;
    }

    /** 這位武將本季還能打工幾次 */
    public left(generalId: string, seasonKey: string): number {
        return practiceRemaining(this.quota, seasonKey, generalId, this.limits);
    }

    /** 能打工回 null，否則回原因（給按鈕變灰用） */
    public blockOf(req: LifeWorkRequest): LifeWorkBlock | null {
        if (!workJobOf(req.venueId, this.file) || !req.worker.generalId) return 'no_job';
        if (req.energy === 'exhausted') return 'tired';
        return this.left(req.worker.generalId, req.seasonKey) > 0 ? null : 'quota';
    }

    public work(req: LifeWorkRequest): LifeWorkOutcome {
        const reason = this.blockOf(req);
        if (reason) return { ok: false, reason };
        const result = rollWork(req.venueId, req.worker, this.port.rng, this.file);
        if (!result) return { ok: false, reason: 'no_job' };
        const id = req.worker.generalId;
        this.quota = consumePracticeQuota(this.quota, req.seasonKey, id, this.limits).state;
        const pay = this.port.purse.earn(id, result.gold) === 'paid' ? 'paid' : 'pending';
        this.port.practice(id, result.skillId, result.exp);
        return { ok: true, result, pay, left: this.left(id, req.seasonKey) };
    }
}

/** 生活圈共用事件（LifeHappeningInput，kind 'work'）；只放代號。工錢已結算，讀的人不可再加一次 */
export function workHappening(result: LifeWorkResult, at: LifeWorkMoment) {
    return {
        kind: 'work' as const,
        weight: 'small' as const,
        actorId: result.generalId,
        targetId: null,
        outcome: result.grade === 'flop' ? 'fail' as const : 'success' as const,
        sceneId: result.venueId,
        season: at.season,
        slotSeq: at.slotSeq,
        atSec: at.atSec,
        causeId: at.causeId ?? null,
        reason: result.quirkId ? `work.quirk.${result.quirkId}` : `work.${result.grade}`,
        effects: { gold: result.gold },
        extra: { jobId: result.venueId, grade: result.grade, lineKey: result.lineKey, act: result.act, skill: result.skillId },
    };
}
