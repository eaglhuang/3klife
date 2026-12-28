// 諸侯來訪流程（純邏輯，不依賴 cc）：收季報 → 排隊 → 顯示 → 選項套用 → 台詞與飄字 → 下一件。
// 宿主（ui/components/LordInteractionHost.ts）負責把 view 介面接到面板、把 applyPlayerDelta 接到玩家資源。
import type { LordFixMode, LordTr } from './LordFixRules';
import type { SeasonWorldReport, WorldStageEvent } from '../../core/systems/WorldStageTypes';
import { resolveWarChoices } from './LordWarChoices';
import {
    DEFAULT_EFFECT_TUNING,
    axesOfLord,
    scaleLordEvent,
    type AxisMap,
    type EffectTuning,
} from './LordPersonality';
import {
    LordInteractionController,
    buildInteractionView,
    normalizeChoices,
    type FactionStatTable,
    type FloatLine,
    type InteractionView,
    type LordInteractionEvent,
    type LordInteractionKind,
    type LordLinePhase,
    type LordProfile,
    type PlayerDelta,
} from './LordInteractionController';

/** 引擎的 NATION id → 台詞檔的諸侯 id（台詞檔以人名為鍵）。南蠻等沒有對應諸侯的，原樣回傳，台詞會退到 generic。 */
export const NATION_LORD_ID: Readonly<Record<string, string>> = {
    wei: 'cao_cao',
    shu: 'liu_bei',
    wu: 'sun_quan',
    lvbu: 'lu_bu',
    yuan: 'yuan_shao',
    liuzhang: 'liu_zhang',
    mateng: 'ma_teng',
};

export function lordLineIdOf(nationId: string): string {
    return NATION_LORD_ID[nationId] ?? nationId;
}

/** 季報事件（引擎 WorldStageEvent）→ 互動事件。效果與選項欄位形狀相同，直接複製。 */
export function toLordInteractionEvent(ev: WorldStageEvent): LordInteractionEvent {
    return {
        id: ev.id,
        season: ev.season,
        kind: ev.kind as LordInteractionKind,
        actorFactionId: ev.nationId,
        targetFactionId: ev.targetNationId,
        headlineKey: ev.headlineKey,
        ...(ev.headlineVars ? { headlineVars: { ...ev.headlineVars } } : {}),
        involvesPlayer: ev.involvesPlayer,
        effects: ev.effects.map((e) => ({ factionId: e.factionId, stat: e.stat, delta: e.delta })),
        playerChoices: ev.playerChoices?.map((c) => ({
            id: c.id,
            labelKey: c.labelKey,
            effects: c.effects.map((e) => ({ factionId: e.factionId, stat: e.stat, delta: e.delta })),
        })),
    };
}

/** 面板端需要的介面（由宿主的 cc 面板實作）。 */
export interface LordInteractionViewPort {
    show(view: InteractionView, onChoose: (choiceId: string) => void): void;
    showReaction(text: string | null): void;
    showFloatLines(lines: readonly FloatLine[]): void;
    hide(): void;
}

export interface LordInteractionFlowDeps {
    /** 起始的勢力資源表（至少含 player）。 */
    table: FactionStatTable;
    nameOf: (factionId: string) => string;
    /** NATION id → 諸侯資料（名字、色塊、個性）。 */
    profileOf: (nationId: string) => LordProfile;
    t: (key: string) => string;
    /** 取台詞（LordLineService.pick）：諸侯台詞 id、互動種類、階段；取不到回 null。 */
    pickLine: (lordId: string, kind: string, phase: LordLinePhase) => string | null;
    /** 玩家資源差額（金錢、糧草等）；宿主負責真正套用。 */
    applyPlayerDelta: (delta: PlayerDelta) => void;
    /** 諸侯效果寫回（例如 relation）；factionId 為 NATION id。 */
    applyNationDelta: (factionId: string, stat: string, delta: number) => void;
    /** 諸侯七軸（預設讀 lord-personality.json）；效果強弱依此換算。 */
    axesOf?: (nationId: string) => AxisMap | null;
    /** 寫回修正候選（預設不給＝現行行為） */
    fix?: { mode: LordFixMode; tr: LordTr };
    /** 效果換算係數（預設讀 lord-interaction-tuning.json）。 */
    tuning?: EffectTuning;
    /** 宣戰的「請盟友」：與玩家關係最好、且不是宣戰方（excludeNationId）的國家 id；沒有回 null。 */
    bestAllyOf?: (excludeNationId: string) => string | null;
    view: LordInteractionViewPort;
    /** 玩家選完一件（效果已套用） */
    onChosen?: (eventId: string) => void;
    /** 延遲（秒）：選完後停留看台詞與飄字，再進下一件或收起。 */
    schedule: (fn: () => void, seconds: number) => void;
}

export interface UpcomingVisit {
    readonly view: InteractionView;
    /** 與 view.options 同序 */
    readonly effects: readonly (readonly FloatLine[])[];
}

export const REACTION_HOLD_SECONDS = 1.2;

export class LordInteractionFlow {
    private readonly controller: LordInteractionController;
    private active = false;
    /** 剛選完、台詞與飄字還在播：按鈕還在畫面上，再按不能算到下一件頭上 */
    private holding = false;

    constructor(private readonly deps: LordInteractionFlowDeps) {
        this.controller = new LordInteractionController(
            deps.table,
            deps.nameOf,
            (event, phase) => this.pick(event, phase),
            deps.fix,
        );
    }

    /** 收到季報：只排 involvesPlayer 的事件；目前沒在顯示就立刻開始。回傳加入件數。 */
    public onSeasonReport(report: SeasonWorldReport): number {
        const axesOf = this.deps.axesOf ?? axesOfLord;
        const tuning = this.deps.tuning ?? DEFAULT_EFFECT_TUNING;
        const added = this.controller.enqueue(
            report.events.map((ev) => {
                const event = resolveWarChoices(toLordInteractionEvent(ev), this.deps.bestAllyOf ?? (() => null));
                return scaleLordEvent(event, axesOf(event.actorFactionId), tuning);
            }),
        );
        if (!this.active && added > 0) this.showCurrent();
        return added;
    }

    public get isActive(): boolean {
        return this.active;
    }

    public get remaining(): number {
        return this.controller.remaining;
    }

    /** 還沒回覆的每一則（目前這件排第一）：畫面資料＋每個選項會套用的效果。不取台詞（取台詞用亂數） */
    public upcoming(): UpcomingVisit[] {
        return this.controller.pendingEvents.map((event) => ({
            view: buildInteractionView(event, this.deps.profileOf(event.actorFactionId), this.deps.t),
            effects: normalizeChoices(event).map((c) => this.controller.linesFor(event, c)),
        }));
    }

    /** 玩家點了某個選項。 */
    public choose(choiceId: string): boolean {
        if (this.holding) return false;
        const chosen = this.controller.current;
        const result = this.controller.choose(choiceId);
        if (!result) return false;
        // controller 已前進到下一件：以下任一步丟例外只記警告、不重套，流程照走
        this.guard('套用玩家資源', () => this.deps.applyPlayerDelta(result.playerDelta));
        for (const e of result.nationDelta) this.guard('寫回諸侯效果', () => this.deps.applyNationDelta(e.factionId, e.stat, e.delta));
        if (chosen) this.guard('回報已選事件', () => this.deps.onChosen?.(chosen.id));
        this.holding = true;
        this.deps.schedule(() => {
            this.holding = false;
            if (result.next) this.showCurrent();
            else this.finish();
        }, REACTION_HOLD_SECONDS);
        this.guard('播放台詞', () => this.deps.view.showReaction(result.reaction));
        this.guard('播放飄字', () => this.deps.view.showFloatLines(result.lines));
        return true;
    }

    private guard(step: string, run: () => void): void {
        try {
            run();
        } catch (error) {
            console.warn(`[LordInteractionFlow] ${step}失敗，流程照走`, error);
        }
    }

    private showCurrent(): void {
        const current = this.controller.current;
        if (!current) {
            this.finish();
            return;
        }
        this.active = true;
        const lord = this.deps.profileOf(current.actorFactionId);
        const view = buildInteractionView(current, lord, this.deps.t, (event, phase) => this.pick(event, phase));
        this.deps.view.show(view, (choiceId) => { this.choose(choiceId); });
    }

    private finish(): void {
        this.active = false;
        this.deps.view.hide();
    }

    private pick(event: LordInteractionEvent, phase: LordLinePhase): string | null {
        return this.deps.pickLine(lordLineIdOf(event.actorFactionId), event.kind, phase);
    }
}
