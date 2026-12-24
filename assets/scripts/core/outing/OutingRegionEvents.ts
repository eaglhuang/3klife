/**
 * OutingRegionEvents — 出巡地區事件池（純資料與純函式，不 import 'cc'）。
 *
 * 每個出巡目的地有自己的事件卡（情境、場景圖、流派、選項）。出巡開始時併入卡池，
 * 抽卡仍用 pickCard 與任務種子；成功率、獎勵數值與種類、結算都沿用 OutingStageFlow。
 * 文字走翻譯鍵（ui.outing.region.<地區>.<事件>.title／.desc／.opt_<選項>），中文為保底。
 * 判定屬性依事件的流派（H 武／統、M 魅／智），與既有規則相同。
 */
import { OutingCard, OutingCardPool, OutingFamily } from './OutingCardPool';

export interface RegionEventSpec {
    /** 事件代號（地區內唯一）；卡號 = RG-<地區代號>-<事件代號> */
    id: string;
    family: OutingFamily;
    title: string;
    desc: string;
    /** life/scenes 既有場景圖（不含路徑與副檔名） */
    scene: string;
    options: { key: string; label: string }[];
}

export interface RegionSpec {
    /** 地區代號（翻譯鍵用，小寫拼音） */
    regionId: string;
    /** 目的地名，與出巡面板的目的地一致 */
    placeName: string;
    events: RegionEventSpec[];
}

export const OUTING_REGIONS: readonly RegionSpec[] = [
    {
        regionId: 'xz', placeName: '徐州',
        events: [
            { id: 'e1', family: 'H', title: '田埂截路', desc: '麥田小徑上橫著一輛翻倒的糧車，車夫急得直跺腳。', scene: 'out_farm',
                options: [{ key: 'A', label: '幫忙扶車' }, { key: 'B', label: '驅趕路邊野狗' }, { key: 'C', label: '繞道另走' }] },
            { id: 'e2', family: 'M', title: '果園說客', desc: '果園主人想把陳年果子賣給過路商隊，價錢談不攏。', scene: 'out_orchard',
                options: [{ key: 'A', label: '以理講價' }, { key: 'B', label: '請嘗鮮示好' }, { key: 'C', label: '直接收下白送' }] },
            { id: 'e3', family: 'H', title: '演武場挑戰', desc: '城外演武場擺下擂台，有人點名要與出巡武將比試。', scene: 'mil_ground',
                options: [{ key: 'A', label: '應戰比武' }, { key: 'B', label: '以謀取勝' }, { key: 'C', label: '婉拒走人' }] },
        ],
    },
    {
        regionId: 'ly', placeName: '洛陽',
        events: [
            { id: 'e1', family: 'M', title: '舊書攤殘卷', desc: '書攤老闆說有半卷前朝軍策，開價不低。', scene: 'gov_library',
                options: [{ key: 'A', label: '殺價買下' }, { key: 'B', label: '借閱抄錄' }, { key: 'C', label: '轉手賣給書商' }] },
            { id: 'e2', family: 'M', title: '客棧夜談', desc: '客棧裡幾個商人為了路線吵起來，請你評理。', scene: 'mkt_inn',
                options: [{ key: 'A', label: '公正評斷' }, { key: 'B', label: '順勢拉攏' }, { key: 'C', label: '假裝沒聽見' }] },
            { id: 'e3', family: 'H', title: '城門盤查', desc: '城門守將懷疑隊伍夾帶違禁物，要求開箱。', scene: 'mkt_teahouse',
                options: [{ key: 'A', label: '坦然開箱' }, { key: 'B', label: '以勢壓人' }, { key: 'C', label: '出示通關文書' }] },
        ],
    },
    {
        regionId: 'cd', placeName: '成都',
        events: [
            { id: 'e1', family: 'H', title: '溪水暴漲', desc: '山溪突然暴漲，渡口只剩一根獨木橋。', scene: 'out_river',
                options: [{ key: 'A', label: '揹物涉水' }, { key: 'B', label: '砍竹架橋' }, { key: 'C', label: '等水退再過' }] },
            { id: 'e2', family: 'M', title: '茶攤說書', desc: '茶攤說書人講起蜀中舊事，圍觀的人越聚越多。', scene: 'mkt_teahouse',
                options: [{ key: 'A', label: '上台助講' }, { key: 'B', label: '付錢點曲' }, { key: 'C', label: '悄悄離開' }] },
            { id: 'e3', family: 'H', title: '竹林伏影', desc: '竹林深處傳來弓弦聲，似乎有人埋伏。', scene: 'out_bamboo',
                options: [{ key: 'A', label: '持械搜林' }, { key: 'B', label: '高聲喊話' }, { key: 'C', label: '原地戒備' }] },
        ],
    },
    {
        regionId: 'jd', placeName: '江東',
        events: [
            { id: 'e1', family: 'H', title: '渡船搶位', desc: '渡口船家的位子被另一隊人搶走，雙方劍拔弩張。', scene: 'out_ferry',
                options: [{ key: 'A', label: '出面調停' }, { key: 'B', label: '硬搶船位' }, { key: 'C', label: '讓出半程' }] },
            { id: 'e2', family: 'M', title: '港口行商', desc: '港口商人想用一船貨換你們的馬匹。', scene: 'mkt_horse',
                options: [{ key: 'A', label: '細算換價' }, { key: 'B', label: '以情誼換' }, { key: 'C', label: '拒絕交易' }] },
            { id: 'e3', family: 'H', title: '烽燧示警', desc: '遠處烽燧燃起狼煙，不知是敵是友。', scene: 'mil_beacon',
                options: [{ key: 'A', label: '上山查看' }, { key: 'B', label: '點火回應' }, { key: 'C', label: '就地紮營' }] },
        ],
    },
    {
        regionId: 'xc', placeName: '許昌',
        events: [
            { id: 'e1', family: 'H', title: '校場點兵', desc: '許昌校場正在點兵，主將請你的人暫代一隊。', scene: 'mil_barracks',
                options: [{ key: 'A', label: '勇往直前' }, { key: 'B', label: '演練陣型' }, { key: 'C', label: '推辭婉拒' }] },
            { id: 'e2', family: 'M', title: '馬廄風波', desc: '驛站馬廄裡的良駒受驚，馬夫束手無策。', scene: 'gov_stable',
                options: [{ key: 'A', label: '親自安撫' }, { key: 'B', label: '請人牽制' }, { key: 'C', label: '讓馬夫再試' }] },
            { id: 'e3', family: 'M', title: '驛站公文', desc: '驛站小吏拿來一封待蓋印的公文，格式有些問題。', scene: 'gov_office',
                options: [{ key: 'A', label: '核對修改' }, { key: 'B', label: '蓋印放行' }, { key: 'C', label: '請示上官' }] },
        ],
    },
    {
        regionId: 'xy', placeName: '襄陽',
        events: [
            { id: 'e1', family: 'H', title: '林間落石', desc: '山路上滾下碎石，前頭有人受困。', scene: 'out_forest',
                options: [{ key: 'A', label: '衝上救人' }, { key: 'B', label: '指揮避開' }, { key: 'C', label: '繞路而行' }] },
            { id: 'e2', family: 'M', title: '隱士棋局', desc: '山中隱士邀你對弈一局，說輸的人要留下一件事。', scene: 'mtn_cave',
                options: [{ key: 'A', label: '認真應弈' }, { key: 'B', label: '以話套交情' }, { key: 'C', label: '藉故推辭' }] },
            { id: 'e3', family: 'H', title: '古城遺跡', desc: '斷壁殘垣裡掘出一批舊兵器，眾人都想搶先一步。', scene: 'out_ruins',
                options: [{ key: 'A', label: '先搶先得' }, { key: 'B', label: '登記交官' }, { key: 'C', label: '分給隨從' }] },
        ],
    },
];

/** 事件文字的翻譯鍵：part 為 title、desc，或 opt_<選項代號> */
export function regionTextKey(regionId: string, eventId: string, part: string): string {
    return `ui.outing.region.${regionId}.${eventId}.${part}`;
}

/** 目的地對應的地區代號（沒有地區事件的目的地回 undefined） */
export function regionIdOf(placeName: string): string | undefined {
    return OUTING_REGIONS.find(r => r.placeName === placeName)?.regionId;
}

/** 目的地的地區事件卡（沒有對應地區回空陣列）。角色一律為單張卡，不接伏筆與揭曉。 */
export function regionCardsFor(placeName: string): OutingCard[] {
    const region = OUTING_REGIONS.find(r => r.placeName === placeName);
    if (!region) return [];
    return region.events.map((e): OutingCard => ({
        id: `RG-${region.regionId}-${e.id}`,
        family: e.family,
        role: 'single',
        region: region.regionId,
        title: e.title,
        desc: e.desc,
        scene: `life/scenes/${e.scene}`,
        titleKey: regionTextKey(region.regionId, e.id, 'title'),
        descKey: regionTextKey(region.regionId, e.id, 'desc'),
        options: e.options.map(o => ({
            key: o.key,
            label: o.label,
            labelKey: regionTextKey(region.regionId, e.id, `opt_${o.key}`),
            effectsText: '',
            grants: [],
            requires: [],
        })),
    }));
}

/** 出巡卡池併入目的地的地區事件；沒有地區事件時原樣回傳 */
export function withRegionCards(pool: OutingCardPool, placeName: string): OutingCardPool {
    const extra = regionCardsFor(placeName);
    if (extra.length === 0) return pool;
    return new OutingCardPool([...pool.cards, ...extra]);
}
