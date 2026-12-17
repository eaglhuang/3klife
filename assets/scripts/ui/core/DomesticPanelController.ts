// @spec-source → WBS v3 MVP-10 大廳內政畫面；DomesticTasks.ts 產出表（暫定）；PROG-2-0319
/**
 * DomesticPanelController — 大廳內政 5 大任務面板的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 把 DomesticPresenter 的 5 列資料轉成扁平 FlowView，key 與 domestic-main.json 的節點 id 一一對應
 *   - 點選任務 → 呼叫 GameSession.chooseDomesticTask；同季已選過的情況由規則擋下，畫面只顯示提示
 *   - 換將 → 依該任務產出高低輪流指派武將（PROG-2-1159，產出依 §F 屬性公式）
 *
 * 規則（同季只能選一項、產出多少）全在 DomesticTasks，這裡不重算。
 *
 * Unity 對照：MVP 的 Presenter。Button onClick 只呼叫 choose()，
 * 畫面層拿 getFlowView() 一次刷新 Text 與 Button.interactable。
 */
import { domesticOutputFor, DomesticSeasonLog, DomesticStats, DomesticTaskId, DomesticTaskResult } from '../../core/systems/DomesticTasks';
import type { AutoDomesticReport } from '../../core/managers/GameSession';
import { planAutoGovernance } from '../../core/systems/DomesticAutoGovernance';
import { bonusPercentText, magistrateGoldBonus } from '../../core/systems/ChildMagistrate';

/** 可擔任郡城縣令的子嗣（PROG-2-1162） */
export interface MagistrateCandidate {
    id: string;
    name: string;
    pol: number;
}
import { buildDomesticRows, domesticChosenNotice, DomesticGovernor, DomesticTaskRow, RESOURCE_LABEL } from '../../core/systems/DomesticPresenter';

/** 可指派到內政任務格的武將 */
export interface DomesticGovernorCandidate {
    id: string;
    name: string;
    stats: DomesticStats;
}

/** 與 job-change 的 FlowView 同形：texts / actives / enabled 的 key 都是 domestic-main.json 的節點 id */
export interface DomesticFlowView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
    /** 主事名稱旁的小頭像：key 為主事文字節點 id；generalId 空字串表示未指派（隱藏） */
    nameTags: Record<string, { generalId: string; name: string }>;
}

export interface DomesticPanelDeps {
    /** 目前季紀錄（GameSession.domesticLog） */
    log: () => Readonly<DomesticSeasonLog>;
    /** 目前總季數（GameSession 的時鐘） */
    season: () => number;
    /** 畫面顯示用季數標籤（未提供時 0-based 起算保底顯示 第 1 季） */
    seasonDisplay?: () => string;
    /** 正式環境接 GameSession.chooseDomesticTask；發錢包的回呼由呼叫端自己帶入 */
    choose: (taskId: DomesticTaskId) => Promise<DomesticTaskResult>;
    /** 以下為任務格指派武將（GOV-04 / PROG-2-1159）；不提供時畫面不顯示換將 */
    candidates?: () => DomesticGovernorCandidate[];
    /** 目前各任務格指派的武將 id */
    assignedUid?: (taskId: DomesticTaskId) => string | null;
    /** 太守府目前可用的內政任務格數（TerritoryUpgrade，1 級 2 格）；不提供時不判定格數已滿 */
    maxSlots?: () => number;
    /** i18n 查詢（key 不存在時回傳 key）；不提供或查不到時退回 zh-TW 預設文字 */
    t?: (key: string, ...args: Array<string | number>) => string;
    /** uid = null 表示卸下；回傳是否成功 */
    assign?: (taskId: DomesticTaskId, uid: string | null) => boolean;
    /** 武將做該任務的效率倍率（SPI-13 Q51 幼兒低效內政）；0 = 不可指派，不提供時一律 1 */
    efficiency?: (taskId: DomesticTaskId, uid: string) => number;
    /** 自動治理開關（§E #7，PROG-2-1161）；setAutoMode 回傳開啟時補了幾格 */
    autoMode?: () => boolean;
    setAutoMode?: (on: boolean) => number;
    /** 子嗣郡城縣令（§E #9，PROG-2-1162）；不提供時畫面不顯示縣令欄 */
    magistrateCandidates?: () => MagistrateCandidate[];
    magistrateUid?: () => string | null;
    setMagistrate?: (uid: string | null) => boolean;
    /** 治理事件（領地治理 §G，PROG-2-1773）：本季產出倍率與事件句；不提供時視為沒有事件 */
    outputMultiplier?: (taskId: DomesticTaskId) => number;
    eventLine?: () => string | null;
    /** 晨報入口紅點（裁決 11/09 第 7 題）：今天晨報之後新增的日誌數；不提供時不顯示 */
    journalPending?: () => number;
}

/** 晨報入口按鈕文字（與 domestic-main.json 預設一致）；有待看日誌時加紅點 */
export const JOURNAL_HUB_ENTRY_LABEL = '晨報・派遣板 ▶';
export const JOURNAL_HUB_PENDING_MARK = ' ●';

/** 任務 id → 節點名稱片段（layout 節點 id 用 btn<Name> / <name>Output / <name>Chosen） */
const NODE_NAME: Readonly<Record<DomesticTaskId, string>> = Object.freeze({
    farming: 'Farming',
    commerce: 'Commerce',
    diplomacy: 'Diplomacy',
    arms: 'Arms',
    scouting: 'Scouting',
});

const NODE_TASKS = Object.keys(NODE_NAME) as DomesticTaskId[];

/** zh-TW 預設文字：i18n 沒載入時的退路；正式文字以 i18n 四語系為準 */
const FALLBACK_TEXT: Readonly<Record<string, string>> = Object.freeze({
    'ui.domestic.guide.line': '每季選一項內政（點左側按鈕），再用「換將」派一位武將去做。「本季已選」＝這季已做過，下一季可再選。',
    'ui.domestic.guide.auto': '自動治理開著：空的任務格會自動補人；你仍可手動換將。',
    'ui.domestic.notice.slotsFull': '太守府 {0} 格主事已滿（{1}）。先到其中一格按「換將」卸下，這格才能派人；或升級太守府加格數。',
    'ui.domestic.notice.idleList': '閒置可派：{0}',
    'ui.domestic.notice.noIdle': '沒有可派的閒置武將（武將需不在其他格工作、且已成年）',
    'ui.domestic.auto.done': '自動治理：{0}這季去{1}，{2} +{3}',
    'ui.domestic.auto.doneNoGovernor': '自動治理：聽{0}的建議，這季{1}，{2} +{3}',
    'ui.domestic.verb.farming': '種田',
    'ui.domestic.verb.commerce': '做買賣',
    'ui.domestic.verb.diplomacy': '拜訪鄰國',
    'ui.domestic.verb.arms': '練兵',
    'ui.domestic.verb.scouting': '派探子',
    'ui.domestic.res.food': '糧草',
    'ui.domestic.res.gold': '黃金',
    'ui.domestic.res.fame': '名聲',
    'ui.domestic.res.cityTroops': '兵源',
});

export function domesticText(lookup: ((key: string, ...args: Array<string | number>) => string) | undefined, key: string, ...args: Array<string | number>): string {
    const localized = lookup?.(key, ...args);
    const template = localized && localized !== key ? localized : (FALLBACK_TEXT[key] ?? key);
    return template.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)] ?? ''));
}

/** 換季後告訴玩家：自動治理替他做了什麼、拿到多少（PROG-2-12384） */
export function autoDomesticLine(lookup: ((key: string, ...args: Array<string | number>) => string) | undefined, report: Readonly<AutoDomesticReport>): string {
    const key = report.governorName ? 'ui.domestic.auto.done' : 'ui.domestic.auto.doneNoGovernor';
    return domesticText(lookup, key, report.governorName ?? report.raiserName,
        domesticText(lookup, `ui.domestic.verb.${report.task}`), domesticText(lookup, `ui.domestic.res.${report.resource}`), report.amount);
}

const REJECT_TEXT: Readonly<Record<string, string>> = Object.freeze({
    'already-chosen-this-season': '本季已選過內政任務，下一季再選',
    'unknown-task': '找不到此內政任務',
});

export class DomesticPanelController {
    private _notice: string | null = null;
    private _pendingOutcome: { taskId: DomesticTaskId; label: string; resourceLabel: string; amount: number } | null = null;

    constructor(private readonly _deps: DomesticPanelDeps) {}

    /** 5 列資料（直接沿用 DomesticPresenter） */
    public rows(): DomesticTaskRow[] {
        return buildDomesticRows(this._deps.log(), this._deps.season(), (taskId) => this._governorOf(taskId), this._goldBonus(), (taskId) => this._deps.outputMultiplier?.(taskId) ?? 1);
    }

    /**
     * 換將：依該任務產出由高到低輪流切換武將，最後一位之後回到「未指派」。
     * 已指派在其他任務格的武將跳過（一位武將同時只管一格）。
     */
    public cycleGovernor(taskId: DomesticTaskId): void {
        const { candidates, assignedUid, assign } = this._deps;
        if (!candidates || !assignedUid || !assign) return;
        const busy = new Set(NODE_TASKS.filter((t) => t !== taskId).map((t) => assignedUid(t)).filter((uid): uid is string => !!uid));
        const order = candidates()
            .filter((c) => !busy.has(c.id) && this._efficiency(taskId, c.id) > 0)
            .map((c) => this._scaled(taskId, c))
            .sort((a, b) => domesticOutputFor(taskId, b.stats).amount - domesticOutputFor(taskId, a.stats).amount);
        const current = assignedUid(taskId);
        const index = order.findIndex((c) => c.id === current);
        // 空格又已達格數上限：派不進去是規則（GOV-08 太守府格數），直接說明原因並列出閒置可派的人
        if (current === null && this._slotsFull(assignedUid)) {
            const occupying = candidates().filter((c) => NODE_TASKS.some((t) => t !== taskId && assignedUid(t) === c.id)).map((c) => c.name);
            const idle = order.map((c) => c.name);
            this._notice = domesticText(this._deps.t, 'ui.domestic.notice.slotsFull', this._deps.maxSlots?.() ?? NODE_TASKS.length, occupying.join('、'))
                + (idle.length > 0 ? ' ' + domesticText(this._deps.t, 'ui.domestic.notice.idleList', idle.slice(0, 3).join('、')) : '');
            return;
        }
        // 依序試下一位；被規則擋下（占用、俘虜等）就跳過，不卡在同一位。最後一步是卸下（current 為空時不卸）
        const rest = order.slice(index + 1);
        const attempts: Array<DomesticGovernorCandidate | null> = current === null ? rest : [...rest, null];
        if (attempts.length === 0) {
            this._notice = domesticText(this._deps.t, 'ui.domestic.notice.noIdle');
            return;
        }
        for (const next of attempts) {
            const result = this._swapGovernor(taskId, current, next?.id ?? null, assign);
            if (result === 'lost') {
                this._notice = '舊主事無法還原，此格已空，請重新指派';
                return;
            }
            if (result === 'blocked') continue;
            if (!next) {
                this._notice = '已卸下武將，產出改回基本值';
                return;
            }
            // 與選任務時的實際產出同一套係數（縣令黃金加成、事件倍率），提示才不低估或高估
            const output = domesticOutputFor(taskId, next.stats, this._goldBonus(), this._deps.outputMultiplier?.(taskId) ?? 1);
            this._notice = `指派「${next.name}」：每季產出 ${RESOURCE_LABEL[output.resource]} +${output.amount}`;
            return;
        }
        this._notice = '無法指派此武將';
    }

    /** 已有主事的格數是否已達太守府上限 */
    private _slotsFull(assignedUid: (taskId: DomesticTaskId) => string | null): boolean {
        const max = this._deps.maxSlots?.();
        if (max === undefined) return false;
        return NODE_TASKS.filter((t) => assignedUid(t) !== null).length >= max;
    }

    /**
     * 換人：格子已有主事時 GameSession 的指派規則不允許覆蓋（task-occupied），
     * 所以先卸下舊人再指派新人；新人指派失敗時還原舊人，格子不會無故變空。
     * 回傳 ok（已換成）、blocked（規則擋下，舊人仍在）、lost（新人與舊人都指派失敗，格子已空）。
     */
    private _swapGovernor(
        taskId: DomesticTaskId,
        current: string | null,
        next: string | null,
        assign: (taskId: DomesticTaskId, uid: string | null) => boolean,
    ): 'ok' | 'blocked' | 'lost' {
        if (current === null) return next !== null && assign(taskId, next) ? 'ok' : 'blocked';
        if (!assign(taskId, null)) return 'blocked';
        if (next === null) return 'ok';
        if (assign(taskId, next)) return 'ok';
        return assign(taskId, current) ? 'blocked' : 'lost';
    }

    /** 自動治理（§F）：空格依親和度補上閒置武將；已指派的格子不動。回傳新指派幾格 */
    public autoAssign(): number {
        const { candidates, assignedUid, assign } = this._deps;
        if (!candidates || !assignedUid || !assign) return 0;
        // 與 GameSession 自動治理同規則：任一任務打折的武將（幼兒）不自動派
        const full = candidates().filter((c) => NODE_TASKS.every((t) => this._efficiency(t, c.id) === 1));
        // 指派被規則擋下（占用、俘虜、格數已滿等）的武將排除後重排，讓剩下的空格改補別人；
        // 每輪至少有一位被排除或一格補上，所以必定結束
        const failed = new Set<string>();
        let done = 0;
        for (;;) {
            const picks = planAutoGovernance(full.filter((c) => !failed.has(c.id)), assignedUid);
            if (picks.length === 0) break;
            for (const pick of picks) {
                if (assign(pick.task, pick.generalUid)) done += 1;
                else failed.add(pick.generalUid);
            }
        }
        this._notice = done > 0
            ? '太守府已自動安排武將執行內政。'
            : (NODE_TASKS.every((t) => assignedUid(t)) ? '任務格皆已有主事' : '沒有可指派的閒置武將');
        return done;
    }

    /** 手動／自動治理切換；開啟時立即補空格 */
    public toggleAutoMode(): void {
        const { autoMode, setAutoMode } = this._deps;
        if (!autoMode || !setAutoMode) return;
        const on = !autoMode();
        const filled = setAutoMode(on);
        this._notice = on
            ? (filled > 0 ? `自動治理已啟用，太守府補上 ${filled} 格主事。` : '自動治理已啟用')
            : '已改回手動治理';
    }

    /** 縣令換人：依加成由高到低輪替子嗣（已任內政主事者跳過），最後回到未任命 */
    public cycleMagistrate(): void {
        const { magistrateCandidates, magistrateUid, setMagistrate, assignedUid } = this._deps;
        if (!magistrateCandidates || !magistrateUid || !setMagistrate) return;
        const busy = new Set(NODE_TASKS.map((t) => assignedUid?.(t)).filter((uid): uid is string => !!uid));
        const order = magistrateCandidates().filter((c) => !busy.has(c.id)).sort((a, b) => b.pol - a.pol);
        const current = magistrateUid();
        const index = order.findIndex((c) => c.id === current);
        const next = index + 1 < order.length ? order[index + 1] : null;
        if (!next && current === null) {
            this._notice = '沒有可任命的子嗣';
            return;
        }
        if (!setMagistrate(next?.id ?? null)) {
            this._notice = '無法任命此子嗣';
            return;
        }
        this._notice = next
            ? `任命「${next.name}」為郡城縣令：黃金產出 +${bonusPercentText(magistrateGoldBonus(next.pol))}`
            : '已卸下郡城縣令';
    }

    private _magistrate(): MagistrateCandidate | null {
        const uid = this._deps.magistrateUid?.();
        if (!uid) return null;
        return this._deps.magistrateCandidates?.().find((c) => c.id === uid) ?? null;
    }

    private _goldBonus(): number {
        const magistrate = this._magistrate();
        return magistrate ? magistrateGoldBonus(magistrate.pol) : 0;
    }

    private _governorOf(taskId: DomesticTaskId): DomesticGovernor | null {
        const uid = this._deps.assignedUid?.(taskId);
        if (!uid) return null;
        const candidate = this._deps.candidates?.().find((c) => c.id === uid);
        return candidate ? this._scaled(taskId, candidate) : null;
    }

    private _efficiency(taskId: DomesticTaskId, uid: string): number {
        return this._deps.efficiency?.(taskId, uid) ?? 1;
    }

    /** 依效率倍率打折屬性，讓產出預覽與 GameSession 實際結算一致 */
    private _scaled(taskId: DomesticTaskId, candidate: DomesticGovernorCandidate): DomesticGovernorCandidate {
        const e = this._efficiency(taskId, candidate.id);
        if (e === 1) return candidate;
        const { str, int, pol, cha } = candidate.stats;
        return { ...candidate, stats: { str: str * e, int: int * e, pol: pol * e, cha: cha * e } };
    }

    /** 選一項任務；同季已選過時不呼叫 GameSession，直接回報提示 */
    public async choose(taskId: DomesticTaskId): Promise<DomesticTaskResult | null> {
        const row = this.rows().find((item) => item.taskId === taskId);
        if (!row) {
            this._notice = REJECT_TEXT['unknown-task'];
            return null;
        }
        if (!row.canChoose) {
            this._notice = REJECT_TEXT['already-chosen-this-season'];
            return null;
        }
        const result = await this._deps.choose(taskId);
        // 成果演出的來源事件（DomesticOutcomePlayback）：入帳成功才記，畫面層用 takeOutcomeCue() 取走
        if (result.ok && result.output && result.granted > 0) {
            this._pendingOutcome = { taskId, label: row.label, resourceLabel: RESOURCE_LABEL[result.output.resource], amount: result.granted };
        }
        // 提示用實際入帳量（result.granted）；預覽毛額可能被上限夾住（PROG-2-9126）
        this._notice = result.ok
            ? (result.output ? domesticChosenNotice(row.label, result.output, result.granted) : `本季已選「${row.label}」：${row.outputText}`)
            : (REJECT_TEXT[result.reason ?? ''] ?? '內政任務失敗');
        return result;
    }

    /** 取走最近一次選任務的成果演出來源（取走後清空）；沒有入帳時為 null */
    public takeOutcomeCue(): { taskId: DomesticTaskId; label: string; resourceLabel: string; amount: number } | null {
        const cue = this._pendingOutcome;
        this._pendingOutcome = null;
        return cue;
    }

    public getFlowView(): DomesticFlowView {
        const rows = this.rows();
        const canAssign = !!(this._deps.candidates && this._deps.assignedUid && this._deps.assign);
        const texts: Record<string, string> = {
            // 頂部白話引導（第一次看懂怎麼點）；自動治理開著時補一句說明手動仍可換將
            sectionTasks: domesticText(this._deps.t, 'ui.domestic.guide.line') + (this._deps.autoMode?.() ? ' ' + domesticText(this._deps.t, 'ui.domestic.guide.auto') : ''),
            seasonLabel: this._deps.seasonDisplay ? this._deps.seasonDisplay() : `第 ${Math.max(1, this._deps.season())} 季`,
            noticeLabel: this._notice ?? this._deps.eventLine?.() ?? '',
            btnOpenJournalHubLabel: JOURNAL_HUB_ENTRY_LABEL + ((this._deps.journalPending?.() ?? 0) > 0 ? JOURNAL_HUB_PENDING_MARK : ''),
        };
        const actives: Record<string, boolean> = {
            noticeLabel: this._notice !== null || !!this._deps.eventLine?.(),
        };
        const enabled: Record<string, boolean> = {};
        const nameTags: Record<string, { generalId: string; name: string }> = {};
        for (const row of rows) {
            const name = NODE_NAME[row.taskId];
            const key = name.charAt(0).toLowerCase() + name.slice(1);
            texts[`btn${name}Label`] = row.label;
            texts[`${key}Output`] = row.outputText;
            texts[`${key}Chosen`] = row.chosenThisSeason ? '本季已選' : '';
            actives[`${key}Chosen`] = row.chosenThisSeason;
            enabled[`btn${name}`] = row.canChoose;
            texts[`${key}Governor`] = row.governorName ? `主事：${row.governorName}` : '主事：未指派';
            nameTags[`${key}Governor`] = { generalId: row.governorId ?? '', name: row.governorName ?? '' };
            texts[`btnGov${name}Label`] = '換將';
            actives[`btnGov${name}`] = canAssign;
            enabled[`btnGov${name}`] = canAssign;
        }
        enabled.btnClose = true;
        texts.btnAutoGovLabel = '自動指派';
        const hasMagistrate = !!(this._deps.magistrateCandidates && this._deps.magistrateUid && this._deps.setMagistrate);
        const magistrate = this._magistrate();
        texts.magistrateLabel = magistrate
            ? `郡城縣令：${magistrate.name}（黃金產出 +${bonusPercentText(magistrateGoldBonus(magistrate.pol))}）`
            : (hasMagistrate && this._deps.magistrateCandidates!().length > 0 ? '郡城縣令：未任命（子嗣可任）' : '郡城縣令：尚無子嗣可任');
        texts.btnMagistrateLabel = '換人';
        actives.magistrateLabel = hasMagistrate;
        actives.btnMagistrate = hasMagistrate;
        enabled.btnMagistrate = hasMagistrate;
        const hasMode = !!(this._deps.autoMode && this._deps.setAutoMode);
        texts.btnAutoModeLabel = this._deps.autoMode?.() ? '自動治理：開' : '自動治理：關';
        actives.btnAutoMode = hasMode;
        enabled.btnAutoMode = hasMode;
        actives.btnAutoGov = canAssign;
        enabled.btnAutoGov = canAssign;
        return { texts, actives, enabled, nameTags };
    }
}
