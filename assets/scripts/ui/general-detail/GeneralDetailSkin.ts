// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；武將大畫面寶藍琉璃金（PROG-2-12783）
/**
 * GeneralDetailSkin — 直屏武將詳情的「皮」：色票、貼圖路徑、九宮格邊距。版面在 GeneralDetailLayout，換皮只改這裡。純資料，不依賴 cc。
 *
 * Unity 對照：一份 ScriptableObject 主題檔。
 */
const DIR = 'ui/general-detail-sapphire/';

/** 貼圖：路徑與來源圖的左右九宮格邊距（像素） */
export interface SkinImage { path: string; left: number; right: number; top: number; bottom: number; height: number }
const image = (name: string, side: number, height: number, cap = 0): SkinImage => ({ path: `${DIR}${name}/texture`, left: side, right: side, top: cap, bottom: cap, height });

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
    frame: image('frame_gold_n', 24, 240, 24),
    gold: { n: image('btn_main_n', 150, 140), d: image('btn_main_d', 150, 140) },
    goldSmall: { n: image('btn_main_c_n', 100, 140), d: image('btn_main_c_d', 100, 140) },
    jade: { n: image('btn_jade_n', 90, 120), d: image('btn_jade_d', 90, 120) },
    seal: { n: image('btn_seal_n', 0, 112), d: image('btn_seal_d', 0, 112) },
    barTrack: image('bar_track_n', 22, 44),
    /** 五維：順序同畫面 武力、統率、智力、政治、魅力；圓章與條色（魅力用玫瑰粉） */
    stats: ['ruby', 'sapph', 'violet', 'jade', 'rose'].map((tone, i) => ({ medal: `${DIR}medal_${i}/texture`, fill: image(`bar_fill_${tone}_n`, 20, 44) })),
    cardsFill: image('bar_fill_jade_n', 20, 44),
    /** 不拉伸的整張圖（光效、裝飾、小圖示），用名字取 */
    art: [
        'bg.jpg', 'stage.jpg', 'shade', 'spark', 'gem', 'title', 'tally', 'stud', 'star_on', 'star_off',
        'dia_cavalry', 'dia_infantry', 'dia_archer', 'dia_siege',
        'ic_skills', 'ic_bonds', 'ic_story', 'ic_gift', 'ic_more', 'ic_back', 'ic_gear', 'ic_rank',
    ].map((file) => ({ name: file.replace('.jpg', ''), path: `${DIR}${file.replace('.jpg', '')}/texture` })),
    /** 字型只用裝置內建的：書法字沒有的裝置會退回明體 */
    font: { brush: 'DFKai-SB, BiauKai, KaiTi, STKaiti, serif', number: 'Bahnschrift, "Segoe UI", sans-serif' },
} as const;
