/**
 * 諸侯亮點（12/17 派工 1125）：每位諸侯兩句，依分類（城池／交情／勝場／錢糧）顯示在諸侯榜。
 * 純資料＋查表，不載入引擎。文字走 i18n key（申請檔 i18n-requests/PROG-2-12410.json），這裡的 zhTW 是保底。
 * 沒對應到的諸侯回空陣列，畫面就不顯示那一行。
 */
export interface LordHighlight {
    readonly key: string;
    readonly lord: string;
    readonly category: string;
    readonly zhTW: string;
}

export const LORD_HIGHLIGHTS: readonly LordHighlight[] = [
    {
        "key": "world_map.lord_hl.01",
        "lord": "曹操",
        "category": "城池",
        "zhTW": "地圖又要重畫一張了。"
    },
    {
        "key": "world_map.lord_hl.02",
        "lord": "曹操",
        "category": "交情",
        "zhTW": "到哪都能多交個朋友。"
    },
    {
        "key": "world_map.lord_hl.03",
        "lord": "劉備",
        "category": "交情",
        "zhTW": "走到哪都有人請吃飯。"
    },
    {
        "key": "world_map.lord_hl.04",
        "lord": "劉備",
        "category": "城池",
        "zhTW": "借個地方坐坐就走啦。"
    },
    {
        "key": "world_map.lord_hl.05",
        "lord": "孫權",
        "category": "城池",
        "zhTW": "江東這一塊大家都熟。"
    },
    {
        "key": "world_map.lord_hl.06",
        "lord": "孫權",
        "category": "交情",
        "zhTW": "找喝酒隨時找得到人。"
    },
    {
        "key": "world_map.lord_hl.07",
        "lord": "呂布",
        "category": "勝場",
        "zhTW": "看到他先跑再說。"
    },
    {
        "key": "world_map.lord_hl.08",
        "lord": "呂布",
        "category": "交情",
        "zhTW": "換老大跟換衣服一樣。"
    },
    {
        "key": "world_map.lord_hl.09",
        "lord": "袁紹",
        "category": "錢糧",
        "zhTW": "家底厚得花不完呢。"
    },
    {
        "key": "world_map.lord_hl.10",
        "lord": "袁紹",
        "category": "城池",
        "zhTW": "地盤大到管不過來。"
    },
    {
        "key": "world_map.lord_hl.11",
        "lord": "劉璋",
        "category": "城池",
        "zhTW": "家裡有吃有喝很安穩。"
    },
    {
        "key": "world_map.lord_hl.12",
        "lord": "劉璋",
        "category": "交情",
        "zhTW": "見誰都客客氣氣的。"
    },
    {
        "key": "world_map.lord_hl.13",
        "lord": "馬騰",
        "category": "勝場",
        "zhTW": "騎馬打仗快得很呢。"
    },
    {
        "key": "world_map.lord_hl.14",
        "lord": "馬騰",
        "category": "交情",
        "zhTW": "西北漢子講義氣呀。"
    },
    {
        "key": "world_map.lord_hl.15",
        "lord": "孟獲",
        "category": "勝場",
        "zhTW": "山裡繞來繞去真行。"
    },
    {
        "key": "world_map.lord_hl.16",
        "lord": "孟獲",
        "category": "交情",
        "zhTW": "不打不相識交個友。"
    },
    {
        "key": "world_map.lord_hl.17",
        "lord": "董卓",
        "category": "城池",
        "zhTW": "好地方都被他佔了。"
    },
    {
        "key": "world_map.lord_hl.18",
        "lord": "董卓",
        "category": "錢糧",
        "zhTW": "金銀財寶堆滿屋子。"
    },
    {
        "key": "world_map.lord_hl.19",
        "lord": "孫堅",
        "category": "勝場",
        "zhTW": "打起架來拚命得很。"
    },
    {
        "key": "world_map.lord_hl.20",
        "lord": "孫堅",
        "category": "城池",
        "zhTW": "江東老家就在他那邊。"
    },
    {
        "key": "world_map.lord_hl.21",
        "lord": "劉表",
        "category": "城池",
        "zhTW": "荊州日子過得滋潤。"
    },
    {
        "key": "world_map.lord_hl.22",
        "lord": "劉表",
        "category": "交情",
        "zhTW": "天天喝茶看書度日。"
    },
    {
        "key": "world_map.lord_hl.23",
        "lord": "公孫瓚",
        "category": "勝場",
        "zhTW": "白馬騎兵跑得飛快。"
    },
    {
        "key": "world_map.lord_hl.24",
        "lord": "公孫瓚",
        "category": "城池",
        "zhTW": "邊境蓋了好多碉堡。"
    },
    {
        "key": "world_map.lord_hl.25",
        "lord": "陶謙",
        "category": "交情",
        "zhTW": "老好人見誰都笑瞇瞇。"
    },
    {
        "key": "world_map.lord_hl.26",
        "lord": "陶謙",
        "category": "錢糧",
        "zhTW": "徐州土產多得很呢。"
    },
    {
        "key": "world_map.lord_hl.27",
        "lord": "孔融",
        "category": "錢糧",
        "zhTW": "錢都拿去請客吃飯了。"
    },
    {
        "key": "world_map.lord_hl.28",
        "lord": "孔融",
        "category": "交情",
        "zhTW": "見人就送梨真客氣。"
    }
];

/** 查某諸侯（以中文名）的亮點；category 省略就回全部。 */
export function lordHighlights(lord: string, category?: string): LordHighlight[] {
    return LORD_HIGHLIGHTS.filter((h) => h.lord === lord && (category === undefined || h.category === category));
}
