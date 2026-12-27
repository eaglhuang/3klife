// @spec-source → 內政新畫面設計（PROG-2-12384，使用者裁決 2026-12-16）
/**
 * DomesticMainModel — 內政新畫面的流程：六格、舉手條、下方選人列。純邏輯，不依賴 cc。
 *
 * 選工作與入帳仍走 DomesticPanelController.choose；產出數字一律來自 domesticOutputFor，
 * 按鈕上的數字已先扣掉會被上限截掉的部分，就是實際會拿到的數字。
 * 換人要動到兩格時，任何一步失敗都全部還原，不會無故少一位主事。
 *
 * Unity 對照：MVP 的 Presenter。畫面層呼叫方法後重拿 main() 與 picker() 重畫。
 */
import { isLineBlockedFor } from '../../core/systems/AdultGate';
import { DOMESTIC_TASK_IDS, DOMESTIC_TASK_OUTPUT, domesticOutputFor, DomesticCaps, DomesticResource, DomesticStock, DomesticTaskId, DomesticTaskResult } from '../../core/systems/DomesticTasks';
import { DomesticAdvicePick, isDomesticTaskFull } from '../../core/systems/DomesticAdvice';
import {
    buildDomesticPickRows, DEFAULT_DOMESTIC_UX, domesticLineLevel, DomesticPickBlock, DomesticPickContext, DomesticPickPerson, DomesticPickRow, domesticPickRow, DomesticRingTier,
    domesticRingTier, DomesticUxTuning, recommendDomesticGovernor,
} from '../../core/systems/DomesticGovernorView';
import { bonusPercentText, magistrateGoldBonus } from '../../core/systems/ChildMagistrate';
import type { GeneralConfig, GeneralPersonalityType } from '../../core/models/GeneralUnit';
import type { GeneralPickerButton, GeneralPickerRow, GeneralPickerView } from './GeneralPickerLayout';
import type { DomesticGovernorCandidate, DomesticPanelController, DomesticPanelDeps, MagistrateCandidate } from './DomesticPanelController';
import { domesticMainText } from './DomesticText';
import { pickerDimReason, pickerRarityTierOf } from './PickerRarity';

export type DomesticSeat = DomesticTaskId | 'magistrate';

export interface DomesticPersonProfile {
    personality: GeneralPersonalityType;
    /** 生活技能 id → 等級 */
    skills: Readonly<Record<string, number>>;
    blocked: DomesticPickBlock | null;
}

/** 與 GameSession.domesticSuggestion 同形 */
export type DomesticTip = DomesticAdvicePick & { raiserUid: string; governorUid: string | null };

export interface DomesticMainDeps extends DomesticPanelDeps {
    /** 用武將 id 取設定，算名單格子的稀有度（頭像框配色） */
    generalOf?: (id: string) => GeneralConfig | undefined;
    candidates: () => DomesticGovernorCandidate[];
    assignedUid: (taskId: DomesticTaskId) => string | null;
    assign: (taskId: DomesticTaskId, uid: string | null) => boolean;
    stock: () => DomesticStock;
    caps: () => DomesticCaps;
    profile: (uid: string) => DomesticPersonProfile;
    /** 開關關著或這季做過時為 null */
    suggestion: () => DomesticTip | null;
    /** 下一級太守府要的黃金；已滿級為 null */
    upgradeGold: () => number | null;
    skillName: (skillId: string) => string;
    tuning?: () => DomesticUxTuning;
}

/** go 可以做、done 這季做的就是它、off 這季已選別項、full 資源已滿 */
export type DomesticActionState = 'go' | 'done' | 'off' | 'full';

export interface DomesticFace {
    generalId: string | null;
    tier: 0 | DomesticRingTier;
    gain: number;
    gainText?: string;
    raising: boolean;
}

export interface DomesticTile {
    seat: DomesticSeat;
    title: string;
    sub: string;
    face: DomesticFace;
    /** 大頭旁小標「換將／派人」；沒有人可派時為空字串 */
    faceTag: string;
    /** 縣令格沒有動作按鈕 */
    action: { state: DomesticActionState; label: string; sub: string } | null;
    suggested: boolean;
}

export interface DomesticMainView {
    season: string;
    slots: string;
    stock: { resource: DomesticResource; label: string; value: string; low: boolean }[];
    auto: { on: boolean; title: string; desc: string };
    hint: { text: string; done: boolean };
    raise: { generalId: string; tier: DomesticRingTier; who: string; line: string; yes: string; no: string } | null;
    suggestedTag: string;
    tiles: DomesticTile[];
}

export interface DomesticActOutcome {
    result: DomesticTaskResult | null;
    /** 要提示玩家的話；成功時為 null，由成果演出呈現 */
    message: string | null;
}

const RESOURCES: readonly DomesticResource[] = ['food', 'gold', 'fame', 'cityTroops'];
/** 翻譯 ID 不能有連字號 */
const BLOCK_KEY: Readonly<Record<DomesticPickBlock, string>> = Object.freeze({
    academy: 'academy', mentor: 'mentor', captive: 'captive', 'child-only': 'childOnly', occupied: 'occupied',
});
const amount = (value: number): string => Math.floor(value).toString().replace(/\B(?=(\d{3})+$)/g, ',');

export class DomesticMainModel {
    private _open: DomesticSeat | null = null;
    private _pick: string | null = null;
    /** 名額滿了、正在選「換誰下來」時，原本想派的人 */
    private _pending: string | null = null;
    /** 按過「我再想想」的季數，同一季不再提 */
    private _hushSeason: number | null = null;
    private _granted: { season: number; amount: number } | null = null;

    constructor(private readonly _deps: DomesticMainDeps, private readonly _controller: Pick<DomesticPanelController, 'choose'>) {}

    public main(): DomesticMainView {
        const d = this._deps;
        const done = this._doneTask();
        const granted = this._granted?.season === d.season() ? this._granted.amount : null;
        const stock = d.stock();
        const { foodWant, troopsUrgent } = this._tuning().advice;
        const tip = this._tip();
        const raiser = tip ? this._seatOf(tip.raiserUid) : null;
        const tiles = DOMESTIC_TASK_IDS.map((task) => this._taskTile(task, done, granted, tip, raiser));
        return {
            season: d.seasonDisplay?.() ?? '',
            slots: this._t('main.slots', this._seatedTasks().length, d.maxSlots?.() ?? DOMESTIC_TASK_IDS.length),
            stock: RESOURCES.map((resource) => ({
                resource,
                label: this._t(`res.${resource}`),
                value: amount(stock[resource]),
                low: (resource === 'food' && stock.food < foodWant) || (resource === 'cityTroops' && stock.cityTroops < troopsUrgent),
            })),
            auto: { on: !!d.autoMode?.(), title: this._t('auto.title'), desc: this._t('auto.desc') },
            hint: { text: this._hint(done, granted), done: done !== null },
            raise: tip ? this._raise(tip) : null,
            suggestedTag: this._t('tile.suggested'),
            tiles: [...tiles, this._magistrateTile()],
        };
    }

    /** 做這件事；按到灰色按鈕時只回說明，不會用掉這一季 */
    public async act(task: DomesticTaskId): Promise<DomesticActOutcome> {
        const season = this._deps.season();
        const done = this._doneTask();
        if (done) return { result: null, message: this._t(done === task ? 'toast.alreadyDone' : 'toast.onePerSeason') };
        if (isDomesticTaskFull(task, this._deps.stock(), this._deps.caps())) return { result: null, message: this._t('toast.full', this._resource(task)) };
        const result = await this._controller.choose(task);
        if (result?.ok) this._granted = { season, amount: result.granted };
        return { result, message: null };
    }

    /** 「好，就種田」 */
    public async acceptTip(): Promise<DomesticActOutcome> {
        const tip = this._tip();
        return tip ? this.act(tip.task) : { result: null, message: null };
    }

    /** 「我再想想」：這季不再提；整季都沒做的話，換季時仍會照建議做 */
    public hushTip(): void {
        this._hushSeason = this._deps.season();
    }

    public toggleAuto(): void {
        this._deps.setAutoMode?.(!this._deps.autoMode?.());
        this._hushSeason = null;
    }

    /** 點大頭：開選人列，預設看現任；空位預設看最強的閒人。縣令格沒有孩子時只回說明 */
    public open(seat: DomesticSeat): string | null {
        if (seat === 'magistrate') {
            const children = this._children();
            if (children.length === 0) return this._t('magistrate.none');
            this._pick = this._deps.magistrateUid?.() ?? (children.find((child) => !this._seatOf(child.id)) ?? children[0]).id;
        } else {
            const rows = this._rows(seat);
            this._pick = this._deps.assignedUid(seat) ?? (rows.find((row) => !row.blocked && !row.seatedTask) ?? rows[0])?.id ?? null;
        }
        this._open = seat;
        this._pending = null;
        return null;
    }

    public close(): void {
        this._open = null;
        this._pick = null;
        this._pending = null;
    }

    public select(uid: string): void {
        this._pick = uid;
    }

    /** 選人列的按鈕；有話要告訴玩家時回傳那句話 */
    public press(buttonId: string): string | null {
        const seat = this._open;
        if (!seat) return null;
        if (buttonId === 'back') {
            this._pick = this._pending;
            this._pending = null;
            return null;
        }
        if (seat === 'magistrate') {
            if (!this._deps.setMagistrate?.(buttonId === 'off' ? null : this._pick)) return this._t('toast.blocked');
            this.close();
            return null;
        }
        if (buttonId === 'off') return this._apply([seat], null, null);
        if (this._pending) {
            const out = this._pick ? this._seatOf(this._pick) : null;
            return out ? this._apply([out], seat, this._pending) : null;
        }
        if (!this._pick) return null;
        const from = this._seatOf(this._pick);
        if (this._deps.assignedUid(seat) === null && !from && this._slotsFull()) {
            this._pending = this._pick;
            this._pick = this._deps.assignedUid(this._seatedTasks()[0]);
            return null;
        }
        return this._apply(from ? [seat, from] : [seat], seat, this._pick);
    }

    /** 選人列內容；沒開著時為 null */
    public picker(): GeneralPickerView | null {
        const seat = this._open;
        if (!seat) return null;
        if (seat === 'magistrate') return this._magistratePicker();
        if (this._pending) return this._whoOutPicker(seat, this._pending);
        const rows = this._rows(seat);
        const current = this._row(seat, this._deps.assignedUid(seat));
        const picked = rows.find((row) => row.id === this._pick) ?? null;
        const before = this._output(seat, current);
        const changed = !!picked && picked.id !== current?.id;
        const buttons: GeneralPickerButton[] = [];
        if (picked) {
            buttons.push({
                id: 'go', primary: true, disabled: !changed || picked.blocked !== null,
                label: !changed ? this._t('pick.current', picked.name)
                    : picked.seatedTask ? this._t('pick.move', picked.name, this._t(`task.${picked.seatedTask}`))
                    : this._t(current ? 'pick.swap' : 'pick.assign', picked.name),
            });
        }
        if (current) buttons.push({ id: 'off', label: this._t('pick.remove', current.name) });
        return {
            title: this._t(`task.${seat}`),
            now: current ? this._t('pick.now', current.name) : this._t('pick.nobody'),
            compare: changed ? this._compare(this._resource(seat), before, picked.output) : { before: this._t('tile.gain', this._resource(seat), before), after: '', diff: '' },
            rows: rows.map((row) => this._pickerRow(row, seat)),
            selectedId: picked?.id ?? null,
            speech: picked ? this._speech(seat, picked, rows) : null,
            buttons,
        };
    }

    private _taskTile(task: DomesticTaskId, done: DomesticTaskId | null, granted: number | null, tip: DomesticTip | null, raiser: DomesticTaskId | null): DomesticTile {
        const stock = this._deps.stock();
        const caps = this._deps.caps();
        const kind = DOMESTIC_TASK_OUTPUT[task].resource;
        const res = this._resource(task);
        const governor = this._row(task, this._deps.assignedUid(task));
        const state: DomesticActionState = done === task ? 'done' : done ? 'off' : isDomesticTaskFull(task, stock, caps) ? 'full' : 'go';
        const sub = state === 'done' ? (granted === null ? '' : this._t('tile.gain', res, granted))
            : state === 'off' ? this._t('tile.doneOther', this._t(`task.${done}`))
            : state === 'full' ? this._t('tile.full', res)
            : this._t('tile.gain', res, Math.min(this._output(task, governor), caps[kind] - stock[kind]));
        return {
            seat: task,
            title: this._t(`task.${task}`),
            sub: governor ? this._t('tile.governor', governor.name) : this._t('tile.noGovernor'),
            face: governor ? { generalId: governor.id, tier: governor.tier, gain: governor.gain, raising: raiser === task } : { generalId: null, tier: 0, gain: 0, raising: false },
            faceTag: this._t(governor ? 'tile.swap' : 'tile.assign'),
            action: { state, label: this._t(state === 'done' ? 'tile.done' : `verb.${task}`), sub },
            suggested: tip?.task === task,
        };
    }

    private _magistrateTile(): DomesticTile {
        const children = this._children();
        const child = this._magistrate();
        const bonus = child ? bonusPercentText(magistrateGoldBonus(child.pol)) : '';
        return {
            seat: 'magistrate',
            title: this._t('magistrate.title'),
            sub: child ? `${child.name}\n${this._t('magistrate.bonus', bonus)}` : this._t('magistrate.desc') + (children.length > 0 ? '' : `\n${this._t('magistrate.none')}`),
            face: child ? { generalId: child.id, tier: this._polTier(child.pol), gain: 0, gainText: `+${bonus}`, raising: false } : { generalId: null, tier: 0, gain: 0, raising: false },
            faceTag: child ? this._t('tile.swap') : children.length > 0 ? this._t('tile.assign') : '',
            action: null,
            suggested: false,
        };
    }

    private _hint(done: DomesticTaskId | null, granted: number | null): string {
        if (!done) return this._t('main.hint');
        const verb = this._t(`verb.${done}`);
        return granted === null ? this._t('main.doneLineNoAmount', verb) : this._t('main.doneLine', verb, this._resource(done), granted);
    }

    private _raise(tip: DomesticTip): DomesticMainView['raise'] {
        const stock = this._deps.stock();
        const short = (this._deps.upgradeGold() ?? 0) - stock.gold;
        const why = tip.reason === 'gold' ? (short > 0 ? this._t('raise.why.gold', amount(short)) : this._t('raise.why.goldAny'))
            : tip.reason === 'fame' ? this._t('raise.why.fame')
            : this._t(`raise.why.${tip.reason}`, amount(tip.task === 'farming' ? stock.food : stock.cityTroops));
        const kind = tip.governorUid === null ? 'empty' : tip.governorUid === tip.raiserUid ? 'self' : 'other';
        const verb = this._t(`verb.${tip.task}`);
        return {
            generalId: tip.raiserUid,
            tier: this._row(this._seatOf(tip.raiserUid) ?? tip.task, tip.raiserUid)?.tier ?? 1,
            who: this._t('raise.who', this._nameOf(tip.raiserUid)),
            line: this._t(`raise.${kind}.${this._deps.profile(tip.raiserUid).personality}`, why, verb, tip.governorUid ? this._nameOf(tip.governorUid) : ''),
            yes: this._t('raise.yes', verb),
            no: this._t('raise.no'),
        };
    }

    private _compare(res: string, before: number, after: number): GeneralPickerView['compare'] {
        const diff = after - before;
        return {
            before: this._t('pick.before', res, before),
            after: String(after),
            diff: diff === 0 ? this._t('pick.same') : this._t(diff > 0 ? 'pick.more' : 'pick.less', Math.abs(diff)),
            worse: diff < 0,
        };
    }

    private _pickerRow(row: DomesticPickRow, seat: DomesticTaskId): GeneralPickerRow {
        const base = { id: row.id, name: row.name, tier: row.tier, gain: row.gain, rarityTier: pickerRarityTierOf(row.id, this._deps.generalOf) };
        if (row.seatedTask === seat) return { ...base, status: this._t('pick.status.current'), tone: 'current' };
        if (row.blocked) {
            const reason = pickerDimReason(row.id, this._t(`pick.status.${BLOCK_KEY[row.blocked]}`), domesticMainText(this._deps.t, 'ui.picker.unavailable'));
            return { ...base, status: reason, tone: 'busy', dim: true };
        }
        if (row.seatedTask) return { ...base, status: this._busyIn(row.seatedTask), tone: 'busy' };
        return { ...base, status: row.skillId ? this._deps.skillName(row.skillId) : this._t('pick.status.free') };
    }

    private _speech(task: DomesticTaskId, row: DomesticPickRow, rows: readonly DomesticPickRow[]): GeneralPickerView['speech'] {
        const rank = this._t(`ring.t${row.tier}`);
        const type = this._deps.profile(row.id).personality;
        const level = domesticLineLevel(row);
        if (level !== 'weak') {
            // 年齡閘：敬酒這類句子未滿 18 不講，改用同任務同級的其他性格句
            const line = [type, 'Loyal', 'Wise'].map((p) => this._line(`${task}.${level}.${p}.1`)).find((text) => !isLineBlockedFor(row.id, text)) ?? '';
            return { rank, line };
        }
        const better = recommendDomesticGovernor(rows, row.id);
        if (!better) return { rank, line: this._line(`alone.${type}.1`) };
        const reason = better.skillId ? this._t('reason.skill', this._deps.skillName(better.skillId)) : this._t(`reason.${task}`);
        return { rank, line: this._line(`${task}.weak.${type}.1`, better.name, reason), recommendId: better.id };
    }

    /** 名額滿：改列現任主事，選一位換下來 */
    private _whoOutPicker(seat: DomesticTaskId, uid: string): GeneralPickerView {
        const rows: GeneralPickerRow[] = [];
        for (const task of this._seatedTasks()) {
            const row = this._row(task, this._deps.assignedUid(task));
            if (row) rows.push({ id: row.id, name: row.name, tier: row.tier, gain: row.gain, status: this._busyIn(task), tone: 'busy' });
        }
        const picked = rows.find((row) => row.id === this._pick);
        const buttons: GeneralPickerButton[] = [{ id: 'back', label: this._t('pick.back') }];
        if (picked) buttons.unshift({ id: 'go', primary: true, label: this._t('pick.replace', picked.name, this._nameOf(uid)) });
        return { title: this._t(`task.${seat}`), now: this._t('pick.whoOut'), rows, selectedId: picked?.id ?? null, buttons };
    }

    private _magistratePicker(): GeneralPickerView {
        const current = this._magistrate();
        const children = this._children();
        const picked = children.find((child) => child.id === this._pick) ?? null;
        const buttons: GeneralPickerButton[] = [];
        if (picked) {
            const same = picked.id === current?.id;
            buttons.push({
                id: 'go', primary: true, disabled: same || this._seatOf(picked.id) !== null,
                label: this._t(same ? 'pick.current' : current ? 'pick.swap' : 'pick.assign', picked.name),
            });
        }
        if (current) buttons.push({ id: 'off', label: this._t('pick.remove', current.name) });
        return {
            title: this._t('magistrate.title'),
            now: current ? this._t('pick.now', current.name) : this._t('pick.nobody'),
            compare: picked ? { before: this._t('magistrate.bonus', bonusPercentText(magistrateGoldBonus(picked.pol))), after: '', diff: '' } : null,
            rows: children.map((child): GeneralPickerRow => {
                const seat = this._seatOf(child.id);
                const base = { id: child.id, name: child.name, tier: this._polTier(child.pol), gain: 0, gainText: `+${bonusPercentText(magistrateGoldBonus(child.pol))}` };
                if (child.id === current?.id) return { ...base, status: this._t('pick.status.current'), tone: 'current' };
                return seat ? { ...base, status: this._busyIn(seat), tone: 'busy', dim: true } : { ...base, status: this._t('pick.status.free') };
            }),
            selectedId: picked?.id ?? null,
            buttons,
        };
    }

    /** 先卸下 clear 裡的格子，再把 uid 派到 seat；任何一步失敗就照原樣放回去 */
    private _apply(clear: readonly DomesticTaskId[], seat: DomesticTaskId | null, uid: string | null): string | null {
        const { assignedUid, assign } = this._deps;
        const undo: Array<[DomesticTaskId, string]> = [];
        let ok = true;
        for (const task of clear) {
            const old = assignedUid(task);
            if (old === null) continue;
            ok = assign(task, null);
            if (!ok) break;
            undo.push([task, old]);
        }
        if (ok && seat && uid) ok = assign(seat, uid);
        if (ok) {
            this.close();
            return null;
        }
        const restored = undo.map(([task, old]) => assign(task, old)).every(Boolean);
        return this._t(restored ? 'toast.blocked' : 'toast.lost');
    }

    private _doneTask(): DomesticTaskId | null {
        const log = this._deps.log();
        return log.lastSeason === this._deps.season() ? log.lastTask as DomesticTaskId | null : null;
    }

    private _tip(): DomesticTip | null {
        return this._hushSeason === this._deps.season() ? null : this._deps.suggestion();
    }

    private _tuning(): DomesticUxTuning {
        return this._deps.tuning?.() ?? DEFAULT_DOMESTIC_UX;
    }

    private _context(task: DomesticTaskId): DomesticPickContext {
        const child = this._magistrate();
        return { goldBonus: child ? magistrateGoldBonus(child.pol) : 0, multiplier: this._deps.outputMultiplier?.(task) ?? 1, tuning: this._tuning() };
    }

    private _output(task: DomesticTaskId, governor: DomesticPickRow | null): number {
        if (governor) return governor.output;
        const { goldBonus, multiplier } = this._context(task);
        return domesticOutputFor(task, null, goldBonus, multiplier).amount;
    }

    private _person(task: DomesticTaskId, candidate: DomesticGovernorCandidate): DomesticPickPerson {
        const { skills, blocked } = this._deps.profile(candidate.id);
        return { ...candidate, efficiency: this._deps.efficiency?.(task, candidate.id) ?? 1, skills, blocked, seatedTask: this._seatOf(candidate.id) };
    }

    private _row(task: DomesticTaskId, uid: string | null): DomesticPickRow | null {
        const candidate = uid ? this._deps.candidates().find((item) => item.id === uid) : undefined;
        return candidate ? domesticPickRow(task, this._person(task, candidate), this._context(task)) : null;
    }

    private _rows(task: DomesticTaskId): DomesticPickRow[] {
        return buildDomesticPickRows(task, this._deps.candidates().map((candidate) => this._person(task, candidate)), this._context(task));
    }

    private _children(): MagistrateCandidate[] {
        return [...(this._deps.magistrateCandidates?.() ?? [])].sort((a, b) => b.pol - a.pol || (a.id < b.id ? -1 : 1));
    }

    private _magistrate(): MagistrateCandidate | null {
        const uid = this._deps.magistrateUid?.();
        return uid ? this._children().find((child) => child.id === uid) ?? null : null;
    }

    /** 縣令加成看政治，和農耕用同一組門檻 */
    private _polTier(pol: number): DomesticRingTier {
        return domesticRingTier('farming', { str: 0, int: 0, pol, cha: 0 }, this._tuning());
    }

    private _seatedTasks(): DomesticTaskId[] {
        return DOMESTIC_TASK_IDS.filter((task) => this._deps.assignedUid(task) !== null);
    }

    private _seatOf(uid: string): DomesticTaskId | null {
        return DOMESTIC_TASK_IDS.find((task) => this._deps.assignedUid(task) === uid) ?? null;
    }

    private _slotsFull(): boolean {
        const max = this._deps.maxSlots?.();
        return max !== undefined && this._seatedTasks().length >= max;
    }

    private _nameOf(uid: string): string {
        return this._deps.candidates().find((item) => item.id === uid)?.name ?? uid;
    }

    private _resource(task: DomesticTaskId): string {
        return this._t(`res.${DOMESTIC_TASK_OUTPUT[task].resource}`);
    }

    private _busyIn(task: DomesticTaskId): string {
        return this._t('pick.status.busy', this._t(`task.${task}`));
    }

    private _t(key: string, ...args: Array<string | number>): string {
        return domesticMainText(this._deps.t, `ui.domestic.${key}`, ...args);
    }

    private _line(key: string, ...args: string[]): string {
        return domesticMainText(this._deps.t, `domestic.line.${key}`, ...args);
    }
}
