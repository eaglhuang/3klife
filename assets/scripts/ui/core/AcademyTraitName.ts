/** 門閥特質顯示名：翻譯鍵 trait.name.<代號>；主翻譯檔還沒有鍵時用中文名，不露代號。 */
const ZH_TW: Readonly<Record<string, string>> = {
    TRT_YINGSHUI_QINGLIU: '潁水清流',
    TRT_JIANGDONG_NONGCHAO: '江東弄潮',
    TRT_QIAOJIANG_TIANGONG: '巧匠天工',
    TRT_GUANMIAN_SHIZU: '冠冕世族',
    TRT_SAIWAI_BAIZHAN: '塞外百戰',
};

export function academyTraitName(id: string, lookup: (key: string) => string): string | undefined {
    const key = `trait.name.${id}`;
    const text = lookup(key);
    return text && text !== key ? text : ZH_TW[id];
}
