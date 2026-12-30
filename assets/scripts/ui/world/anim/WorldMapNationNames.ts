/**
 * WorldMapNationNames — 天下大地圖資訊卡的勢力名（zhTW 預設值）。
 * 勢力 id 與 NATION_DEFS／nation-ruler-map.json 一致；名稱用「君主名＋軍」。
 * 顯示走 tr('world.nation.<id>', 預設)；申請檔 i18n-requests/PROG-2-12234.json，四語系只由翻譯管理員改。
 */
import { tr } from './WorldMapI18n';

export const NATION_ZH: Readonly<Record<string, string>> = {
    wei: '曹操軍',
    shu: '劉備軍',
    wu: '孫權軍',
    lvbu: '呂布軍',
    yuan: '袁紹軍',
    liuzhang: '劉璋軍',
    mateng: '馬騰軍',
    nanman: '孟獲軍',
    dongzhuo: '董卓軍',
    sunjian: '孫堅軍',
    liubiao: '劉表軍',
    gongsunzan: '公孫瓚軍',
    taoqian: '陶謙軍',
    kongrong: '孔融軍',
    player: '我軍',
};

/** 勢力名；表內沒有的勢力回 undefined（呼叫端退回「有主」）。 */
export function nationName(id: string): string | undefined {
    const zh = NATION_ZH[id];
    return zh === undefined ? undefined : tr(`world.nation.${id}`, zh);
}
