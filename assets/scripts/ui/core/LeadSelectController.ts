// @spec-source → 見 docs/cross-reference-index.md
/**
 * LeadSelectController — 大廳選主將（PROG-2-1633 自 LobbyScene 拆出）
 *
 * 列出可出戰武將（每頁 LEAD_SELECT_PAGE_SIZE 位），點選指定、再點取消；換頁鈕循環翻頁。
 * 名冊、主將讀寫、出征編制入口與事件訂閱由宿主注入。
 */
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { buildLeadSelectView, LEAD_SELECT_PAGE_SIZE, nextLeadId, type LeadSelectView } from '../../core/services/LeadGeneralSelectRules';
import type { MentorHoldingsButtonBinding, MentorHoldingsHostLike } from './MentorHoldingsController';

/** 直屏版面每格有 Avatar<slot> 圖像節點；橫屏版沒有，找不到節點就略過（binder 無 getNode 時也略過） */
interface AvatarBinderLike {
    getNode?(id: string): { getComponent(type: unknown): unknown } | null;
}

export interface LeadSelectDeps<H extends MentorHoldingsHostLike> {
    mountHost(bindings: MentorHoldingsButtonBinding[]): Promise<H>;
    deployable(): readonly GeneralConfig[];
    leadId(): string | null;
    setLead(id: string | null): Promise<unknown>;
    openSortie(): void;
    /** 指定被拒時要跟玩家說的原因；沒有就不提示 */
    rejectedMessage?(id: string): string | null;
    toast(message: string, duration: number): void;
    warn(message: string, error: unknown): void;
}

export class LeadSelectController<H extends MentorHoldingsHostLike> {
    private _host: H | null = null;
    private _page = 0;

    constructor(private readonly _deps: LeadSelectDeps<H>) {}

    public get host(): H | null {
        return this._host;
    }

    public async mount(): Promise<void> {
        this._host = await this._deps.mountHost([
            ...Array.from({ length: LEAD_SELECT_PAGE_SIZE }, (_, slot) => ({
                buttonId: `btnLeadGeneral${slot}`,
                handler: () => { void this.clickGeneral(slot); },
            })),
            { buttonId: 'btnLeadPage', handler: () => { this._page += 1; this.refresh(); } },
            { buttonId: 'btnOpenSortie', handler: () => this._deps.openSortie() },
        ]);
        this.refresh();
    }

    private _view(): LeadSelectView {
        return buildLeadSelectView(this._deps.deployable(), this._deps.leadId(), this._page);
    }

    public refresh(): void {
        const binder = this._host?.binder;
        if (!binder) return;
        const view = this._view();
        this._page = view.page;
        const leadName = view.leadLabel === undefined ? '（不可出戰）' : (view.leadLabel ?? '預設');
        const texts: Record<string, string> = {
            leadTitleLabel: `出戰主將：${leadName}`,
            leadPageLabel: `換頁 ▶ ${view.page + 1}/${view.pageCount}`,
        };
        const actives: Record<string, boolean> = { btnLeadPage: view.pageCount > 1 };
        for (let slot = 0; slot < LEAD_SELECT_PAGE_SIZE; slot++) {
            const row = view.rows[slot];
            texts[`leadGeneralLabel${slot}`] = row ? `${row.selected ? '✓' : '　'} ${row.label}` : '－';
            actives[`btnLeadGeneral${slot}`] = row !== undefined;
        }
        binder.setTexts(texts);
        binder.setActives(actives);
        this._fillAvatars(binder as unknown as AvatarBinderLike, view);
    }

    /** 把每格武將的大頭填到 Avatar<slot>（重用現有頭像載入器與圖集，不新增貼圖） */
    private _fillAvatars(binder: AvatarBinderLike, view: LeadSelectView): void {
        if (typeof binder.getNode !== 'function') return;
        for (let slot = 0; slot < LEAD_SELECT_PAGE_SIZE; slot++) {
            const node = binder.getNode(`Avatar${slot}`);
            if (!node) continue;
            const row = view.rows[slot];
            const id = row?.id ?? null;
            void import('./GeneralAvatarLoader').then(async (m) => {
                const { Sprite } = await import('cc');
                const { borrowInto, dropBorrow } = await import('./AvatarBorrows');
                const sprite = node.getComponent(Sprite) as { spriteFrame: unknown } | null;
                if (!sprite) return;
                if (!id) { sprite.spriteFrame = null; dropBorrow(node as never); return; }
                const frame = await borrowInto(node as never, () => m.borrowGeneralAvatar(id));
                // 換頁後格子已換人就不貼，避免貼錯頭像
                if (frame && this._view().rows[slot]?.id === id) sprite.spriteFrame = frame;
            }).catch(() => undefined);
        }
    }

    public async clickGeneral(slot: number): Promise<void> {
        const row = this._view().rows[slot];
        if (!row) return;
        try {
            const next = nextLeadId(this._deps.leadId(), row.id);
            if ((await this._deps.setLead(next)) === false && next) {
                const reason = this._deps.rejectedMessage?.(next);
                if (reason) this._deps.toast(reason, 2);
            }
        } catch (error) {
            this._deps.warn('[LobbyScene] 主將存檔失敗', error);
            this._deps.toast('主將存檔失敗，請稍後再試', 2);
        }
    }
}
