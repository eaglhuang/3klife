/**
 * OutingSession — 一趟出巡的流程編排（PROG-2-12584 的純邏輯部分，不 import 'cc'）
 *
 * 把卡池、三段流程、盲盒、日記串起來，供畫面面板一步步呼叫：
 *   start → card() → choose(key) / auto() → … → result()
 * 不碰存檔；寫回州郡與經驗由接線端依 result() 的內容決定。
 */
import { OutingCard, OutingCardPool } from './OutingCardPool';
import {
    OUTING_REWARD_MULT, OutingActor, OutingPersonality, OutingRun, autoAdvance, autoPickOption, chooseOption, currentCard,
    isFinished, isKeyCard, revealShift, stageCount, stageKind, startRun, successRate,
} from './OutingStageFlow';
import { BoxReward, MysteryBoxTable, boxKindFor, rollBox } from './MysteryBox';
import { DiaryPanel, buildDiary, returnBubble, skillExpReward } from './OutingLinks';
import type { BoardTask } from './OutingBoard';
import { retreatScale } from './OutingRetreat';
import { eventHighlightOf, eventMoraleOf } from './OutingWriteback';
import type { OutingRouteStop } from './OutingStory';
import { OutingLane, applyLane, forkOpen } from './OutingFork';
import { unitOfTroop } from './OutingReveal';
import { regionIdOf, withRegionCards } from './OutingRegionEvents';
import { mainTroopTypeOf } from '../systems/TigerTally';

export interface OutingResult {
    /** 這次出巡的種子（任務 id＋存檔種子）；盲盒入帳的冪等鍵用 */
    seed: string;
    /** 出巡武將 id（沒有就空字串） */
    actorId: string;
    perfect: boolean;
    wins: number;
    stages: number;
    rewardMult: number;
    box: BoxReward | null;
    diary: DiaryPanel[];
    bubble: string;
    skillExp: number;
    /** 段末撤退：數值獎勵已×0.7、不給盲盒 */
    retreated: boolean;
    /** 玩家主動按撤退（不扣民心）；被迫返回與強制關閉的自動撤退沒有這個旗標 */
    voluntary?: boolean;
    /** 路上事件民心（已夾上限、撤退前的完整量；撤退折扣由結算端處理）；只在記憶體與進行中快照 */
    eventMorale?: number;
    /** 路上事件演出：有成功的大事件（特別演出）／小事件（只演出一句）；不入帳 */
    eventHighlight?: { big: boolean; small: boolean };
    /** 這趟走過的路線（執行期紀錄，不進存檔；總結頁用） */
    route: OutingRouteStop[];
}

export interface OutingOptionView {
    key: string; label: string; labelKey?: string; effectsText: string; boosted: boolean; rate: number;
    /** 揭曉剋制修正（+0.25／-0.25／0）：畫面據此顯示「為什麼變高／變低」，與 rate 同一來源 */
    revealShift: number;
}

const PERSONALITY_MAP: Record<string, OutingPersonality> = { Brave: 'bold', Loyal: 'cautious', Wise: 'crafty', Playful: 'merchant' };

/** 既有武將設定轉成出巡用的角色；缺值用保守預設 */
export function actorFromGeneral(g: {
    id?: string; name?: string; personality?: { type?: string }; str?: number; lea?: number; int?: number; cha?: number;
    troopAptitude?: Readonly<Record<string, string>>;
}): OutingActor {
    return {
        ...(g.id ? { id: g.id } : {}),
        name: g.name ?? '無名',
        personality: PERSONALITY_MAP[g.personality?.type ?? ''] ?? 'cautious',
        stats: { str: g.str ?? 50, lea: g.lea ?? 50, int: g.int ?? 50, cha: g.cha ?? 50 },
        troop: unitOfTroop(mainTroopTypeOf(g.troopAptitude)),
    };
}

export class OutingSession {
    private readonly pool: OutingCardPool;
    private run: OutingRun;
    private _retreated: OutingResult | null = null;

    constructor(
        basePool: OutingCardPool,
        private readonly boxTable: MysteryBoxTable,
        private readonly task: BoardTask,
        private readonly actor: OutingActor,
        private readonly placeName: string,
        saveSeed: string,
        private readonly difficulty: string = 'NORMAL',
        /** 當家與出巡者都成年才給敬酒、邀舞這類選項 */
        adultSocial: boolean = false,
    ) {
        this.pool = withRegionCards(basePool, placeName, adultSocial);
        const region = regionIdOf(placeName);
        this.run = { ...startRun(task.id, saveSeed, task.family, task.distance), ...(region ? { region } : {}) };
    }

    get finished(): boolean { return this._retreated !== null || isFinished(this.run); }
    /** 這趟的追蹤用 id（run.seed） */
    get runId(): string { return this.run.seed; }

    /** 進行中已得數值（強制關遊戲的快照用）；還沒走過一段回 null */
    progress(): { runId: string; wins: number; stages: number; rewardMult: number; eventMorale: number } | null {
        const log = this.run.log;
        if (log.length === 0 || this.finished) return null;
        return { runId: this.run.seed, wins: log.filter(l => l.success).length, stages: log.length, rewardMult: OUTING_REWARD_MULT[this.task.distance], eventMorale: eventMoraleOf(log) };
    }
    /** 路線：每走過一段一站（地名、事件標題、成敗）；只在記憶體 */
    route(): OutingRouteStop[] {
        return this.run.log.map((l) => {
            const c = this.pool.get(l.cardId);
            return {
                stageIndex: l.stageIndex,
                kind: stageKind(this.task.distance, l.stageIndex),
                place: this.placeName,
                title: c?.title ?? l.cardId,
                ...(c?.titleKey ? { titleKey: c.titleKey } : {}),
                success: l.success,
            };
        });
    }

    get stageIndex(): number { return this.run.stageIndex; }
    /** 這趟總段數（近 2、中 3、遠 4） */
    get totalStages(): number { return stageCount(this.task.distance); }
    get actorName(): string { return this.actor.name; }

    card(): OutingCard | null { return currentCard(this.pool, this.run); }

    /** 目前卡的選項（含是否被伏筆強化、預估成功率） */
    options(): OutingOptionView[] {
        const c = this.card();
        if (!c) return [];
        return c.options.map(o => ({
            key: o.key, label: o.label, ...(o.labelKey ? { labelKey: o.labelKey } : {}), effectsText: o.effectsText,
            boosted: o.requires.length > 0 && o.requires.every(t => this.run.tags.indexOf(t) >= 0),
            rate: successRate(this.actor, this.run, o, c),
            revealShift: revealShift(this.actor, this.run, c),
        }));
    }

    isKey(): boolean {
        const c = this.card();
        return !!c && isKeyCard(c, this.actor, this.run);
    }

    /** 最近一段的判定（畫面回饋用，只在記憶體）；還沒走過一段回 null */
    lastStage(): { cardId: string; optionKey: string; success: boolean } | null {
        const l = this.run.log[this.run.log.length - 1];
        return l ? { cardId: l.cardId, optionKey: l.optionKey, success: l.success } : null;
    }

    choose(key: string): void {
        const c = this.card();
        if (!c) return;
        this.run = chooseOption(c, key, this.actor, this.run);
    }

    /** 交給武將：連續自動，遇關鍵卡停下；回傳是否停在關鍵卡 */
    auto(): boolean {
        const r = autoAdvance(this.pool, this.run, this.actor);
        this.run = r.run;
        return r.stoppedAt !== null;
    }

    /** 段與段之間是否該問岔路（畫面應先問、再顯示下一張卡） */
    get laneOpen(): boolean { return this._retreated === null && forkOpen(this.run); }

    /** 岔路：選穩行或險行，只影響下一段的一次判定 */
    chooseLane(lane: OutingLane): void { this.run = applyLane(this.run, lane); }

    /**
     * 交給武將：只替目前這一段自動選一次。關鍵卡不動、回傳 false（畫面應隱藏此鈕）。
     * 舊的 auto() 在關鍵卡上原地不動，畫面重畫後看起來就是「點了沒反應」。
     */
    autoStep(): boolean {
        const c = this.card();
        if (!c || isKeyCard(c, this.actor, this.run)) return false;
        this.run = chooseOption(c, autoPickOption(c, this.actor, this.run).key, this.actor, this.run);
        return true;
    }

    /**
     * 段末撤退：已得數值獎勵×0.7 取整、不給盲盒；只記憶體。
     * 只能在走過至少一段後呼叫；沒有任何已完成段時回 null。
     */
    retreat(): OutingResult | null {
        if (this._retreated) return this._retreated;
        const log = this.run.log;
        if (log.length === 0 || isFinished(this.run)) return null;
        const wins = log.filter(l => l.success).length;
        this._retreated = {
            seed: this.run.seed,
            actorId: this.actor.id ?? '',
            perfect: false, wins, stages: log.length,
            rewardMult: OUTING_REWARD_MULT[this.task.distance],
            box: null,
            diary: buildDiary(this.actor.name, this.placeName, log),
            bubble: returnBubble(this.actor.name, this.placeName, false),
            skillExp: retreatScale(skillExpReward(this.task.distance)),
            retreated: true,
            voluntary: true,
            eventMorale: eventMoraleOf(log),
            eventHighlight: eventHighlightOf(log),
            route: this.route(),
        };
        return this._retreated;
    }

    result(): OutingResult | null {
        if (this._retreated) return this._retreated;
        if (!this.finished) return null;
        const log = this.run.log;
        const wins = log.filter(l => l.success).length;
        const perfect = log.length > 0 && wins === log.length;
        const kind = boxKindFor(this.boxTable, this.difficulty);
        return {
            seed: this.run.seed,
            actorId: this.actor.id ?? '',
            perfect, wins, stages: log.length,
            rewardMult: OUTING_REWARD_MULT[this.task.distance],
            box: perfect && kind ? rollBox(this.boxTable, kind, this.run.seed) : null,
            diary: buildDiary(this.actor.name, this.placeName, log),
            bubble: returnBubble(this.actor.name, this.placeName, perfect),
            skillExp: skillExpReward(this.task.distance),
            retreated: false,
            eventMorale: eventMoraleOf(log),
            eventHighlight: eventHighlightOf(log),
            route: this.route(),
        };
    }
}
