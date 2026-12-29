// @spec-source → 血統傳承G4百年門閥_開宗立派與天下郡望規格書.md §E #4（天下求親市場）；PROG-2-1811
/**
 * MarriageProposalPopupController — 名門求親彈窗的流程（純邏輯，不依賴 cc）
 *
 * 所有 texts / actives / enabled 的 key 都等於 marriage-proposal-main.json 的節點 id，
 * tests/MarriageProposal.test.ts 會逐一比對。
 *
 * Unity 對照：MVP 的 Presenter。按鈕 onClick 只呼叫 Respond，畫面層拿 GetView() 一次刷新。
 */
import { HOUSEHOLD_MINOR_KEY, HOUSEHOLD_MINOR_TEXT } from '../../core/systems/AdultGate';
import { clanPerkVisible, factorDetailVisible, kinshipScanVisible, type MilestoneStage } from '../../core/systems/FamilyMilestone';
import { ITEM_ORACLE_TOKEN } from '../../core/systems/ItemDef';
import { RUMOR_STAT_KEYS, rumorRouteName, nextRumorStat, type RumorStatKey } from '../../core/systems/MatchRumor';
import { marriageAcceptLabel, marriageGiftLine, marriageProposalLine, marriageSuitorLine, type MarriageProposal } from '../../core/systems/MarriageProposal';
import { STAT_PROBE_COST, statProbeLine } from '../../core/systems/PedigreeProbe';
import { zhOnly, type ZhTr } from '../../shared/ZhTr';

export interface MarriageProposalPopupView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface MarriageProposalPopupDeps {
    session: {
        readonly marriageProposal: MarriageProposal | null;
        /** 家族階段（總綱 M_stage）；沒有提供時視為全開 */
        readonly milestoneStage?: MilestoneStage;
        readonly displayStage?: MilestoneStage;
        respondMarriageProposal(accept: boolean, grantGold: (amount: number) => void): Promise<{ ok: boolean }>;
        itemCount(itemId: string): number;
        isStatProbed(generalId: string, stat: RumorStatKey): boolean;
        probeStat(generalId: string, stat: RumorStatKey): Promise<boolean>;
        /** 配偶名額已滿 */
        readonly spouseSlotsFull?: boolean;
        isAdultHousehold?(): boolean;
        householdMarriageNotice?(): { key: string; text: string };
        /** 對象過世或已成家就作廢 */
        voidStaleMarriageProposal?(): string | null;
    };
    translate?: (key: string, fallback: string) => string;
    grantGold: (amount: number) => void;
    /** 按應允被未成年擋下時的一句說明（大廳接 toast） */
    announce?: (text: string) => void;
}

const SPOUSE_FULL_TEXT = '配偶名額已滿，只能婉拒。';

export class MarriageProposalPopupController {
    private _notice = '';
    private _probeStat: RumorStatKey = RUMOR_STAT_KEYS[0];

    constructor(private readonly _deps: MarriageProposalPopupDeps) {}

    hasPending(): boolean {
        return this._deps.session.marriageProposal !== null;
    }

    open(): void {
        this._notice = '';
    }

    /** 打開前先確認對象還在議親之列 */
    refreshPending(): boolean {
        this._deps.session.voidStaleMarriageProposal?.();
        return this.hasPending();
    }

    async respond(accept: boolean): Promise<boolean> {
        const proposal = this._deps.session.marriageProposal;
        if (!proposal) return false;
        // 應允被擋（當家未成年）：按鈕要有回應，說一句；只看應允，婉拒不講
        const minorBlocked = accept && this._deps.session.isAdultHousehold?.() === false;
        const result = await this._deps.session.respondMarriageProposal(accept, this._deps.grantGold);
        if (result.ok) {
            this._notice = accept
                ? this._t('ui.marriage.notice.accept', '{0} 入我門下，收下聘禮黃金 {1}。', proposal.suitor.name, String(proposal.giftGold))
                : this._t('ui.marriage.notice.decline', '已婉拒{0}氏的提親。', proposal.family);
        } else if (minorBlocked) {
            const household = this._deps.session.householdMarriageNotice?.() ?? { key: HOUSEHOLD_MINOR_KEY, text: HOUSEHOLD_MINOR_TEXT };
            this._deps.announce?.(this._t(household.key, household.text));
        }
        return result.ok;
    }

    /** 文字取翻譯（translate 沒給就用繁中原文），參數依 {0}{1} 代入 */
    private _t(key: string, zhTW: string, ...args: string[]): string {
        return zhOnly(key, this._deps.translate?.(key, zhTW) ?? zhTW, ...args);
    }

    cycleProbeStat(): void {
        this._probeStat = nextRumorStat(this._probeStat);
    }

    /** 對象的武將 id 就是提親 id，應允後在結緣畫面不必重查（PROG-2-1835） */
    async probeSuitorStat(): Promise<boolean> {
        const proposal = this._deps.session.marriageProposal;
        if (!proposal || !factorDetailVisible(this._unlockStage())) return false;
        return this._deps.session.probeStat(proposal.id, this._probeStat);
    }

    private _unlockStage(): MilestoneStage {
        return this._deps.session.milestoneStage ?? 4;
    }

    getView(): MarriageProposalPopupView {
        const { session } = this._deps;
        const probeVisible = factorDetailVisible(this._unlockStage());
        const displayStage = this._deps.session.displayStage ?? this._unlockStage();
        const showAlliance = kinshipScanVisible(displayStage);
        const proposal = session.marriageProposal;
        const stat = this._probeStat;
        const full = proposal !== null && session.spouseSlotsFull === true;
        const fullText = 'ui.marriage.spouse_full';
        const minor = proposal !== null && session.isAdultHousehold?.() === false;
        const household = session.householdMarriageNotice?.() ?? { key: HOUSEHOLD_MINOR_KEY, text: HOUSEHOLD_MINOR_TEXT };
        const fullNotice = minor
            ? this._deps.translate?.(household.key, household.text) ?? household.text
            : full ? this._deps.translate?.(fullText, SPOUSE_FULL_TEXT) ?? SPOUSE_FULL_TEXT : '';
        const tokens = session.itemCount(ITEM_ORACLE_TOKEN);
        const probed = proposal !== null && session.isStatProbed(proposal.id, stat);
        const tr: ZhTr = (key, zhTW, ...args) => this._t(key, zhTW, ...args);
        return {
            texts: {
                mpTitle: this._t('ui.marriage.mp.title', '名門求親'),
                closeMpLabel: proposal ? this._t('ui.marriage.mp.later', '稍後') : this._t('ui.close', '關閉'),
                mpEmptyHint: this._t('ui.marriage.mp.empty', '目前沒有上門提親的名門。'),
                mpLine: proposal ? marriageProposalLine(proposal, showAlliance, tr) : '',
                mpSuitor: proposal ? marriageSuitorLine(proposal, tr) : '',
                mpGift: proposal ? marriageGiftLine(proposal, showAlliance, clanPerkVisible(displayStage), tr) : '',
                mpNotice: this._notice || fullNotice,
                acceptMpLabel: proposal ? marriageAcceptLabel(proposal, tr) : this._t('ui.marriage.mp.accept', '應允'),
                declineMpLabel: this._t('ui.marriage.mp.decline', '婉拒'),
                cycleMpStatLabel: this._t('ui.marriage.mp.probe_route', '細查維度：{0}', rumorRouteName(stat, tr)),
                probeMpStatLabel: probed ? this._t('ui.marriage.mp.probed', '已細查') : this._t('ui.marriage.mp.probe', '細查（{0} 券）', String(STAT_PROBE_COST)),
                mpStatLine: proposal ? `${statProbeLine(stat, tr, { name: proposal.suitor.name, stats: proposal.suitor, probed })}${this._t('ui.marriage.mp.stat_tail', '｜求籤令 ×{0}', String(tokens))}` : '',
            },
            actives: {
                mpPanel: proposal !== null,
                // 提示優先：有提示時嫁妝列隱藏，提示框佔它的位置（見 marriageNoticeSlot）
                mpGift: proposal !== null && !(this._notice || fullNotice),
                mpEmptyHint: proposal === null && this._notice === '',
                btnCycleMpStat: probeVisible,
                btnProbeMpStat: probeVisible,
                mpStatLine: probeVisible,
            },
            enabled: {
                btnCloseMp: true,
                btnAcceptMp: proposal !== null && !full,
                btnDeclineMp: proposal !== null,
                btnCycleMpStat: proposal !== null,
                btnProbeMpStat: probeVisible && proposal !== null && !probed && tokens >= STAT_PROBE_COST,
            },
        };
    }
}
