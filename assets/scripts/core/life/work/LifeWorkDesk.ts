/**
 * LifeWorkDesk — 打工的唯一結算入口：檢查能不能打工 → 判定結果 → 發工錢 → 記次數、加技能經驗並存檔。
 * 純邏輯，不依賴 cc。每個場景建一個；畫面只要呼叫 work()，再照結果播動作、台詞與發事件。
 */
import { GUILD_VENUE_ID, guildErrandDone } from './GuildErrand';
import { isAdultId } from '../../systems/AdultGate';
import type { EnergyLevel } from '../LifeEnergy';
import { consumePracticeQuota, practiceRemaining } from '../LifeSkillPracticeQuota';
import type { PracticeQuotaConfig, PracticeQuotaState } from '../LifeSkillPracticeQuota';
import { LIFE_WORK, rollLifeWork, workJobOf, workPerSeasonOf } from './LifeWork';
import type { LifeWorkFile, LifeWorkGrade, LifeWorkResult, LifeWorker } from './LifeWork';
import type { LifePurse } from './LifePurse';
import type { SeasonWorkLine } from './GeneralShift';

/** 不能打工的原因；顯示文字的翻譯鍵為 life.work.no.<原因> */
export type LifeWorkBlock = 'no_job' | 'closed' | 'busy' | 'tired' | 'quota';

export interface LifeWorkDeskPort {
    readonly purse: LifePurse;
    readonly rng: () => number;
    /** 正在出征、出任務、出巡、上學府的人不能打工；由共用的武將行程回答 */
    readonly isBusy: (generalId: string) => boolean;
    /** 本季打工次數（session.lifeWorkQuota） */
    readonly quota: () => PracticeQuotaState;
    /** 寫回次數與經驗並存檔（session.commitLifeWork） */
    readonly commit: (generalId: string, skillId: string, exp: number, quota: PracticeQuotaState) => void;
    /** 行會雜差（第一年）：silver 回 null＝不開放；pay 付家族銀兩 */
    readonly errand?: { readonly silver: () => number | null; readonly pay: (silver: number) => boolean };
    /** 壓住存檔到回傳的函式被呼叫：工錢和次數要落在同一筆 */
    readonly hold?: () => () => Promise<void>;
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
    | { readonly ok: true; readonly result: LifeWorkResult; readonly left: number };

/** 事件的時間欄位，由場景提供 */
export interface LifeWorkMoment {
    readonly season: number;
    readonly slotSeq: number;
    readonly atSec: number;
    readonly causeId?: string | null;
}

/** 小遊戲成績 0/1/2 對應的打工結果 */
const MINI_GRADES: readonly LifeWorkGrade[] = ['flop', 'ok', 'great'];

export class LifeWorkDesk {
    public constructor(private readonly port: LifeWorkDeskPort, private readonly file: LifeWorkFile = LIFE_WORK) {}

    /** 這家店的次數上限（店有填 perSeason 用店的，否則全域） */
    private limitsOf(venueId: string): PracticeQuotaConfig {
        const n = workPerSeasonOf(venueId, this.file);
        return { perGeneralPerSeason: n, protagonistPerSeason: n };
    }

    private errandSilver(): number | null {
        return this.port.errand?.silver() ?? null;
    }

    /** 這位武將本季還能打工幾次（不指定店＝用全域上限） */
    public left(generalId: string, seasonKey: string, venueId?: string): number {
        if (venueId === GUILD_VENUE_ID && guildErrandDone(this.port.quota(), seasonKey)) return 0;
        const limits = this.limitsOf(venueId ?? '');
        return practiceRemaining(this.port.quota(), seasonKey, generalId, limits);
    }

    /** 能打工回 null，否則回原因（給按鈕變灰用）。closed＝第一次發薪前，還不能付工錢 */
    public blockOf(req: LifeWorkRequest): LifeWorkBlock | null {
        const id = req.worker.generalId;
        if (!workJobOf(req.venueId, this.file) || !id) return 'no_job';
        const errand = req.venueId === GUILD_VENUE_ID;
        if (errand && this.errandSilver() === null) return 'no_job';
        // 未成年不能進酒館打工
        if (req.venueId === 'mkt_tavern' && !isAdultId(id)) return 'no_job';
        if (!errand && !this.port.purse.ready) return 'closed';
        if (this.port.isBusy(id)) return 'busy';
        if (req.energy === 'exhausted') return 'tired';
        return this.left(id, req.seasonKey, req.venueId) > 0 ? null : 'quota';
    }

    /** 小遊戲打完的結算；null＝中途離開，不結算、不扣次數 */
    public workMini(req: LifeWorkRequest, played: { readonly grade: 0 | 1 | 2 } | null): LifeWorkOutcome | null {
        return played ? this.work(req, MINI_GRADES[played.grade]) : null;
    }

    /**
     * 換季自動上班的工錢：一樣走 purse.earn，不扣親派次數。經驗整批交給 commitExp 一次（不逐人存檔）。
     * 經濟資料還沒建立時什麼都不做。回傳已結算的明細。
     */
    public workAuto(lines: readonly SeasonWorkLine[], commitExp: (lines: readonly SeasonWorkLine[]) => void): SeasonWorkLine[] {
        if (!this.port.purse.ready) return [];
        for (const line of lines) this.port.purse.earn(line.generalId, line.gold);
        commitExp(lines);
        return [...lines];
    }

    public work(req: LifeWorkRequest, forced?: LifeWorkGrade): LifeWorkOutcome {
        const reason = this.blockOf(req);
        if (reason) return { ok: false, reason };
        const result = rollLifeWork(req.venueId, req.worker, this.port.rng, this.file, forced);
        const id = req.worker.generalId;
        if (!result) return { ok: false, reason: 'no_job' };
        const silver = req.venueId === GUILD_VENUE_ID ? this.errandSilver() : null;
        // 工錢和次數寫同一筆：分開落盤時中途關掉，雜差銀兩可以再領
        const release = this.port.hold?.();
        try {
            const paid = silver === null ? this.port.purse.earn(id, result.gold) : this.port.errand!.pay(silver);
            if (!paid) return { ok: false, reason: 'closed' };
            let quota = consumePracticeQuota(this.port.quota(), req.seasonKey, id, this.limitsOf(req.venueId)).state;
            // 雜差整隊每季一次：另記一筆店的次數
            if (silver !== null) quota = consumePracticeQuota(quota, req.seasonKey, GUILD_VENUE_ID, this.limitsOf(req.venueId)).state;
            this.port.commit(id, result.skillId, result.exp, quota);
            return { ok: true, result: silver === null ? result : { ...result, gold: silver }, left: this.left(id, req.seasonKey, req.venueId) };
        } finally {
            void release?.();
        }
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
        extra: { jobId: result.venueId, grade: result.grade, lineKey: result.lineKey, storyKey: result.storyKey ?? '', act: result.act, skill: result.skillId },
    };
}
