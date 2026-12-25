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
import { needsVisitBeforePersuade, type ImprisonedPersuadeResult, ImprisonedRansomResult, ImprisonedReleaseResult } from '../../core/systems/ImprisonedPrisoner';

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
    needVisit: '剛勸降失敗，先去探望一次才能再勸。',
    joinFailed: '{name}想投誠，但名冊放不下，先放著。',
    notFound: '找不到這位俘虜。',
    ransomNoOffer: '{name}的原勢力已不在，沒有人來贖。',
} as const;

export interface PrisonCellSession {
    readonly prison: PrisonState<unknown>;
    /** 與 GameSession.gameTime 同一座標；PrisonEntry.imprisonedSeason／capturedSeason 亦為此季數 */
    readonly gameTime: { readonly totalSeasonsElapsed: number };
    visitPrisoner(targetUid: string): Promise<{ visits: number; line: string } | null>;
    persuadeImprisoned(targetUid: string): Promise<ImprisonedPersuadeResult | null>;
    releaseImprisoned(targetUid: string): Promise<ImprisonedReleaseResult | null>;
    ransomOfferOf(targetUid: string): { gold: number; nationId: string; nationName: string | undefined } | null;
    acceptRansom(targetUid: string, grantGold: (amount: number) => void): Promise<ImprisonedRansomResult | null>;
}

export interface PrisonCellDeps {
    /** 選填：語系查詢（i18n key → 譯文）；未給或查無則用 zh-TW 基底字串 */
    readonly translate?: (key: string) => string | undefined;
    readonly session: PrisonCellSession;
    /** 贖金入帳（由畫面層接到錢包） */
    readonly grantGold: (amount: number) => void;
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
        else this._notice = res.line;
        return this._notice;
    }

    /** 釋放：移出監獄，原勢力邦交提高（白話說明由 GameSession 結果的 line 提供）。回傳畫面通知 */
    async release(targetUid: string): Promise<string> {
        const res = await this._deps.session.releaseImprisoned(targetUid);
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
