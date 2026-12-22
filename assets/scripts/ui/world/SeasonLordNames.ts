/** SeasonLordNames — 季末天下事件裡諸侯與部族的顯示名；地圖演出與季末小報共用（PROG-2-12692）。 */
import { nationName } from './anim/WorldMapNationNames';
import { tr } from './anim/WorldMapI18n';

export const TRIBE_CAMPS: Readonly<Record<string, string>> = {
    xiongnu: 'meixi', qiang: 'qiangying', nanman: 'nanzhai', wuhuan: 'liucheng', xianbei: 'xianbeizhai', shanyue: 'shanyuezhai',
};
const TRIBE_ZH: Readonly<Record<string, string>> = { xiongnu: '匈奴', qiang: '羌', nanman: '南蠻', wuhuan: '烏桓', xianbei: '鮮卑', shanyue: '山越' };
/** 範例資料用的君主 id → 名字 */
const RULER_ZH: Readonly<Record<string, string>> = {
    cao_cao: '曹操', liu_bei: '劉備', sun_quan: '孫權', yuan_shao: '袁紹', liu_zhang: '劉璋', ma_teng: '馬騰', lu_bu: '呂布',
    meng_huo: '孟獲', dong_zhuo: '董卓', sun_jian: '孫堅', liu_biao: '劉表', gong_sun_zan: '公孫瓚', gongsun_zan: '公孫瓚',
    tao_qian: '陶謙', kong_rong: '孔融',
};

export function seasonLordName(lord: string, tribe: boolean): string {
    if (tribe) return tr(`world.frontier.${lord}`, TRIBE_ZH[lord] ?? lord);
    const n = nationName(lord);
    if (n) return n.replace(/(軍|军)$/, '');
    return RULER_ZH[lord] ?? tr('season_show.parade.worldGroup', '天下');
}

/** 叫得出名字的勢力（不含部族） */
export function isKnownLord(lord: string): boolean {
    return !!nationName(lord) || lord in RULER_ZH;
}
