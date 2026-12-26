// @spec-source → docs/ui-ux/tally-equip-spec.md；spec-1227b.md 第三節
/**
 * TallySlotController — 武將詳情「裝備」分頁的虎符裝上／更換／卸下／沒收（純邏輯，不依賴 cc）。
 *
 * 規則照舊版「適性」頁：每季一次、更換只算舊虎符的卸下分、本季換過只能強行沒收。
 * 忠誠前後值一律用 TigerTallyLoyalty 的規則函式試算，不先改資料。
 */
import type { TigerTallyCard, TigerTallyQuality } from '../models/TigerTallyCard';
import {
    applyTallyConfiscation,
    applyTallyLoyaltyChange,
    createTallyLoyaltyState,
    type TallyLoyaltyState,
} from './TigerTallyLoyalty';

/** 與 GameSession 的初始忠誠一致 */
export const TALLY_SLOT_INITIAL_LOYALTY = 50;

export interface TallySlotRosterEntry { readonly id: string; readonly templateId?: string; readonly name?: string }

/** GameSession 提供的資料與動作（只取用得到的部分） */
export interface TallySlotSession {
    readonly roster: readonly TallySlotRosterEntry[];
    readonly tallyCards: Readonly<Record<string, TigerTallyCard>>;
    readonly tallyHoldings: Readonly<Record<string, string | null>>;
    readonly tallyLoyalty: Readonly<Record<string, TallyLoyaltyState>>;
    readonly gameTime: { readonly totalSeasonsElapsed: number };
    tallyOf(generalId: string): string | null;
    commitTallyChange(generalId: string, cardUid: string | null): Promise<TallyChangeResult>;
    confiscateTally(generalId: string): Promise<{ cardUid: string; loyalty: number } | null>;
}

export type TallyChangeResult =
    | { ok: true; before: number; after: number }
    | { ok: false; reason: 'SEASON_LIMIT' | 'INVALID' };

/** 挑選清單的一張卡；holderName 有值代表在別人身上、不能選 */
export interface TallySlotCandidate { readonly card: TigerTallyCard; readonly holderName: string | null }

export interface TallySlotState {
    /** 名冊上的武將 id（人物頁可能傳模板 id 進來） */
    readonly generalId: string;
    readonly generalName: string;
    readonly current: TigerTallyCard | null;
    /** 不含自己身上那張；可選的排前面 */
    readonly candidates: readonly TallySlotCandidate[];
}

export type TallyPreview =
    | { kind: 'change'; before: number; after: number }
    /** 轉蛋名將：忠誠鎖定 */
    | { kind: 'locked' }
    | { kind: 'season_limit' };

export function rosterEntryOf(session: TallySlotSession, detailId: string): TallySlotRosterEntry | null {
    return session.roster.find((g) => g.id === detailId) ?? session.roster.find((g) => g.templateId === detailId) ?? null;
}

/** 不在名冊回 null（畫面整區不顯示） */
export function buildTallySlotState(session: TallySlotSession, detailId: string): TallySlotState | null {
    const owner = rosterEntryOf(session, detailId);
    if (!owner) return null;
    const currentUid = session.tallyOf(owner.id);
    const candidates = Object.keys(session.tallyCards).sort()
        .filter((uid) => uid !== currentUid)
        .map((uid): TallySlotCandidate => {
            const holder = session.tallyHoldings[uid] ?? null;
            const holderName = holder === null ? null : session.roster.find((g) => g.id === holder)?.name ?? holder;
            return { card: session.tallyCards[uid], holderName };
        })
        .sort((a, b) => Number(a.holderName !== null) - Number(b.holderName !== null));
    return {
        generalId: owner.id,
        generalName: owner.name ?? owner.id,
        current: currentUid ? session.tallyCards[currentUid] ?? null : null,
        candidates,
    };
}

function loyaltyOf(session: TallySlotSession, generalId: string): TallyLoyaltyState {
    return session.tallyLoyalty[generalId] ?? createTallyLoyaltyState(TALLY_SLOT_INITIAL_LOYALTY);
}

function preview(session: TallySlotSession, generalId: string, action: 'equip' | 'unequip', quality: TigerTallyQuality): TallyPreview {
    const state = loyaltyOf(session, generalId);
    const result = applyTallyLoyaltyChange(state, action, quality, session.gameTime.totalSeasonsElapsed);
    if (!result.ok) return { kind: 'season_limit' };
    return state.isGachaHero ? { kind: 'locked' } : { kind: 'change', before: state.loyalty, after: result.state.loyalty };
}

/** 空槽裝上看新虎符品階；更換只算舊虎符的卸下 */
export function previewTallyEquip(session: TallySlotSession, state: TallySlotState, next: TigerTallyCard): TallyPreview {
    return state.current
        ? preview(session, state.generalId, 'unequip', state.current.quality)
        : preview(session, state.generalId, 'equip', next.quality);
}

export function previewTallyUnequip(session: TallySlotSession, state: TallySlotState): TallyPreview | null {
    return state.current ? preview(session, state.generalId, 'unequip', state.current.quality) : null;
}

export function previewTallyConfiscate(session: TallySlotSession, generalId: string): TallyPreview {
    const state = loyaltyOf(session, generalId);
    return state.isGachaHero ? { kind: 'locked' } : { kind: 'change', before: state.loyalty, after: applyTallyConfiscation(state).loyalty };
}

/** 三個動作共用一把鎖：處理中的連點直接忽略（回 null） */
export class TallySlotActions {
    private _busy = false;

    constructor(private readonly _session: TallySlotSession) {}

    public get busy(): boolean { return this._busy; }

    public equip(generalId: string, cardUid: string): Promise<TallyChangeResult | null> {
        return this._once(() => this._session.commitTallyChange(generalId, cardUid));
    }

    public unequip(generalId: string): Promise<TallyChangeResult | null> {
        return this._once(() => this._session.commitTallyChange(generalId, null));
    }

    /** true＝已沒收 */
    public confiscate(generalId: string): Promise<boolean | null> {
        return this._once(async () => (await this._session.confiscateTally(generalId)) !== null);
    }

    private async _once<T>(run: () => Promise<T>): Promise<T | null> {
        if (this._busy) return null;
        this._busy = true;
        try {
            return await run();
        } finally {
            this._busy = false;
        }
    }
}
