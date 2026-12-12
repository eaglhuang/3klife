/**
 * SeasonShowTypes — 季末天下演出共用型別（PROG-2-12208，docs/season-turn-world-show.md §4、§6）
 *
 * 純型別，不依賴 cc。A 部分（分級／可信度／傳聞）與 B 部分（頭條／編排／存檔切片）共用。
 * 數值一律 provisional，實際參數放 assets/resources/data/season-show-grading.json。
 */

/** 事件分級：S 切身、A 耳目、B 大勢、C 風聞、D 背景 */
export type ShowGrade = 'S' | 'A' | 'B' | 'C' | 'D';

/** 可信度檔位（§6.3）：詳報／可靠／傳聞／風聲 */
export type CredibilityBand = 'detailed' | 'reliable' | 'rumor' | 'whisper';

/** 耳目種類（§6.1） */
export type EarKind =
    | 'ownCity'
    | 'retainer'
    | 'kin'
    | 'sworn'
    | 'heir'
    | 'student'
    | 'shop'
    | 'ally'
    | 'courier'
    | 'intel';

/** 失真種類（§6.5）：勝負顛倒、對象換人、數字誇大、子虛烏有 */
export type DistortKind = 'flip' | 'swap' | 'inflate' | 'fabricated';

/** 傳聞揭曉結果：證（屬實）／訛（訛傳） */
export type RumorVerdict = 'confirmed' | 'refuted';

/** 進入季末演出的天下事件（由 WorldEvent 轉入；欄位對應 §6.6） */
export interface ShowEventInput {
    id: string;
    /** 事件種類，例如 war、alliance、truce、marriage、unrest、festival、general_died */
    kind: string;
    /** 事發城（world-geo 城市 id）；缺省代表無明確地點 */
    cityId?: string;
    /** 事發州 id（選填，輔助耳目判斷） */
    provinceId?: string;
    involvesPlayer?: boolean;
    /** 需玩家抉擇（S 級，演出後進入既有 LordInteraction 彈窗） */
    needsChoice?: boolean;
    /** 事件牽涉的武將 id（陣亡、被俘、重傷的當事人等） */
    subjectIds?: string[];
    /** 事件牽涉的君主／勢力 id */
    actorIds?: string[];
    /** 物價事件的貨物 id */
    goodsId?: string;
    /** 事件規模（保底挑「最大」時用；無則視為 0） */
    magnitude?: number;
    /** 天下皆知的公開大事（可信度地板 0.30） */
    isPublic?: boolean;
    /** 勝負結果，供「勝負顛倒」使用 */
    outcome?: 'win' | 'lose';
    /** 數量（兵力、人數等），供「數字誇大」使用 */
    quantity?: number;
}

/** 玩家持有關係（分級與耳目都從這裡取） */
export interface PlayerHoldings {
    /** 玩家領地城 id */
    ownedCityIds: string[];
    /** 家臣、結義兄弟、至親、傳承人的武將 id（其生死被俘重傷為 S） */
    circleGeneralIds?: string[];
    /** 家臣所在城 */
    retainerCityIds?: string[];
    /** 結義所在城 */
    swornCityIds?: string[];
    /** 門生所在城 */
    studentCityIds?: string[];
    /** 商舖所在城 */
    shopCityIds?: string[];
    /** 盟友君主 id（分級用）與宿敵君主 id */
    allyLordIds?: string[];
    rivalLordIds?: string[];
    /** 玩家持有的貨物 id（物價大漲判 S） */
    heldGoodsIds?: string[];
}

/** 分級結果 */
export interface GradedEvent {
    event: ShowEventInput;
    grade: ShowGrade;
    /** 命中的規則 id（除錯與測試用） */
    ruleId: string;
    /** 因「每季至少一則 S／A 頭條」保底而由 B 升上來 */
    promoted?: boolean;
}

/** 耳目：玩家人際網在某座城裡的一條關係 */
export interface Ear {
    id: string;
    kind: EarKind;
    cityId: string;
    /** 基礎強度；缺省時用資料檔該種類的預設值（買來的情報、修驛站加成時覆寫） */
    strength?: number;
}

/** 單一耳目對某事件的觸及量 */
export interface EarReach {
    earId: string;
    hops: number;
    reach: number;
}

/** 可信度計算結果 */
export interface CredibilityResult {
    credibility: number;
    band: CredibilityBand;
    /** 有貢獻（reach>0）的耳目 id，依 reach 由高到低 */
    earIds: string[];
    reaches: EarReach[];
}

/** 傳聞紀錄（§6.5）；存檔切片 worldShow.pendingRumors 的元素 */
export interface RumorRecord {
    rumorId: string;
    season: number;
    /** 被傳聞所指的事件 id（假消息為空；失真但真有其事者為真事件 id） */
    truthEventId?: string;
    /** 本傳聞取代的來源事件 id（子虛烏有時，真事件不以真面目出現） */
    sourceEventId: string;
    /** null 代表如實傳聞（日後揭曉為證） */
    distort: DistortKind | null;
    /** 傳聞字卡的 i18n key（走翻譯申請制，不是成品文字） */
    claimedText: string;
    claimedParams: Record<string, string | number>;
    resolveAtSeason: number;
    /** 揭曉後填入 */
    verdict?: RumorVerdict;
}

/** 存檔切片：只存待證實的傳聞 */
export interface WorldShowSave {
    pendingRumors: RumorRecord[];
}
