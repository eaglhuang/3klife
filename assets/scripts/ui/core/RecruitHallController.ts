// @spec-source → 使用者裁定 2026-10-25（MVP 至少 20 位武將可選）；gacha-config.json hero-pool；PROG-2-1089
/**
 * RecruitHallController — 大廳「招賢館」畫面的流程（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 名將池（hero-pool）一頁六框全身立繪（PortraitGallery，PROG-2-1126）；點框選人
 *   - 下方詳情列顯示五維；按「招募」→ 扣黃金、入名冊；已在名冊或黃金不足時停用並說明
 *
 * 宿命池（開局六位）不動；這裡是開局後的「指名招募」，讓玩家自己挑人。
 */
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { lobbyActionLock, lockedActionToast } from '../../core/systems/OfficerFeatureUnlocks';
import { PORTRAIT_GALLERY_PAGE_SIZE, PortraitGallery, PortraitGalleryItem } from './PortraitGallery';
import { anyStatCapped, battleCapStarNote, powerStatDisplay, type LayeredStatKey } from '../../core/systems/StatLayers';
import { zhOnly, type ZhTr } from '../../shared/ZhTr';

export interface RecruitHallFlowView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface RecruitHallDeps {
    /** 名將池候選（已對到 generals.json 的完整資料，依池內順序） */
    candidates: () => readonly GeneralConfig[];
    /** 目前名冊的武將 id */
    ownedIds: () => ReadonlySet<string>;
    /** 大牢與待處置的俘虜：不列入候選，也不可招募（不扣金） */
    heldIds?: () => ReadonlySet<string>;
    gold: () => number;
    spendGold: (amount: number) => boolean;
    /** 入名冊並存檔（GameSession.addGenerals） */
    recruit: (general: GeneralConfig) => Promise<void>;
    /** 翻譯函式（key, 繁中備援, 參數）；未傳則顯示繁中備援 */
    text?: ZhTr;
}

export const RECRUIT_ROWS_PER_PAGE = PORTRAIT_GALLERY_PAGE_SIZE;
export const RECRUIT_GOLD_COST = 3000;

export interface RecruitHallAccess {
    readonly allowed: boolean;
    /** 擋下時給玩家看的提示（含官職經驗需求與目前進度）；允許時為空字串 */
    readonly message: string;
}

/**
 * 招賢館能不能進：大廳選單入口與內政畫面入口共用這一個判斷（#2811 第 9 項），
 * 官職階位未達 officer-feature-unlocks.json 設定的解鎖階位（第 2 階）兩邊都擋；達到兩邊都開。
 * 沒有「只預覽」的入口：能進就是完整招賢館（招募仍受黃金與名冊限制）。
 */
export function recruitHallAccess(officerTier: number, officerExp?: number, tr: ZhTr = zhOnly): RecruitHallAccess {
    const lock = lobbyActionLock('recruitHall', officerTier);
    if (!lock.locked) return { allowed: true, message: '' };
    return { allowed: false, message: lockedActionToast(tr('ui.recruit.title', '招賢館'), lock, officerExp) };
}

function statLine(g: GeneralConfig, tr: ZhTr): string {
    const s = (key: LayeredStatKey): string => powerStatDisplay(g, key, undefined, 'star') ?? '0';
    const line = tr('ui.recruit.hall.stat_line', '武{0} 智{1} 統{2} 政{3} 魅{4}', s('str'), s('int'), s('lea'), s('pol'), s('cha'));
    // detailMeta 是單行：超過上限標 *，說明接在行尾
    return anyStatCapped([g]) ? `${line}　${battleCapStarNote()}` : line;
}

interface RecruitItem extends PortraitGalleryItem {
    general: GeneralConfig;
}

export class RecruitHallController {
    private readonly _gallery: PortraitGallery<RecruitItem>;
    private _notice = '';

    public constructor(private readonly _deps: RecruitHallDeps) {
        this._notice = this._tr('ui.recruit.hall.intro', '每位 {0} 黃金，招募後直接進名冊，可出征、結緣、上陣。', String(RECRUIT_GOLD_COST));
        this._gallery = new PortraitGallery(() => {
            const owned = this._deps.ownedIds();
            return this._open().map((general) => ({
                id: general.id,
                name: general.name,
                sub: owned.has(general.id) ? this._tr('ui.recruit.hall.owned', '已在名冊') : this._tr('ui.recruit.hall.cost_short', '{0} 金', String(RECRUIT_GOLD_COST)),
                portraitKey: general.id,
                tag: '',
                general,
            }));
        });
    }

    private _tr(key: string, zhTW: string, ...args: string[]): string {
        return this._deps.text ? this._deps.text(key, zhTW, ...args) : zhOnly(key, zhTW, ...args);
    }

    /** 可列出的候選：關押中的人不列（名冊裡已有的照舊列「已在名冊」） */
    private _open(): readonly GeneralConfig[] {
        const held = this._deps.heldIds?.();
        const owned = this._deps.ownedIds();
        return this._deps.candidates().filter((g) => owned.has(g.id) || !held?.has(g.id));
    }

    public get page(): number { return this._gallery.page; }

    public get pageCount(): number { return this._gallery.pageCount; }

    public prev(): void { this._gallery.prev(); }

    public next(): void { this._gallery.next(); }

    public select(slot: number): void { this._gallery.select(slot); }

    /** 本頁各框的立繪 key（空框不含） */
    public framePortraitKeys(): string[] {
        return this._gallery.pageItems().map((item) => item.portraitKey);
    }

    /** 本頁的武將（最多六位） */
    public pageGenerals(): GeneralConfig[] { return this._gallery.pageItems().map((item) => item.general); }

    public selectedGeneral(): GeneralConfig | null { return this._gallery.selected()?.general ?? null; }

    /** 選本頁第 index 框並招募（測試與舊呼叫端用） */
    public async recruitRow(index: number): Promise<boolean> {
        if (!this._gallery.pageItems()[index]) return false;
        this._gallery.select(index);
        return this.recruitSelected();
    }

    public async recruitSelected(): Promise<boolean> {
        const general = this._gallery.selected()?.general;
        if (!general) return false;
        if (this._deps.heldIds?.().has(general.id)) {
            this._notice = this._tr('ui.recruit.hall.notice_held', '{0} 正被關押，不能招募', general.name);
            return false;
        }
        if (this._deps.ownedIds().has(general.id)) {
            this._notice = this._tr('ui.recruit.hall.notice_owned', '{0} 已在名冊', general.name);
            return false;
        }
        if (!this._deps.spendGold(RECRUIT_GOLD_COST)) {
            this._notice = this._tr('ui.recruit.hall.notice_no_gold', '黃金不足，招募 {0} 需要 {1}', general.name, String(RECRUIT_GOLD_COST));
            return false;
        }
        await this._deps.recruit(general);
        this._notice = this._tr('ui.recruit.hall.notice_joined', '{0} 加入麾下！', general.name);
        return true;
    }

    public getFlowView(): RecruitHallFlowView {
        const owned = this._deps.ownedIds();
        const gold = this._deps.gold();
        const view = this._gallery.getView();
        const general = this._gallery.selected()?.general ?? null;
        const has = !!general && owned.has(general.id);
        const all = this._open();
        view.texts.goldLabel = this._tr('ui.recruit.hall.gold_label', '黃金 {0}　名將 {1} 位（已招 {2}）', String(gold), String(all.length), String(all.filter((g) => owned.has(g.id)).length));
        view.texts.detailName = general?.name ?? '';
        view.texts.detailMeta = general ? statLine(general, (k, z, ...a) => this._tr(k, z, ...a)) : '';
        view.texts.btnRecruitLabel = has ? this._tr('ui.recruit.hall.owned', '已在名冊') : this._tr('ui.recruit.hall.btn_recruit', '招募（{0} 金）', String(RECRUIT_GOLD_COST));
        view.texts.noticeLabel = this._notice;
        view.enabled.btnRecruit = !!general && !has && gold >= RECRUIT_GOLD_COST;
        return view;
    }
}
