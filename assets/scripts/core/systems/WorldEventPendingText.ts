/**
 * WorldEventPendingText — 翻譯管理員尚未收錄的天下大勢事件文字（只放繁中原文）。
 * 讀取端缺譯時用這裡的中文顯示；對應申請檔 i18n-requests/PROG-2-12213.json、PROG-2-12207.json。
 * 管理員把字串收進 world-event-strings.json 後，這裡的條目可刪。
 */
export const WORLD_EVENT_PENDING_ZH: Readonly<Record<string, string>> = {
    'world.event.disaster_plague.headline': '瘟疫在城裡悄悄傳開，大夫們忙得連飯都顧不上吃。',
    'world.event.harvest_bumper.headline': '秋天的稻穗沉甸甸的，今年大豐收，糧倉都快塞不下了。',
    'world.event.barbarian_xiongnu_invasion.headline': '匈奴騎兵從北邊壓境，邊州的糧倉被搬走了一半。',
    'world.event.barbarian_xiongnu_tribute.headline': '南匈奴的使者捧著皮毛和良馬來朝貢，說單于想跟大家做朋友。',
    'world.event.barbarian_xianbei_plunder.headline': '鮮卑小股騎兵衝進邊村，搶了糧食和幾袋錢就跑。',
    'world.event.barbarian_qiang_peace_talks.headline': '羌人首領舉著白旗來談和，說今年冬天不想再打了。',
    'world.event.barbarian_shanyue_uprising.headline': '山越的寨子又不聽話了，費棧和尤突帶人封了山路。',
    'world.event.barbarian_nanman_seven_captures.headline': '孟獲又被抓住了，這已經是第好幾次，要放他走嗎？',
    'world.event.barbarian_nanman_seven_captures.choice.release': '請他吃頓飯，再放他回去',
    'world.event.barbarian_nanman_seven_captures.choice.hold': '先關起來，等他想通',
    'world.event.barbarian_nanman_seven_captures.choice.ignore': '不理他，讓部下處理',
};
