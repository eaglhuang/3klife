/**
 * WorldWarShow — 大地圖戰事演出的挑選、分鏡步驟與時間軸（純邏輯，不依賴 cc）。
 *
 * - 資料只透過 WarSource 讀（GameSession.peekLordWorldEvents／peekLordWorldWar，換季完成後讀）。
 *   物件上沒有這兩個方法、或回空（大地圖開關關著）就完全不演。戰報不存檔。
 * - 沒發生的事不演：缺回合、城名、勢力名的那一場整場略過。
 * - 出兵城只認事件或戰事資料上的 fromCityId（雲端之後補），沒有就不演行軍，不猜。
 * - 快轉累積了好幾季：先前各季不逐場演（顏色直接是新的），出一行總結，再演最近一季最重要那一場。
 * - 宣戰那一季才演行軍；下一季接著打只演交戰，不重演行軍。
 * - 玩家打下的城（不在諸侯事件佇列）：用戰事紀錄 `p{季}-{城}` 查得到，只演換色換旗換名。
 */
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import type { LordWorldEvent } from '../../shared/lords/WorldRules';
import type { WorldWar } from '../../shared/lords/WorldTruth';

export interface WarSource {
    peekLordWorldEvents(): readonly LordWorldEvent[];
    peekLordWorldWar(warId: string): WorldWar | undefined;
}

export function asWarSource(obj: unknown): WarSource | null {
    const s = obj as Partial<WarSource> | null | undefined;
    return s && typeof s.peekLordWorldEvents === 'function' && typeof s.peekLordWorldWar === 'function' ? (s as WarSource) : null;
}

export type WarResult = 'captured' | 'failed' | 'siege' | 'march';

/** 出兵城欄位（資料端之後補；現在的型別還沒有） */
interface HasOrigin { readonly fromCityId?: string }

export interface WarScene {
    readonly key: string;
    readonly season: number;
    readonly attackerId: string;
    readonly defenderId: string;
    readonly cityId: string;
    readonly officerId: string | null;
    readonly result: WarResult;
    /** 本季才宣戰：要演行軍 */
    readonly march: boolean;
    /** 本季真的交過手：要演煙霧刀光 */
    readonly clash: boolean;
    /** 玩家出征結果：只換色換旗換名 */
    readonly colorOnly: boolean;
    readonly loss: number;
    readonly attackerName: string;
    readonly defenderName: string;
    readonly cityName: string;
    /** 資料上寫明的出兵城；沒有就是 null */
    readonly fromCityId: string | null;
}

export interface WarPlan {
    /** 玩家自己打下的城 */
    readonly captures: readonly WarScene[];
    /** 本季完整演的那一場 */
    readonly main: WarScene | null;
    /** 其餘同時換色、列小字 */
    readonly others: readonly WarScene[];
    /** 事件跨了好幾季才有：這幾季真的攻下幾城 */
    readonly summary: { readonly captured: number } | null;
}

export interface WarNames {
    lordName(id: string): string | undefined;
    cityName(id: string): string | undefined;
}

const named = (v: string | undefined): v is string => !!v && v.trim() !== '';

/** 玩家出征打下的城：戰事代號照 WorldLordSeason.captureForPlayer（p{季}-{城}）。seasons＝已過季數，查本季與上一季。 */
export function playerCaptures(source: WarSource, cityIds: readonly string[], season: number): WorldWar[] {
    if (!Number.isFinite(season)) return [];
    const out: WorldWar[] = [];
    for (let s = Math.max(0, season - 1); s <= season; s++) {
        for (const cityId of cityIds) {
            const w = source.peekLordWorldWar(`p${s}-${cityId}`);
            if (w && w.attackerId === PLAYER_LORD_ID && w.outcome === 'captured') out.push(w);
        }
    }
    return out;
}

/** 快轉中逐季收下的事件併上目前這批（同一筆不重複）；收下的季序比現在還大＝讀了別的檔，丟掉 */
export function mergeWarEvents(held: readonly LordWorldEvent[], current: readonly LordWorldEvent[], season: number): LordWorldEvent[] {
    const keep = held.some((e) => e.season > season) ? [] : held;
    return [...keep, ...current.filter((e) => keep.indexOf(e) < 0)];
}

const RANK: Record<WarResult, number> = { captured: 3, failed: 2, siege: 1, march: 0 };

/** 挑本次要演的戰事；沒有可演的回 null。seen＝這次開遊戲已經演過的 key。 */
export function buildWarPlan(
    source: WarSource | null, names: WarNames, cityIds: readonly string[], season: number, seen: ReadonlySet<string> = new Set(),
): WarPlan | null {
    if (!source) return null;
    const wars = source.peekLordWorldEvents().filter((e) => !!e.warId && Number.isFinite(e.season));
    const seasons = Array.from(new Set(wars.map((e) => e.season))).sort((a, b) => b - a);

    const scene = (
        warId: string, s: number, attackerId: string, defenderId: string | undefined, cityId: string | undefined,
        rest: Pick<WarScene, 'officerId' | 'result' | 'march' | 'clash' | 'colorOnly' | 'loss'>, from?: string,
    ): WarScene | null => {
        if (!defenderId || !cityId) return null;
        const attackerName = names.lordName(attackerId);
        const defenderName = names.lordName(defenderId);
        const cityName = names.cityName(cityId);
        if (!named(attackerName) || !named(defenderName) || !named(cityName)) return null;
        const key = `${warId}|${s}|${rest.result}`;
        const fromCityId = from && from !== cityId && named(names.cityName(from)) ? from : null;
        return seen.has(key) ? null : { key, season: s, attackerId, defenderId, cityId, attackerName, defenderName, cityName, fromCityId, ...rest };
    };

    const scenes: WarScene[] = [];
    const addScene = (evs: LordWorldEvent[], warId: string): void => {
        const has = (kind: LordWorldEvent['kind']): boolean => evs.some((e) => e.kind === kind);
        const end = evs.find((e) => e.kind === 'warEnded');
        const clash = has('battle') || has('stalemate');
        const march = has('warDeclared');
        let result: WarResult;
        if (has('cityCaptured')) result = 'captured';
        else if (end) {
            // 議和、主君倒台不是「沒打下來」，不演
            if (end.outcome !== 'repelled' && end.outcome !== 'withdrawn') return;
            result = 'failed';
        } else if (clash) result = 'siege';
        else if (march) result = 'march';
        else return;
        const first = evs[0];
        const war = source.peekLordWorldWar(warId);
        const s = Math.max(...evs.map((e) => e.season));
        const loss = (war?.rounds ?? []).filter((r) => r.season === first.season).reduce((n, r) => n + r.attackerLoss + r.defenderLoss, 0);
        const made = scene(warId, s, first.lordId, first.targetLordId, evs.find((e) => e.cityId)?.cityId,
            { officerId: war?.officerIds[0] ?? null, result, march, clash, colorOnly: false, loss },
            (evs as readonly (LordWorldEvent & HasOrigin)[]).find((e) => e.fromCityId)?.fromCityId
                ?? (war as (WorldWar & HasOrigin) | undefined)?.fromCityId);
        if (made) scenes.push(made);
    };
    // 只演最近一季；那一季沒得演（只有議和之類）才往前找
    for (const latest of seasons) {
        const groups = new Map<string, LordWorldEvent[]>();
        for (const e of wars) {
            if (e.season !== latest) continue;
            const g = groups.get(e.warId!);
            if (g) g.push(e); else groups.set(e.warId!, [e]);
        }
        groups.forEach(addScene);
        if (scenes.length > 0) break;
    }

    const captures: WarScene[] = [];
    for (const w of playerCaptures(source, cityIds, season)) {
        const made = scene(w.warId, w.endSeason ?? w.startSeason, w.attackerId, w.defenderId, w.cityId,
            { officerId: w.officerIds[0] ?? null, result: 'captured', march: false, clash: false, colorOnly: true, loss: 0 });
        if (made) captures.push(made);
    }

    const mine = (s: WarScene): number => (s.attackerId === PLAYER_LORD_ID || s.defenderId === PLAYER_LORD_ID ? 1 : 0);
    // sort 是穩定的：同分照事件原順序
    const main = [...scenes].sort((a, b) => mine(b) - mine(a) || RANK[b.result] - RANK[a.result] || b.loss - a.loss)[0] ?? null;
    if (!main && captures.length === 0) return null;
    // 最近一季已經演過（重開地圖）就沒有 main，不再報一次總結
    const summary = main && seasons.length > 1 ? { captured: wars.filter((e) => e.kind === 'cityCaptured').length } : null;
    return { captures, main, others: scenes.filter((s) => s !== main), summary };
}

export function planScenes(plan: WarPlan): WarScene[] {
    return [...plan.captures, ...(plan.main ? [plan.main] : []), ...plan.others];
}

/** 換季後的城主往回推成演出前：打下的城還是守方的。事件依發生順序，所以倒著還原。 */
export function ownersBefore(current: Readonly<Record<string, string>>, plan: WarPlan): Record<string, string> {
    const out = { ...current };
    const all = planScenes(plan);
    for (let i = all.length - 1; i >= 0; i--) if (all[i].result === 'captured') out[all[i].cityId] = all[i].defenderId;
    return out;
}

export type WarPhase = 'summary' | 'camera' | 'march' | 'clash' | 'flash' | 'ink' | 'stamp' | 'retreat' | 'siege' | 'arrive' | 'settle';
export interface WarStep { readonly phase: WarPhase; readonly sec: number; readonly scene: WarScene }

const PHASE_SEC: Record<WarPhase, number> = {
    summary: 1.2, camera: 0.5, march: 1.5, clash: 2.5, flash: 0.3, ink: 0.5, stamp: 1.0, retreat: 0.8, siege: 1.0, arrive: 0.4, settle: 0.4,
};

/** 一場戰事的步驟。資料沒寫出兵城就不演行軍與退兵。 */
export function sceneSteps(scene: WarScene): WarStep[] {
    const hasOrigin = scene.fromCityId !== null;
    const march = scene.march && hasOrigin;
    const phases: WarPhase[] = ['camera'];
    if (march) phases.push('march');
    if (scene.clash) phases.push('clash');
    if (scene.colorOnly) phases.push('flash', 'ink', 'settle');
    else if (scene.result === 'captured') phases.push('flash', 'ink', 'stamp');
    else if (scene.result === 'failed') phases.push('stamp', ...(hasOrigin ? ['retreat' as const] : []));
    else if (scene.result === 'siege') phases.push('siege');
    else if (march) phases.push('arrive');
    else return [];
    return phases.map((phase) => ({ phase, sec: PHASE_SEC[phase], scene }));
}

/** 整輪步驟；減少動態＝沒有步驟，直接呈現結果。 */
export function planSteps(plan: WarPlan, reduceMotion: boolean): WarStep[] {
    if (reduceMotion) return [];
    const full = [...plan.captures, ...(plan.main ? [plan.main] : [])];
    const steps = full.reduce<WarStep[]>((all, s) => all.concat(sceneSteps(s)), []);
    // 有跨季總結：先停一下讓人讀完，再演
    if (plan.summary && steps.length > 0) steps.unshift({ phase: 'summary', sec: PHASE_SEC.summary, scene: steps[0].scene });
    return steps;
}

export const FAST_SPEED = 3;

/** 時間軸：點一下加速，再點全部跳過；跑完後再點＝關閉。 */
export class WarTimeline {
    private _i = 0;
    private _t = 0;
    private _fast = false;

    constructor(private readonly _steps: readonly WarStep[]) {}

    get done(): boolean { return this._i >= this._steps.length; }
    get index(): number { return this._i; }
    get step(): WarStep | null { return this._steps[this._i] ?? null; }
    /** 目前步驟進度 0..1 */
    get progress(): number { const s = this.step; return s ? Math.min(1, this._t / s.sec) : 1; }

    /** 回傳這一幀跑完的步驟 */
    update(dt: number): WarStep[] {
        const ended: WarStep[] = [];
        if (this.done) return ended;
        this._t += Math.max(0, dt) * (this._fast ? FAST_SPEED : 1);
        while (!this.done && this._t >= this._steps[this._i].sec) {
            this._t -= this._steps[this._i].sec;
            ended.push(this._steps[this._i++]);
        }
        return ended;
    }

    tap(): 'faster' | 'skip' | 'close' {
        if (this.done) return 'close';
        if (!this._fast) { this._fast = true; return 'faster'; }
        this._i = this._steps.length;
        return 'skip';
    }
}

export const LIST_MAX = 4;

/** 小字清單：最多 4 條，展開後全列；hidden＝「另有 N 場」的 N */
export function listRows(others: readonly WarScene[], expanded: boolean): { rows: readonly WarScene[]; hidden: number } {
    const rows = expanded ? others : others.slice(0, LIST_MAX);
    return { rows, hidden: others.length - rows.length };
}

export const WAR_TEXT = {
    win: { key: 'world.war.stamp.win', zhTW: '勝利' },
    lose: { key: 'world.war.stamp.lose', zhTW: '失敗' },
    siegeMark: { key: 'world.war.mark.siege', zhTW: '圍城' },
    captured: { key: 'world.war.line.captured', zhTW: '{0}攻下{1}' },
    failed: { key: 'world.war.line.failed', zhTW: '{0}攻{1}失敗' },
    siege: { key: 'world.war.line.siege', zhTW: '{0}圍城：{1}' },
    march: { key: 'world.war.line.march', zhTW: '{0}出兵{1}' },
    more: { key: 'world.war.more', zhTW: '另有 {0} 場' },
    ok: { key: 'world.war.ok', zhTW: '知道了' },
    summary: { key: 'world.war.summary', zhTW: '這幾季攻下 {0} 城' },
    summaryNone: { key: 'world.war.summary.none', zhTW: '這幾季沒有城池易主' },
} as const;
