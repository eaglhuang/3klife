/**
 * WorldMapCityNames — 天下大地圖城名的中文預設值（zhTW）。
 * 顯示一律走 tr(nameKey, zhTW)：多語系有譯文就用譯文，讀不到時自動顯示這裡的中文；
 * 不可顯示拼音 id。新 key 的申請檔在 i18n-requests/PROG-2-12226.json（四語系只由翻譯管理員改）。
 */
import { tr } from './WorldMapI18n';

export const CITY_ZH: Readonly<Record<string, string>> = {
    luoyang: '洛陽', changan: '長安', hongnong: '弘農', henei: '河內', tongguan: '潼關', hulao: '虎牢',
    xuchang: '許昌', runan: '汝南', chen: '陳', qiao: '譙',
    chenliu: '陳留', puyang: '濮陽', dongping: '東平', rencheng: '任城',
    xiapi: '下邳', pengcheng: '彭城', tan: '郯', guangling: '廣陵',
    linzi: '臨淄', beihai: '北海', donglai: '東萊',
    ye: '鄴', nanpi: '南皮', zhongshan: '中山', julu: '巨鹿',
    jicheng: '薊城', zhuo: '涿', yangle: '陽樂', xiangping: '襄平', liucheng: '柳城',
    jinyang: '晉陽', pingyang: '平陽', changzi: '長子', yanmen: '雁門', meixi: '美稷', xianbeizhai: '鮮卑寨',
    wuwei: '武威', tianshui: '天水', jincheng: '金城', anding: '安定', qiangying: '羌營',
    chengdu: '成都', hanzhong: '漢中', jiangzhou: '江州', jianning: '建寧', jianguan: '劍閣', nanzhai: '南蠻寨',
    xiangyang: '襄陽', jiangling: '江陵', wan: '宛', changsha: '長沙', chaisang: '柴桑',
    jianye: '建業', shouchun: '壽春', shanyin: '山陰', lujiang: '廬江', shanyuezhai: '山越寨',
    panyu: '番禺', longbian: '龍編', hepu: '合浦', cangwu: '蒼梧',
};

/** 城名：tr(nameKey, 中文預設)；表內沒有的才退回 id（資料新增城時要補表）。 */
export function cityName(city: { readonly id: string; readonly nameKey: string }): string {
    return tr(city.nameKey, CITY_ZH[city.id] ?? city.id);
}
