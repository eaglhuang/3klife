/**
 * PrisonCellController — 監獄列表的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 列出 session.prison.prisoners 的關押中俘虜（資料列見 PrisonCell.buildPrisonCellRows），每頁 PRISON_PAGE_SIZE 位
 *   - 每列三顆按鈕：探望、招降、釋放、贖金（12/09 裁決：監獄可招降，也可釋放；贖金由原勢力派人來收）
 *   - 規則全在 GameSession（visitPrisoner／persuadeImprisoned／releaseImprisoned／acceptRansom），這裡只轉成畫面字串與可按與否
 *   - getView() 產出畫面節點 id → 文字／顯示／可按 的對照表（畫面層只套用，不判斷）
 */
import { buildPrisonCellRows, type PrisonCellRow } from '../../core/systems/PrisonCell';
import type { PrisonEntry, PrisonState } from '../../core/systems/PrisonerOfWar';
import { BEHEAD_BLOCK_TEXT, POW_FOUR_TUNING, powFourFlagged, type BeheadBlock } from '../../core/systems/PowFour';
import { needsVisitBeforePersuade, type ImprisonedPersuadeResult, ImprisonedRansomResult, ImprisonedReleaseResult, type ImprisonedTr } from '../../core/systems/ImprisonedPrisoner';

export const PRISON_PAGE_SIZE = 6;

/** 畫面字串（zh-TW 基底；同鍵譯文在 i18n/parts/prison.*.json） */
export const PRISON_TEXT = {
    title: '監獄',
    unknown: '不詳',
    empty: '牢裡目前沒有俘虜，大家都很守規矩。',
    emptyHow: '牢裡還沒關人。出戰打贏後，有機會把敵將抓回來，再選擇勸降、招募或關進這裡。',
    visit: '探望',
    recruitBtn: '招降',
    releaseBtn: '釋放',
    ransomBtn: '贖金',
    beheadBtn: '斬首',
    beheadTitle: '斬了{name}？',
    beheadForever: '{name}會死，不能反悔。',
    beheadFame: '名聲 −{n}',
    beheadRelation: '和{nation}交情 −{n}',
    beheadHaters: '會和你結仇：{names}',
    beheadHatersMore: '會和你結仇：{names}等 {n} 人',
    beheadNo: '再想想',
    prev: '上一頁',
    next: '下一頁',
    close: '關閉',
    entry: '監獄',
    countLine: '關押中 {n} 人',
    pageLine: '第 {page} / {total} 頁',
    heldLine: '被關：{v}',
    factionLine: '勢力：{v}',
    seasonUnit: '季',
    noSnapshot: '{name}的資料不全，沒辦法談。',
    needVisit: '先探望一次，再來勸降',
    joinFailed: '{name}想投誠，但名冊放不下，先放著。',
    notFound: '找不到這位俘虜。',
    ransomNoOffer: '{name}的原勢力已不在，沒有人來贖。',
    recruitTutor: '{name}改當教官，到學府教書，不上陣。',
} as const;

export interface PrisonCellSession {
    readonly prison: PrisonState<unknown>;
    /** 與 GameSession.gameTime 同一座標；PrisonEntry.imprisonedSeason／capturedSeason 亦為此季數 */
    readonly gameTime: { readonly totalSeasonsElapsed: number };
    visitPrisoner(targetUid: string): Promise<{ visits: number; line: string } | null>;
    persuadeImprisoned(targetUid: string): Promise<ImprisonedPersuadeResult | null>;
    releaseImprisoned(targetUid: string, tr?: ImprisonedTr): Promise<ImprisonedReleaseResult | null>;
    ransomOfferOf(targetUid: string): { gold: number; nationId: string; nationName: string | undefined } | null;
    acceptRansom(targetUid: string, grantGold: (amount: number) => void): Promise<ImprisonedRansomResult | null>;
    /** 以下三支只有 ?powFour=1 會用到 */
    imprisonedPersuadeRateOf?(targetUid: string): number | null;
    beheadPreview?(targetUid: string): { name: string; block: BeheadBlock | null; fameLoss: number; relationLoss: number; nationName: string | undefined; haters: string[] } | null;
    beheadImprisoned?(targetUid: string): Promise<{ line: string; gearLines: string[] } | null>;
}

export interface PrisonCellDeps {
    /** 選填：語系查詢（i18n key → 譯文）；未給或查無則用 zh-TW 基底字串 */
    readonly translate?: (key: string) => string | undefined;
    readonly session: PrisonCellSession;
    /** 贖金入帳（由畫面層接到錢包） */
    readonly grantGold: (amount: number) => void;
    /** 勸降成功後問要當武將還是教官 */
    readonly askInstructor?: (targetUid: string, name: string) => Promise<boolean>;
    /** 預設看網址 ?powFour=1 */
    readonly powFour?: () => boolean;
}

export interface PrisonCellView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

function fill(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

export class PrisonCellController {
    private _page = 0;
    private _notice = '';

    constructor(private readonly _deps: PrisonCellDeps) {}

    /** 畫面字串：先查 i18n（prison.<key>），查無就用 zh-TW 基底 */
    private _text(key: keyof typeof PRISON_TEXT): string {
        return this._deps.translate?.(`prison.${key}`) || PRISON_TEXT[key];
    }

    private get _now(): number {
        return this._deps.session.gameTime.totalSeasonsElapsed;
    }

    private get _entries(): PrisonEntry<unknown>[] {
        return this._deps.session.prison.prisoners;
    }

    rows(): PrisonCellRow[] {
        return buildPrisonCellRows(this._entries, this._now);
    }

    count(): number {
        return this._entries.length;
    }

    pageCount(): number {
        return Math.max(1, Math.ceil(this.count() / PRISON_PAGE_SIZE));
    }

    get page(): number {
        return Math.min(this._page, this.pageCount() - 1);
    }

    /** 換頁；超出範圍就停在邊界 */
    turnPage(step: number): void {
        this._page = Math.min(Math.max(this.page + step, 0), this.pageCount() - 1);
    }

    /** 目前頁的資料列（最多 PRISON_PAGE_SIZE 位） */
    pageRows(): PrisonCellRow[] {
        const start = this.page * PRISON_PAGE_SIZE;
        return this.rows().slice(start, start + PRISON_PAGE_SIZE);
    }

    /** 探望：探望次數加一，招降機率隨之提高；回傳畫面通知 */
    async visit(targetUid: string): Promise<string> {
        const res = await this._deps.session.visitPrisoner(targetUid);
        this._notice = res ? res.line : this._text('notFound');
        return this._notice;
    }

    /** 招降：成功離開監獄、改投玩家；失敗需再探望才能再勸。回傳畫面通知 */
    async recruit(targetUid: string): Promise<string> {
        // 連按不可擲兩次骰
        if (this._recruiting) return this._notice;
        this._recruiting = true;
        try {
            return await this._recruitOnce(targetUid);
        } finally {
            this._recruiting = false;
        }
    }

    private _recruiting = false;

    public get recruiting(): boolean { return this._recruiting; }

    private async _recruitOnce(targetUid: string): Promise<string> {
        const name = this._nameOf(targetUid);
        const res = await this._deps.session.persuadeImprisoned(targetUid);
        if (!res) this._notice = this._text('notFound');
        else if (res.reason === 'NEEDS_VISIT') this._notice = this._text('needVisit');
        else if (res.reason === 'NO_SNAPSHOT') this._notice = fill(this._text('noSnapshot'), { name });
        else if (res.reason === 'JOIN_FAILED') this._notice = fill(this._text('joinFailed'), { name });
        else {
            this._notice = res.line;
            // 選了當教官（或忠於舊主只肯教書）：畫面要說清楚去了哪裡
            if (res.ok && await this._deps.askInstructor?.(targetUid, name)) this._notice = fill(this._text('recruitTutor'), { name });
        }
        return this._notice;
    }

    /** 釋放：移出監獄，原勢力邦交提高（白話說明由 GameSession 結果的 line 提供）。回傳畫面通知 */
    async release(targetUid: string): Promise<string> {
        // 白話走 i18n：查得到譯文用譯文，查無就用繁中原文（同 _text 規則），參數依序代入 {0}{1}
        const tr: ImprisonedTr = (key, zhTW, ...args) =>
            (this._deps.translate?.(key) || zhTW).replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? ''));
        const res = await this._deps.session.releaseImprisoned(targetUid, tr);
        this._notice = res ? res.line : this._text('notFound');
        return this._notice;
    }

    /** 贖金：原勢力派人攜銀來贖，俘虜離開監獄，金額入帳。回傳畫面通知 */
    async ransom(targetUid: string): Promise<string> {
        const name = this._nameOf(targetUid);
        const res = await this._deps.session.acceptRansom(targetUid, this._deps.grantGold);
        this._notice = res ? res.line : fill(this._text('ransomNoOffer'), { name });
        return this._notice;
    }

    private get _four(): boolean { return (this._deps.powFour ?? powFourFlagged)(); }

    /** 斬首確認窗的文字；不能斬回 null（原因寫進畫面通知） */
    beheadConfirm(targetUid: string): { title: string; body: string; confirm: string; cancel: string } | null {
        const info = this._four ? this._deps.session.beheadPreview?.(targetUid) : null;
        if (!info) return null;
        if (info.block) { this._notice = this._deps.translate?.(`prison.behead_${info.block}`) || BEHEAD_BLOCK_TEXT[info.block]; return null; }
        const lines = [fill(this._text('beheadForever'), { name: info.name }), fill(this._text('beheadFame'), { n: info.fameLoss })];
        if (info.relationLoss > 0) lines.push(fill(this._text('beheadRelation'), { nation: info.nationName ?? '', n: info.relationLoss }));
        if (info.haters.length > 0) {
            const names = info.haters.slice(0, POW_FOUR_TUNING.grudgeNamesShown).join('、');
            const more = info.haters.length > POW_FOUR_TUNING.grudgeNamesShown;
            lines.push(fill(this._text(more ? 'beheadHatersMore' : 'beheadHaters'), { names, n: info.haters.length }));
        }
        return { title: fill(this._text('beheadTitle'), { name: info.name }), body: lines.join('\n'), confirm: this._text('beheadBtn'), cancel: this._text('beheadNo') };
    }

    async behead(targetUid: string): Promise<string> {
        const res = await this._deps.session.beheadImprisoned?.(targetUid);
        this._notice = res ? [res.line, ...res.gearLines].join('　') : this._text('notFound');
        return this._notice;
    }

    private _nameOf(targetUid: string): string {
        return this._entries.find((p) => p.targetUid === targetUid)?.targetName ?? '';
    }

    /** 招降可按：列存在且有武將快照（舊存檔沒有就不能談） */
    private _canRecruit(targetUid: string): boolean {
        return this._entries.some((p) => p.targetUid === targetUid && p.target !== undefined && !needsVisitBeforePersuade(p.visits));
    }

    /** 贖金可按：原勢力仍在名冊上才有報價 */
    private _canRansom(targetUid: string): boolean {
        return this._deps.session.ransomOfferOf(targetUid) !== null;
    }

    /** 大廳入口：沒有俘虜就隱藏；標出人數 */
    entryView(): { visible: boolean; label: string } {
        const n = this.count();
        return { visible: n > 0, label: `${this._text('entry')}（${n}）` };
    }

    getView(): PrisonCellView {
        const rows = this.pageRows();
        const unknown = this._text('unknown');
        const texts: Record<string, string> = {
            prisonTitle: this._text('title'),
            prisonCount: fill(this._text('countLine'), { n: this.count() }),
            prisonPager: fill(this._text('pageLine'), { page: this.page + 1, total: this.pageCount() }),
            prisonEmptyHint: this.count() === 0 ? this._text('emptyHow') : '',
            prisonNotice: this._notice,
            prisonPrevLabel: this._text('prev'),
            prisonNextLabel: this._text('next'),
            closePrisonLabel: this._text('close'),
        };
        const actives: Record<string, boolean> = {
            prisonEmptyHint: this.count() === 0,
        };
        const enabled: Record<string, boolean> = {
            btnPrisonPrev: this.page > 0,
            btnPrisonNext: this.page < this.pageCount() - 1,
        };
        for (let i = 0; i < PRISON_PAGE_SIZE; i++) {
            const row = rows[i];
            actives[`prisonRow${i}`] = row !== undefined;
            texts[`prisonVisitLabel${i}`] = this._text('visit');
            texts[`prisonRecruitLabel${i}`] = this._text('recruitBtn');
            texts[`prisonReleaseLabel${i}`] = this._text('releaseBtn');
            texts[`prisonRansomLabel${i}`] = this._text('ransomBtn');
            enabled[`btnPrisonVisit${i}`] = row !== undefined;
            enabled[`btnPrisonRecruit${i}`] = row !== undefined && this._canRecruit(row.targetUid);
            enabled[`btnPrisonRelease${i}`] = row !== undefined;
            enabled[`btnPrisonRansom${i}`] = row !== undefined && this._canRansom(row.targetUid);
            if (this._four) {
                texts[`prisonBeheadLabel${i}`] = this._text('beheadBtn');
                // 不能斬的也讓他按：按了說原因
                enabled[`btnPrisonBehead${i}`] = row !== undefined;
            }
            texts[`prisonRowName${i}`] = row?.targetName ?? '';
            texts[`prisonRowHeld${i}`] = row
                ? fill(this._text('heldLine'), { v: row.seasonsHeld === null ? unknown : `${row.seasonsHeld} ${this._text('seasonUnit')}` })
                : '';
            texts[`prisonRowFaction${i}`] = row
                ? fill(this._text('factionLine'), { v: row.factionLabel ?? unknown })
                : '';
        }
        return { texts, actives, enabled };
    }
}
