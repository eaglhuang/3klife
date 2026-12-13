/**
 * PrisonCellController — 監獄列表與探望的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 列出 session.prison.prisoners 的關押中俘虜（資料列見 PrisonCell.buildPrisonCellRows），每頁 PAGE_SIZE 位
 *   - 每列的「探望」按鈕：選中該人並回傳一句台詞，同時放進 notice
 *   - getView() 產出畫面節點 id → 文字／顯示／可按 的對照表（畫面層只套用，不判斷）
 *   - 大廳入口 entryView()：有俘虜才顯示，並標出人數
 *   - 沒有招降、釋放按鈕：規格未定，不在此實作（按鈕位置預留，不顯示）
 */
import {
    buildPrisonCellRows,
    PRISON_TEXT,
    pickVisitLine,
    type PrisonCellRow,
    type PrisonEntryWithOptionalFields,
} from '../../core/systems/PrisonCell';
import type { PrisonState } from '../../core/systems/PrisonerOfWar';
import {
    PRISON_GIFTS,
    recruitBlockReason,
    visitBlockReason,
    type PrisonGift,
    type PrisonVisitResult,
    type RecruitRollResult,
} from '../../core/systems/PrisonActions';

/** 送禮按鈕的文字鍵（PRISON_TEXT／i18n） */
const GIFT_LABEL_KEY: Readonly<Record<PrisonGift, keyof typeof PRISON_TEXT>> = {
    wine: 'giftWine',
    book: 'giftBook',
    clothes: 'giftClothes',
};

/** 有性格台詞的代號；其餘（含沒有性格）走 none */
const REPLY_PERSONALITIES: readonly string[] = ['Loyal', 'Brave', 'Wise', 'Playful'];

export const PRISON_PAGE_SIZE = 6;

export interface PrisonCellDeps {
    /** 選填：語系查詢（i18n key → 譯文）；未給或查無則用 zh-TW 基底字串 */
    readonly translate?: (key: string) => string | undefined;
    session: {
        readonly prison: PrisonState;
        /** 與 GameSession.gameTime 同一座標；PrisonEntry.imprisonedSeason 亦為此季數 */
        readonly gameTime: { readonly totalSeasonsElapsed: number };
        /** 以下為可選：有才能探望記數、招降、釋放（GameSession 皆已提供） */
        recordPrisonVisit?(targetUid: string, gift?: PrisonGift): Promise<PrisonVisitResult | null>;
        recruitImprisoned?(targetUid: string): Promise<RecruitRollResult | null>;
        releaseImprisoned?(targetUid: string): Promise<{ nationId: string | null } | null>;
    };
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
    private _selectedUid: string | null = null;
    private _page = 0;
    private _notice = '';

    constructor(private readonly _deps: PrisonCellDeps) {}

    /** 畫面字串：先查 i18n（prison.<key>），查無就用 zh-TW 基底 */
    private _text(key: keyof typeof PRISON_TEXT): string {
        return this._deps.translate?.(`prison.${key}`) || PRISON_TEXT[key];
    }

    private get _unknownLabel(): string {
        return this._text('unknown');
    }

    private get _now(): number {
        return this._deps.session.gameTime.totalSeasonsElapsed;
    }

    private get _entries(): PrisonEntryWithOptionalFields[] {
        return this._deps.session.prison.prisoners as PrisonEntryWithOptionalFields[];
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

    /** 目前頁的資料列（最多 PAGE_SIZE 位） */
    pageRows(): PrisonCellRow[] {
        const start = this.page * PRISON_PAGE_SIZE;
        return this.rows().slice(start, start + PRISON_PAGE_SIZE);
    }

    get selectedUid(): string | null {
        const rows = this.rows();
        if (rows.some((r) => r.targetUid === this._selectedUid)) return this._selectedUid;
        return rows[0]?.targetUid ?? null;
    }

    select(targetUid: string): boolean {
        if (!this.rows().some((r) => r.targetUid === targetUid)) return false;
        this._selectedUid = targetUid;
        return true;
    }

    /** 探望選中的俘虜（不送禮）；沒有人可探望回 null，本季已達上限也回 null 並留下通知 */
    visit(): string | null {
        const uid = this.selectedUid;
        if (!uid) return null;
        const name = this.rows().find((r) => r.targetUid === uid)?.targetName ?? '';
        if (!this._canVisit(uid)) {
            this._notice = fill(this._text('visitCapped'), { name });
            return null;
        }
        const line = pickVisitLine(uid, this._now);
        this._notice = `${name}：${line}`;
        void this._deps.session.recordPrisonVisit?.(uid);
        return line;
    }

    /**
     * 探望並送禮（酒／書／衣）：依俘虜性格加好感，回傳通知字串。
     * 本季次數達上限只留通知、不加好感；找不到人也只留通知。
     */
    async visitWithGift(targetUid: string, gift: PrisonGift): Promise<string> {
        const name = this.rows().find((r) => r.targetUid === targetUid)?.targetName ?? '';
        if (!this._deps.session.recordPrisonVisit || !this._entries.some((p) => p.targetUid === targetUid)) {
            this._notice = this._text('notFound');
        } else if (!this._canVisit(targetUid)) {
            this._notice = fill(this._text('visitCapped'), { name });
        } else {
            const res = await this._deps.session.recordPrisonVisit(targetUid, gift);
            if (!res) this._notice = this._text('notFound');
            else if (res.blockedBy) this._notice = fill(this._text('visitCapped'), { name });
            else {
                const p = res.personality;
                const reply = this._text(`giftReply.${p && REPLY_PERSONALITIES.includes(p) ? p : 'none'}` as keyof typeof PRISON_TEXT);
                this._notice = fill(this._text('giftNotice'), { name, reply, n: res.affectionDelta });
            }
        }
        this._selectedUid = null;
        return this._notice;
    }

    /** 本季還能不能探望：有該人、session 有記數、且未達季上限 */
    private _canVisit(targetUid: string): boolean {
        const entry = this._entries.find((p) => p.targetUid === targetUid);
        if (!entry) return false;
        return visitBlockReason(entry, this._now) === null;
    }

    /** 招降：成功入名冊並離開監獄；失敗或冷卻中只會留下通知。回傳畫面通知字串 */
    async recruit(targetUid: string): Promise<string> {
        const row = this.rows().find((r) => r.targetUid === targetUid);
        const name = row?.targetName ?? '';
        const res = await this._deps.session.recruitImprisoned?.(targetUid);
        if (!res) this._notice = this._text('notFound');
        else if (res.blockedBy === 'NO_GENERAL_DATA') this._notice = fill(this._text('recruitNoData'), { name });
        else if (res.blockedBy === 'COOLDOWN') this._notice = fill(this._text('recruitBlocked'), { name });
        else if (res.ok) this._notice = fill(this._text('recruitOk'), { name });
        else this._notice = fill(this._text('recruitFail'), { name });
        this._selectedUid = null;
        return this._notice;
    }

    /** 釋放：移出監獄，對方勢力好感提高（寫回 RivalNations） */
    async release(targetUid: string): Promise<string> {
        const row = this.rows().find((r) => r.targetUid === targetUid);
        const name = row?.targetName ?? '';
        const res = await this._deps.session.releaseImprisoned?.(targetUid);
        if (!res) this._notice = this._text('notFound');
        else if (res.nationId && row?.factionLabel) this._notice = fill(this._text('releaseDone'), { name, nation: row.factionLabel });
        else this._notice = fill(this._text('releaseDoneNoNation'), { name });
        this._selectedUid = null;
        return this._notice;
    }

    /** 招降是否可按：有列、資料齊全、不在冷卻中，且 session 有提供招降 */
    private _canRecruit(targetUid: string): boolean {
        if (!this._deps.session.recruitImprisoned) return false;
        const entry = this._entries.find((p) => p.targetUid === targetUid);
        if (!entry) return false;
        return recruitBlockReason(entry, this._now) === null;
    }

    /** 列上的「探望」：先選中該人再探望 */
    visitRow(targetUid: string): string | null {
        if (!this.select(targetUid)) return null;
        return this.visit();
    }

    /** 大廳入口：沒有俘虜就隱藏；標出人數 */
    entryView(): { visible: boolean; label: string } {
        const n = this.count();
        return { visible: n > 0, label: `${PRISON_TEXT.entry}（${n}）` };
    }

    getView(): PrisonCellView {
        const rows = this.pageRows();
        const texts: Record<string, string> = {
            prisonTitle: PRISON_TEXT.title,
            prisonCount: fill(PRISON_TEXT.countLine, { n: this.count() }),
            prisonPager: fill(PRISON_TEXT.pageLine, { page: this.page + 1, total: this.pageCount() }),
            prisonEmptyHint: this.count() === 0 ? PRISON_TEXT.empty : '',
            prisonNotice: this._notice,
            prisonPrevLabel: PRISON_TEXT.prev,
            prisonNextLabel: PRISON_TEXT.next,
            closePrisonLabel: PRISON_TEXT.close,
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
            enabled[`btnPrisonVisit${i}`] = row !== undefined;
            texts[`prisonVisitLabel${i}`] = this._text('visit');
            texts[`prisonRecruitLabel${i}`] = this._text('recruitBtn');
            texts[`prisonReleaseLabel${i}`] = this._text('releaseBtn');
            enabled[`btnPrisonRecruit${i}`] = row !== undefined && this._canRecruit(row.targetUid);
            enabled[`btnPrisonRelease${i}`] = row !== undefined && this._deps.session.releaseImprisoned !== undefined;
            for (const gift of PRISON_GIFTS) {
                texts[`prisonGiftLabel_${gift}${i}`] = this._text(GIFT_LABEL_KEY[gift]);
                enabled[`btnPrisonGift_${gift}${i}`] = row !== undefined && this._deps.session.recordPrisonVisit !== undefined && this._canVisit(row.targetUid);
            }
            texts[`prisonRowName${i}`] = row?.targetName ?? '';
            texts[`prisonRowHeld${i}`] = row
                ? fill(PRISON_TEXT.heldLine, { v: row.seasonsHeld === null ? this._unknownLabel : `${row.seasonsHeld} ${PRISON_TEXT.seasonUnit}` })
                : '';
            texts[`prisonRowFaction${i}`] = row
                ? fill(PRISON_TEXT.factionLine, { v: row.factionLabel ?? this._unknownLabel })
                : '';
        }
        return { texts, actives, enabled };
    }
}
