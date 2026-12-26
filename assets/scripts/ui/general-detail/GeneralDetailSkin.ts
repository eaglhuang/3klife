// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；武將大畫面寶藍琉璃金（PROG-2-12783）
/**
 * GeneralDetailSkin — 直屏武將詳情的「皮」：色票、貼圖路徑、九宮格邊距。版面在 GeneralDetailLayout，換皮只改這裡。純資料，不依賴 cc。
 *
 * Unity 對照：一份 ScriptableObject 主題檔。
 */
import { STAT_ICONS } from '../../shared/StatIconConfig';

const DIR = 'ui/general-detail-sapphire/';

/** 貼圖：路徑與來源圖的左右九宮格邊距（像素） */
export interface SkinImage { path: string; left: number; right: number; top: number; bottom: number; height: number }
const image = (name: string, side: number, height: number, cap = 0, dir = DIR): SkinImage => ({ path: `${dir}${name}/texture`, left: side, right: side, top: cap, bottom: cap, height });
const kit = (name: string, side: number, height: number, cap = 0): SkinImage => image(name, side, height, cap, 'ui/premium/');

export const SKIN = {
    color: {
        /** 整頁由上到下的三段漸層 */
        skyTop: '#3a72d0', skyMid: '#2859b4', skyLow: '#1b7580',
        glow: '#ffe28c',
        /** 立繪台底色與下方收邊 */
        stage: '#3f78d2', fade: '#102d6c',
        panel: '#1b448c', card: '#2e60b8', cardDeep: '#17396f', edge: '#efca72', dim: '#b98a30',
        gold: '#f6dc8c', number: '#ffe9a6', text: '#fdf6e0', sub: '#cfe0ff', outline: '#3b2506', ink: '#4a2a06',
        picked: '#f6dc8c', starOff: '#31518f', barTrack: '#0c1f4a', barFill: '#2fb8a0', seal: '#a8231b',
    },
    /** 金鈦拉絲＋細倒角亮邊：和直屏組共用元件同一批貼圖 */
    frame: image('edge_titan', 24, 96, 24),
    mainGlow: image('main_glow', 60, 152),
    gold: { n: kit('btn_main_n', 48, 120), d: kit('btn_main_d', 48, 120) },
    jade: { n: kit('btn_sub_n', 48, 120), d: kit('btn_sub_d', 48, 120) },
    seal: { n: kit('sq_main_n', 34, 96, 34), d: kit('sq_main_d', 34, 96, 34) },
    barTrack: kit('bar_track', 14, 28),
    /** 進度條填色用同一張淺色貼圖乘上能力色 */
    barFill: kit('bar_fill', 10, 20),
    /** 五維：圖示與代表色在共用的 StatIconConfig */
    stats: STAT_ICONS.map((stat) => ({ icon: stat.icon, fill: stat.color })),
    /** 運氣不在共用五維裡（沒有天生值與實力值），圖示同一套畫法 */
    luck: { icon: 'ui/stat-icons/stat_luk/texture', fill: '#e0a526' },
    cardsTint: '#2fd0a8',
    /** 裝備分頁的格子：直拿、橫拿都換成寶藍琉璃底、金框、ic_gear 圖示（12/25 橫拿寶頁也套用） */
    equipCell: { top: '#2e60b8', bottom: '#17396f', edge: '#efca72', radius: 4, line: 2, icon: `${DIR}ic_gear/texture` },
    /** 不拉伸的整張圖（光效、裝飾、小圖示），用名字取 */
        /** 稀有度／評級圓章各用不同材質：UR 珠光、SSR 亮金、SR 銀、其餘銅；戰力評級 S 比照 SSR、A 比照 SR */
    badges: Object.fromEntries(Object.entries({ UR: 'ur', SSR: 'ssr', S: 'ssr', SR: 'sr', A: 'sr', base: 'n' }).map(([rank, tone]) => [rank, `${DIR}badge_${tone}/texture`])) as Record<string, string>,
    art: [
        'bg.jpg', 'stage.jpg', 'shade', 'spark', 'title', 'tally', 'star_on', 'star_off',
        'gl_cavalry', 'gl_infantry', 'gl_archer', 'gl_siege',
        'ic_skills', 'ic_bonds', 'ic_story', 'ic_gift', 'ic_more', 'ic_back', 'ic_gear', 'ic_rank',
    ].map((file) => ({ name: file.replace('.jpg', ''), path: `${DIR}${file.replace('.jpg', '')}/texture` })),
    /** 字型只用裝置內建的：書法字沒有的裝置會退回明體 */
    font: { brush: 'DFKai-SB, BiauKai, KaiTi, STKaiti, serif', number: 'Bahnschrift, "Segoe UI", sans-serif' },
} as const;

/** 裝備格外觀：寶藍琉璃底（12/25 使用者定案）＋方格金邊。外框值寫在 character-ds3-main.skin.json（測試核對一致），這裡供核對與空格圖示 */
export function equipCellLookOf(): typeof SKIN.equipCell {
    return SKIN.equipCell;
}
