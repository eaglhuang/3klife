// @spec-source → 監獄（12/09 裁決：探望、招降、釋放、贖金）；PROG-2-12404「先選再按確定」新畫面
/**
 * PrisonChooseController — 監獄新畫面（prison-choose）的流程（純邏輯，不依賴 cc）
 *
 * 一次看一位囚犯：左側小頭像換人，右邊四選一（去探望／勸降／收贖金放人／直接放走），
 * 先選、再按下方金鈕才執行。放走、收贖金救不回來，按下後多問一次「確定要…？」。
 * 規則全在 GameSession（沿用 PrisonCellController 轉接），這裡不改機率、價格、邦交數字。
 * 勸降失敗後選擇清空，不代選別項；金鈕灰「先選一個」。
 *
 * texts / actives / enabled 的 key 等於 prison-choose-main(.portrait).json 節點 id（測試逐一比對）。
 */
import { needsVisitBeforePersuade } from '../../core/systems/ImprisonedPrisoner';
import { PrisonCellController, type PrisonCellDeps } from './PrisonCellController';
import { IMPRISONED_VISIT_RATE_CAP, IMPRISONED_VISIT_RATE_PER_VISIT, IMPRISONED_RANSOM_RELATION_GAIN, IMPRISONED_RELEASE_RELATION_GAIN } from '../../core/systems/ImprisonedPrisoner';
import { prisonCapacityOf } from '../../core/systems/PrisonerOfWar';

export type PrisonAction = 'visit' | 'recruit' | 'ransom' | 'release';
export const PRISON_ACTIONS: readonly PrisonAction[] = ['visit', 'recruit', 'ransom', 'release'];
export const PRISON_AVATAR_SLOTS = 6;
export type PrisonPhase = 'choose' | 'confirm';

const cap = (a: PrisonAction): string => a.charAt(0).toUpperCase() + a.slice(1);

export interface PrisonChooseDeps extends PrisonCellDeps {
    readonly wallet: { gold(): number };
    readonly territoryLevel?: number;
    /** 目前勸降成功率（%，含探望加成）；畫面層用 GameSession 同一公式算好給；沒給就不顯示百分比 */
    readonly persuadeRateOf?: (targetUid: string) => number | null;
    readonly translateText?: (key: string, fallback: string, ...args: (string | number)[]) => string;
}

export interface PrisonChooseView {
    targetUid: string | null;
    phase: PrisonPhase;
    selected: PrisonAction | null;
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export class PrisonChooseController {
    private readonly _cell: PrisonCellController;
    private _uid: string | null = null;
    private _selected: PrisonAction | null = 'recruit';
    private _phase: PrisonPhase = 'choose';
    private _speech = '';

    constructor(private readonly _deps: PrisonChooseDeps) {
        this._cell = new PrisonCellController(_deps);
    }

    get phase(): PrisonPhase { return this._phase; }
    get selected(): PrisonAction | null { return this._selected; }
    get targetUid(): string | null { return this._current()?.targetUid ?? null; }
    hasPrisoners(): boolean { return this._cell.count() > 0; }

    open(): void {
        this._phase = 'choose';
        this._speech = '';
        this._uid = null;
        this._selected = 'recruit';
    }

    /** 左側小頭像換人（第 index 格，從目前視窗起算） */
    pickAvatar(slot: number): boolean {
        const rows = this._cell.rows();
        const row = rows[this._avatarStart(rows.length) + slot];
        if (!row || this._phase !== 'choose') return false;
        this._uid = row.targetUid;
        this._speech = '';
        this._selected = 'recruit';
        return true;
    }

    select(action: PrisonAction): boolean {
        if (this._phase !== 'choose' || !this._actionEnabled(action)) return false;
        this._selected = action;
        return true;
    }

    /** 按金鈕：探望／勸降直接做；放走、收贖金先進「再問一次」 */
    async confirm(): Promise<string | null> {
        const row = this._current();
        if (!row || !this._selected || !this._actionEnabled(this._selected)) return null;
        if (this._phase === 'choose' && (this._selected === 'release' || this._selected === 'ransom')) {
            this._phase = 'confirm';
            return '';
        }
        if (this._cell.recruiting) return '';
        const uid = row.targetUid;
        const action = this._selected;
        const before = this._cell.count();
        let line: string;
        if (action === 'visit') line = await this._cell.visit(uid);
        else if (action === 'recruit') line = await this._cell.recruit(uid);
        else if (action === 'ransom') line = await this._cell.ransom(uid);
        else line = await this._cell.release(uid);
        this._phase = 'choose';
        this._speech = line;
        const left = this._cell.count() < before;
        if (left) {
            this._uid = null;
            this._selected = this._cell.count() > 0 ? 'recruit' : null;
        } else if (action === 'recruit') {
            this._selected = null; // 勸降失敗：不代選別項
        }
        return line;
    }

    /** 「再想想」：放走／收贖金的再問一次畫面返回 */
    cancelConfirm(): void {
        if (this._phase === 'confirm') this._phase = 'choose';
    }

    getView(): PrisonChooseView {
        const row = this._current();
        const rows = this._cell.rows();
        const start = this._avatarStart(rows.length);
        const slots = prisonCapacityOf(this._deps.territoryLevel ?? 1);
        const entry = this._deps.session.prison.prisoners.find((p) => p.targetUid === row?.targetUid);
        const texts: Record<string, string> = {
            prisonTitle: this._t('prison.title', '監獄'),
            btnPrisonBackLabel: this._t('prisonChoose.back', '‹ 回大廳'),
            prisonGold: this._t('prisonChoose.gold', '黃金 {0}', this._deps.wallet.gold()),
            prisonCount: this._t('prisonChoose.count', '關了 {0} 位，最多 {1} 位', rows.length, slots),
            prisonName: row?.targetName ?? '',
            prisonMeta: row ? `${row.factionLabel ?? this._t('prison.unknown', '不詳')}　${row.seasonsHeld === null ? this._t('prison.unknown', '不詳') : this._t('prisonChoose.held', '關了 {0} 季', row.seasonsHeld)}` : '',
            prisonYield: row ? this._t('prisonChoose.yield', '每季情報 {0}、資源 {1}', row.intelPerSeason, row.resourcePerSeason) : '',
            prisonSpeech: this._speech,
            prisonEmptyHint: this._t('prison.empty', '牢裡目前沒有俘虜，大家都很守規矩。'),
            prisonConfirmText: '',
            btnPrisonPrimaryLabel: '',
            btnPrisonCancelLabel: this._t('prisonChoose.cancel', '再想想'),
        };
        const actives: Record<string, boolean> = {
            prisonEmptyHint: !row,
            prisonChoosePanel: !!row && this._phase === 'choose',
            prisonConfirmPanel: !!row && this._phase === 'confirm',
            btnPrisonCancel: !!row && this._phase === 'confirm',
        };
        const enabled: Record<string, boolean> = { btnPrisonBack: true, btnPrisonPrimary: false, btnPrisonCancel: this._phase === 'confirm' };
        for (let i = 0; i < PRISON_AVATAR_SLOTS; i++) {
            const r = rows[start + i];
            actives[`btnPrisonAv${i}`] = !!r;
            actives[`prisonAv${i}`] = !!r;
            actives[`prisonAvSel${i}`] = !!r && r.targetUid === row?.targetUid;
            enabled[`btnPrisonAv${i}`] = !!r && this._phase === 'choose';
        }
        for (const a of PRISON_ACTIONS) {
            texts[`opt${cap(a)}Title`] = '';
            texts[`opt${cap(a)}Sub`] = '';
            texts[`opt${cap(a)}Badge`] = this._t('prisonChoose.badge', '選這個');
            actives[`opt${cap(a)}Sel`] = false;
            actives[`opt${cap(a)}Badge`] = false;
            enabled[`btnOpt${cap(a)}`] = false;
        }
        if (!row || !entry) {
            return { targetUid: null, phase: 'choose', selected: null, texts, actives, enabled };
        }
        const visits = entry.visits ?? 0;
        const rate = this._deps.persuadeRateOf?.(row.targetUid);
        const ransom = this._deps.session.ransomOfferOf(row.targetUid);
        const nation = ransom?.nationName ?? row.factionLabel ?? '';
        const titles: Record<PrisonAction, string> = {
            visit: this._t('prisonChoose.opt.visit', '去探望'),
            recruit: this._t('prisonChoose.opt.recruit', '勸降'),
            ransom: this._t('prisonChoose.opt.ransom', '收贖金放人'),
            release: this._t('prisonChoose.opt.release', '直接放走'),
        };
        const subs: Record<PrisonAction, string> = {
            visit: this._t('prisonChoose.sub.visit', '招降機會 +{0}%　已算 {1}／{2} 次', IMPRISONED_VISIT_RATE_PER_VISIT, Math.min(visits, IMPRISONED_VISIT_RATE_CAP), IMPRISONED_VISIT_RATE_CAP),
            recruit: typeof rate === 'number'
                ? this._t('prisonChoose.sub.recruit', '成功 {0}%　失敗就重算探望', rate)
                : this._t('prisonChoose.sub.recruit_norate', '多探望幾次更容易成功　失敗就重算探望'),
            ransom: ransom
                ? this._t('prisonChoose.sub.ransom', '黃金 +{0}、和{1}交情 +{2}', ransom.gold, nation, IMPRISONED_RANSOM_RELATION_GAIN)
                : this._t('prisonChoose.sub.ransom_none', '原勢力已不在，沒有人來贖'),
            release: this._t('prisonChoose.sub.release', '和{0}交情 +{1}', nation || this._t('prison.unknown', '不詳'), IMPRISONED_RELEASE_RELATION_GAIN),
        };
        for (const a of PRISON_ACTIONS) {
            const on = this._selected === a;
            texts[`opt${cap(a)}Title`] = titles[a];
            texts[`opt${cap(a)}Sub`] = a !== 'recruit' ? subs[a]
                : !entry.target ? this._t('prisonChoose.sub.nodata', '資料不全，沒辦法談')
                    : needsVisitBeforePersuade(entry.visits) ? this._t('prisonChoose.sub.need_visit', '剛勸降失敗，先探望一次才能再勸') : subs[a];
            enabled[`btnOpt${cap(a)}`] = this._phase === 'choose' && this._actionEnabled(a);
            actives[`opt${cap(a)}Sel`] = on;
            actives[`opt${cap(a)}Badge`] = on && this._phase === 'choose';
        }
        if (this._phase === 'confirm' && this._selected) {
            const release = this._selected === 'release';
            texts.prisonConfirmText = release
                ? this._t('prisonChoose.confirm.release', '確定要放走{0}？放走後就救不回來了。', row.targetName)
                : this._t('prisonChoose.confirm.ransom', '確定收下贖金放走{0}？放走後就救不回來了。', row.targetName);
            texts.btnPrisonPrimaryLabel = release ? this._t('prisonChoose.go.release_yes', '確定放走') : this._t('prisonChoose.go.ransom_yes', '確定收贖金放人');
            enabled.btnPrisonPrimary = true;
        } else {
            const go: Record<PrisonAction, string> = {
                visit: this._t('prisonChoose.go.visit', '就去探望'),
                recruit: this._t('prisonChoose.go.recruit', '就勸降'),
                ransom: this._t('prisonChoose.go.ransom', '就收贖金放人'),
                release: this._t('prisonChoose.go.release', '就直接放走'),
            };
            texts.btnPrisonPrimaryLabel = this._selected ? go[this._selected] : this._t('prisonChoose.pick_one', '先選一個');
            enabled.btnPrisonPrimary = this._selected !== null && this._actionEnabled(this._selected);
        }
        return { targetUid: row.targetUid, phase: this._phase, selected: this._selected, texts, actives, enabled };
    }

    // ── 內部 ──────────────────────────────────────────────

    private _current(): { targetUid: string; targetName: string; seasonsHeld: number | null; factionLabel: string | null; intelPerSeason: number; resourcePerSeason: number } | null {
        const rows = this._cell.rows();
        if (rows.length === 0) return null;
        const found = rows.find((r) => r.targetUid === this._uid);
        if (found) return found;
        this._uid = rows[0].targetUid;
        return rows[0];
    }

    private _avatarStart(total: number): number {
        if (total <= PRISON_AVATAR_SLOTS) return 0;
        const idx = this._cell.rows().findIndex((r) => r.targetUid === this._uid);
        return Math.min(Math.max(0, idx - PRISON_AVATAR_SLOTS + 1), total - PRISON_AVATAR_SLOTS);
    }

    private _actionEnabled(action: PrisonAction): boolean {
        const row = this._current();
        if (!row) return false;
        const entry = this._deps.session.prison.prisoners.find((p) => p.targetUid === row.targetUid);
        if (action === 'recruit') return entry?.target !== undefined && !needsVisitBeforePersuade(entry.visits);
        if (action === 'ransom') return this._deps.session.ransomOfferOf(row.targetUid) !== null;
        return true;
    }

    private _t(key: string, fallback: string, ...args: (string | number)[]): string {
        const base = this._deps.translateText ? this._deps.translateText(key, fallback, ...args) : fallback;
        return base.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
    }
}
