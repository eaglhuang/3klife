// @spec-source → 武將年度願望系統規格書.md（PROG-2-10380，doc_spec_1541）§4 流程 1 年初抽選、§7 第 4 題（年中不可換）
/**
 * HeroWishPickController — 年初三選一（純邏輯，不依賴 cc）。
 *
 * 職責：年初由引導官阿米抽三個不重複的年度願望（drawHeroWishChoices），玩家點其中一個即定案，
 *       定案結果交給 commit port 寫回年度存檔。定案後不可再換（規格 §7 第 4 題未裁決前維持年初定案）。
 * 不負責：存檔格式與寫入（呼叫端 GameSession 提供 commit）、畫面掛載（年初流程接線）、
 *       年中進度與年末結算（走 HeroWishes.ts 的 evaluateHeroWish／settleHeroWish）。
 * 呼叫端注意：今年已定案時不應再開年初流程；pickedWishId 只是防重入保險。
 * 文案：玩家可見字串經 t() 取得（ui.herowish.*，四語系）；願望名稱、說明與台詞取自 hero-wishes.json。
 * Unity 對照：Presenter。
 */
import {
    drawHeroWishChoices,
    guideText,
    heroWishCopy,
    loadHeroWishTable,
    type HeroWishDef,
    type HeroWishGender,
    type HeroWishRequirement,
    type HeroWishTable,
} from '../../core/systems/HeroWishes';

/** 年初三選一的選項數（版面固定三格） */
export const HERO_WISH_PICK_SLOTS = 3;

export interface HeroWishPickRecord {
    readonly year: number;
    readonly wishId: string;
    readonly offeredIds: readonly string[];
}

export type HeroWishPickT = (key: string, params?: Record<string, string | number>) => string;

export interface HeroWishPickDeps {
    readonly year: number;
    readonly gender: HeroWishGender;
    /** 亂數 [0,1)；測試注入固定序列，正式由呼叫端給 Math.random */
    readonly rng: () => number;
    /** 去年定下的願望 id；年初抽選時排除 */
    readonly lastYearWishId?: string | null;
    /** 今年已定案的願望 id；有值時 pick 一律拒絕 */
    readonly pickedWishId?: string | null;
    /** 定案寫回 port：呼叫端把 record 存進年度存檔 */
    readonly commit: (record: HeroWishPickRecord) => void;
    /** 文案查詢（ui.herowish.* 鍵值） */
    readonly t: HeroWishPickT;
    /** 願望表；沒給時用 hero-wishes.json */
    readonly table?: HeroWishTable;
}

export interface HeroWishPickFlowView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

/** 條件文字（數值與名稱由資料給，單位與語氣由 i18n 決定） */
export function heroWishRequirementText(req: HeroWishRequirement, t: HeroWishPickT): string {
    const params = { label: req.label, value: req.value };
    if (req.kind === 'rank-max') return t('ui.herowish.reqRankMax', params);
    if (req.kind === 'counter-min') return t('ui.herowish.reqCounterMin', params);
    return t('ui.herowish.reqCounterMax', params);
}

export class HeroWishPickController {
    private readonly _choices: readonly HeroWishDef[];
    private _pickedId: string | null;
    private _message = '';

    constructor(private readonly _deps: HeroWishPickDeps) {
        const table = _deps.table ?? loadHeroWishTable();
        const exclude = _deps.lastYearWishId ? [_deps.lastYearWishId] : [];
        this._choices = drawHeroWishChoices(table, _deps.rng, { exclude, count: HERO_WISH_PICK_SLOTS });
        this._pickedId = _deps.pickedWishId ?? null;
    }

    /** 本年抽出的三個選項（順序即畫面由上而下） */
    public get choices(): readonly HeroWishDef[] {
        return this._choices;
    }

    /** 已定案的願望 id；尚未定案為 null */
    public get pickedWishId(): string | null {
        return this._pickedId;
    }

    public get message(): string {
        return this._message;
    }

    /** 點第 index 個選項即定案；成功回 true 並寫回一次，失敗不寫回 */
    public pick(index: number): boolean {
        const { t } = this._deps;
        if (this._pickedId !== null) {
            this._message = t('ui.herowish.alreadyPicked');
            return false;
        }
        const wish = this._choices[index];
        if (!wish) {
            this._message = t('ui.herowish.invalidChoice');
            return false;
        }
        this._deps.commit({
            year: this._deps.year,
            wishId: wish.id,
            offeredIds: this._choices.map(w => w.id),
        });
        this._pickedId = wish.id;
        this._message = t('ui.herowish.picked', { title: wish.title });
        return true;
    }

    /** 版面 FlowView：key 與 hero-wish-pick-main 版面節點 id 一一對應 */
    public getFlowView(): HeroWishPickFlowView {
        const { t, gender } = this._deps;
        const texts: Record<string, string> = {
            hwIntroLabel: t('ui.herowish.intro', { guide: guideText() }),
            hwResultLabel: this._message,
        };
        const enabled: Record<string, boolean> = {};
        for (let i = 0; i < HERO_WISH_PICK_SLOTS; i++) {
            const wish = this._choices[i];
            enabled[`hwOption${i}`] = !!wish && this._pickedId === null;
            if (!wish) {
                texts[`hwOption${i}Label`] = '';
                texts[`hwOption${i}Desc`] = '';
                texts[`hwOption${i}Req`] = '';
                texts[`hwOption${i}Copy`] = '';
                continue;
            }
            texts[`hwOption${i}Label`] = t('ui.herowish.optionTitle', {
                title: wish.title,
                reward: t('ui.herowish.reward', { silver: wish.rewardSilver }),
            });
            texts[`hwOption${i}Desc`] = wish.desc;
            texts[`hwOption${i}Req`] = wish.requirements
                .map(req => heroWishRequirementText(req, t))
                .join(t('ui.herowish.reqJoin'));
            texts[`hwOption${i}Copy`] = heroWishCopy(wish, 'offer', gender);
        }
        return { texts, actives: { hwResultLabel: this._message !== '' }, enabled };
    }
}
