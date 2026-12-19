// @spec-source → 天下大地圖點城說明卡（WorldMapPanel._showCard）的 coreux 資料層
/**
 * CityCardModel — 點城之後的說明卡，只整理現有資料，不新增任何事實。
 * 文字（標籤、「無主／有主」、流亡君主字樣）由呼叫端用 tr() 傳進來，這裡不碰語系，方便純測試。
 * 行的順序與舊卡一致：流亡君主（有才有）→ 易主紀錄與邊境紀錄。
 */

export interface CityCardInput {
    /** 城名（cityName(city)） */
    name: string;
    /** 持有者名字；沒有名字但有色時用 hasOwner 寫「有主」 */
    ownerName: string | null;
    hasOwner: boolean;
    /** 州名（已翻譯） */
    province: string;
    /** 流亡君主所在國名（已翻譯）；沒有就是 null */
    exiledLord: string | null;
    /** 易主與邊境紀錄，已是可直接顯示的句子，舊到新 */
    lines: readonly string[];
    /** 城池才有的數字列（邊疆部族不帶）；缺的欄位呈現「—」，不造資料 */
    stats?: CityCardStats;
}

/** 已格式化好的數字文字；null 表示沒有資料，畫面顯示「—」。 */
export interface CityCardStats {
    population: string | null;
    garrison: string | null;
    grain: string | null;
}

export interface CityCardLabels {
    owner: string;
    ownerNone: string;
    ownerSome: string;
    province: string;
    /** 以下三列只有城池卡用；沒給就用預設中文 */
    population?: string;
    garrison?: string;
    grain?: string;
    exiled: string;
    /** 說明卡的副標（例如「城池說明」） */
    sub: string;
    back: string;
    /** 紀錄框的小標 */
    history: string;
    /** 放不下時的提示，{n} 換成沒列出的則數 */
    older: string;
}

export interface CityCardRow { label: string; value: string; }

export interface CityCardView {
    name: string;
    sub: string;
    rows: CityCardRow[];
    history: string;
    older: string;
    lines: string[];
}

/** 把現有地圖資料整理成說明卡的內容；只重排，不補任何沒有的資料。 */
export function cityCardOf(input: CityCardInput, labels: CityCardLabels): CityCardView {
    const ownerText = input.ownerName ?? (input.hasOwner ? labels.ownerSome : labels.ownerNone);
    const rows: CityCardRow[] = [
        { label: labels.owner, value: ownerText },
        { label: labels.province, value: input.province },
    ];
    if (input.stats) {
        const dash = '—';
        rows.push(
            { label: labels.population ?? '人口', value: input.stats.population ?? dash },
            { label: labels.garrison ?? '守軍', value: input.stats.garrison ?? dash },
            { label: labels.grain ?? '兵糧', value: input.stats.grain ?? dash },
        );
    }
    if (input.exiledLord) rows.push({ label: labels.exiled, value: input.exiledLord });
    return { name: input.name, sub: labels.sub, rows, history: labels.history, older: labels.older, lines: [...input.lines] };
}
