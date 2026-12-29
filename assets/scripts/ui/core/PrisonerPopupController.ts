// @spec-source → 俘虜處理系統（POW_Record、四選一處置、監獄）；PROG-2-0073 邏輯、PROG-2-0082 畫面
/**
 * PrisonerPopupController — 俘虜四選一彈窗的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 列出 session.prison.pending 的待處置俘虜，上一位 / 下一位切換
 *   - 四個選項：勸降 / 招募 / 無期徒刑 / 放走，文字取自 powOptionLabels
 *   - 依目前資源決定按鈕能不能按：已勸降失敗不能再勸降；黃金或城市兵源不足不能招募；監獄滿不能關押
 *   - 選定後 → GameSession.resolvePrisoner()，招募花的黃金由這裡從錢包扣（session 不管錢包）
 *
 * 所有 texts / actives / enabled 的 key 都等於 prisoner-popup-main.json 的節點 id，
 * tests/M5ViewSpec.test.ts 會逐一比對。
 *
 * Unity 對照：MVP 的 Presenter。按鈕 onClick 只呼叫 Cycle / Decide，畫面層拿 GetView() 一次刷新。
 */
import { PRISONER_GIFT_AFFECTION } from '../../core/systems/PrisonerGift';
import { seasonFullGiftLine, seasonPartialGiftLine } from './SeasonGiftLines';
import { withSavesHeld } from '../../core/systems/SavesHeld';
import { settleEpiphanyOffer } from './PrisonerEpiphanyAsk';
import { captiveFemaleLine } from '../../core/systems/FemaleSourcePresenter';
import { prisonerGiftFailLine, prisonerGiftLine, PRISONER_GIFT_GOLD, type PrisonerGiftResult } from '../../core/systems/PrisonerGift';
import type { MilitaryReserve } from '../../core/systems/MilitaryReserve';
import {
    powOptionLabels,
    POW_FAIL_TEXT,
    powResultLine,
    prisonCapacityOf,
    type PendingPrisoner,
    type PowDecision,
    type PowResolution,
    type PrisonState,
} from '../../core/systems/PrisonerOfWar';

export interface PrisonerPopupView {
    targetUid: string | null;
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface PrisonerPopupDeps {
    session: {
        readonly prison: PrisonState;
        readonly military: MilitaryReserve;
        /** 主城等級，決定監獄容量（ECO-14）；未提供時視為第 1 級 */
        readonly territoryLevel?: number;
        resolvePrisoner(targetUid: string, decision: PowDecision, options?: { gold?: number; askEpiphany?: boolean }): Promise<(PowResolution & { epiphanyOffer?: { cost: number } }) | null>;
        giftPrisoner(targetUid: string, gold: number): Promise<PrisonerGiftResult | null>;
        /** 待處置俘虜的 id 同時在名冊：回 alive／dead，否則 null（只查） */
        pendingTwinStatus?(targetUid: string): 'alive' | 'dead' | null;
        /** 本季還能加多少好感（每季上限） */
        seasonFriendshipRoom?(targetUid: string): number;
        acceptReleaseEpiphany?(supplies: number): Promise<{ suppliesSpent: number } | null>;
    };
    wallet: {
        gold(): number;
        /** 扣黃金；餘額不足回傳 false */
        spendGold(amount: number): boolean;
    };
    /** 放走後的頓悟小卡：回 true＝按「學」；沒給就維持舊行為（直接頓悟扣款） */
    askEpiphany?: (offer: { cost: number; gold: number }) => Promise<boolean>;
    onEpiphanyNothing?: () => void;
    /** i18n 查詢（key, fallback）；沒給就直接用 fallback */
    translate?: (key: string, fallback: string) => string;
}

const RARITY_TEXT: Record<string, string> = { R: 'R', SR: 'SR', SSR: 'SSR' };

export class PrisonerPopupController {
    /** 已提示過「這次只會加 N」的對象 */
    private _partialAsked: string | null = null;
    private _targetUid: string | null = null;
    private _notice = '';

    constructor(private readonly _deps: PrisonerPopupDeps) {}

    pending(): PendingPrisoner[] {
        return this._deps.session.prison.pending;
    }

    hasPending(): boolean {
        return this.pending().length > 0;
    }

    get targetUid(): string | null {
        return this._resolve()?.record.targetUid ?? null;
    }

    open(): void {
        this._notice = '';
    }

    cycle(step = 1): void {
        const list = this.pending();
        if (list.length === 0) return;
        const current = list.findIndex((p) => p.record.targetUid === this.targetUid);
        const base = current < 0 ? 0 : current;
        this._targetUid = list[(((base + step) % list.length) + list.length) % list.length].record.targetUid;
        this._notice = '';
    }

    async decide(decision: PowDecision): Promise<PowResolution | null> {
        const current = this._resolve();
        if (!current) return null;
        const twin = this._deps.session.pendingTwinStatus?.(current.record.targetUid) ?? null;
        // 效果和扣款寫在同一筆
        const resolution = await withSavesHeld(this._deps.session, async () => {
            const done = await this._deps.session.resolvePrisoner(current.record.targetUid, decision, { gold: this._deps.wallet.gold(), askEpiphany: !!this._deps.askEpiphany });
            if (done && done.goldSpent > 0) this._deps.wallet.spendGold(done.goldSpent);
            return done;
        });
        if (!resolution) {
            this._twinNotice(twin, current.record.targetUid);
            return null;
        }
        await settleEpiphanyOffer(this._deps, resolution.epiphanyOffer);
        this._notice = powResultLine(resolution);
        // 處置完的俘虜會從清單移除，指標交給 _resolve 落到下一位
        return resolution;
    }

    /** 對女俘虜送禮（PROG-2-1789）：黃金由這裡從錢包扣 */
    async gift(): Promise<PrisonerGiftResult | null> {
        const current = this._resolve();
        if (!current) return null;
        const room = this._deps.session.seasonFriendshipRoom?.(current.record.targetUid) ?? PRISONER_GIFT_AFFECTION;
        if (room > 0 && room < PRISONER_GIFT_AFFECTION && this._partialAsked !== current.record.targetUid) {
            this._partialAsked = current.record.targetUid;
            this._notice = seasonPartialGiftLine(room);
            return null;
        }
        this._partialAsked = null;
        const twin = this._deps.session.pendingTwinStatus?.(current.record.targetUid) ?? null;
        const result = await withSavesHeld(this._deps.session, async () => {
            const done = await this._deps.session.giftPrisoner(current.record.targetUid, this._deps.wallet.gold());
            if (done?.ok) this._deps.wallet.spendGold(done.goldSpent);
            return done;
        });
        if (!result) {
            this._twinNotice(twin, current.record.targetUid);
            return null;
        }
        if (result.ok) {
            this._notice = prisonerGiftLine(current.record.targetName, result.affectionGained);
        } else {
            this._notice = result.reason === 'SEASON_FULL' ? seasonFullGiftLine() : result.reason === 'GOLD_SHORT' ? POW_FAIL_TEXT.GOLD_SHORT : prisonerGiftFailLine(current.record.targetName);
        }
        return result;
    }

    /** 同 id 被註銷牢籍（session 回 null）時，給一句提示；只在真的已從清單移除時才講 */
    private _twinNotice(twin: 'alive' | 'dead' | null, uid: string): void {
        if (!twin || this.pending().some((p) => p.record.targetUid === uid)) return;
        this._notice = twin === 'alive'
            ? this._t('prisoner.twin.alive', '此人已在你的名冊中，不補償。')
            : this._t('prisoner.twin.dead', '此人已在你的名冊中，且已陣亡，不補償。');
    }

    private _t(key: string, fallback: string): string {
        return this._deps.translate ? this._deps.translate(key, fallback) : fallback;
    }

    getView(): PrisonerPopupView {
        const list = this.pending();
        const current = this._resolve();
        const prison = this._deps.session.prison;
        const military = this._deps.session.military;
        const gold = this._deps.wallet.gold();
        const slots = prisonCapacityOf(this._deps.session.territoryLevel ?? 1);

        const texts: Record<string, string> = {
            powTitle: '俘虜處置',
            powPager: current ? `${list.findIndex((p) => p.record.targetUid === current.record.targetUid) + 1} / ${list.length}` : '0 / 0',
            powEmptyHint: '目前沒有待處置的俘虜。',
            powResource: `黃金 ${gold} · 城市兵源 ${military.cityTroops} · 監獄 ${prison.prisoners.length}/${slots} · 名聲 ${prison.fame}`,
            powNotice: this._notice,
            powTarget: '敵將：－',
            persuadeLabel: '勸降',
            recruitLabel: '招募',
            imprisonLabel: '無期徒刑',
            releaseLabel: '放走',
            giftLabel: `送禮（${PRISONER_GIFT_GOLD} 金）`,
        };
        const actives: Record<string, boolean> = {
            powPanel: current !== null,
            powEmptyHint: current === null,
            btnGift: false,
        };
        const enabled: Record<string, boolean> = {
            btnClosePow: true,
            btnPrevPow: list.length > 1,
            btnNextPow: list.length > 1,
            btnPersuade: false,
            btnRecruit: false,
            btnImprison: false,
            btnRelease: false,
            btnGift: false,
        };
        if (!current) {
            return { targetUid: null, texts, actives, enabled };
        }

        const record = current.record;
        const labels = powOptionLabels(record);
        const persuadeFailed = record.decision === 'persuade';
        texts.powTarget = `敵將：${record.targetName}（${RARITY_TEXT[record.rarity] ?? record.rarity}）`;
        // 處置結果優先；還沒處置時才說女俘虜的台詞（PROG-2-1786）
        if (!this._notice) texts.powNotice = captiveFemaleLine({ ...(current.target as { gender?: string }), name: record.targetName });
        texts.persuadeLabel = persuadeFailed ? '勸降（已失敗，寧死不屈）' : labels.persuade;
        texts.recruitLabel = labels.recruit;
        texts.imprisonLabel = prison.prisoners.length >= slots ? '無期徒刑（監獄已滿）' : labels.imprison;
        texts.releaseLabel = labels.release;

        const open = record.decision === null || persuadeFailed;
        enabled.btnPersuade = record.decision === null;
        enabled.btnRecruit = open && gold >= record.options.recruitCost.gold && military.cityTroops >= record.options.recruitCost.troops;
        enabled.btnImprison = open && prison.prisoners.length < slots;
        enabled.btnRelease = open;
        // 只有女俘虜有禮可送；勸降失敗後翻臉，不能再送
        actives.btnGift = (current.target as { gender?: string }).gender === '女';
        enabled.btnGift = actives.btnGift && record.decision === null && gold >= PRISONER_GIFT_GOLD;
        return { targetUid: record.targetUid, texts, actives, enabled };
    }

    private _resolve(): PendingPrisoner | null {
        const list = this.pending();
        if (list.length === 0) return null;
        const found = list.find((p) => p.record.targetUid === this._targetUid);
        if (found) return found;
        this._targetUid = list[0].record.targetUid;
        return list[0];
    }
}
