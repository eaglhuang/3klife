// @spec-source → MVP核心循環貫通與遊玩動線功能規格書.md (doc_spec_0308) Phase 2 學府修業；PROG-2-9189
/**
 * AcademyFlowView — 學府入學／修業兩個畫面的文字與顯示狀態（純邏輯，不依賴 cc）
 *
 * 輸入是控制器整理好的 ViewModel，輸出是 FlowView（texts / actives / enabled / fills），
 * key 對應 academy-enroll-main.json 的節點 id（修業畫面沒有版面檔，id 是新修業頁轉接用的欄位代號），
 * 由 NurtureFlowViewApplier 的 applyFlowView 套到節點上。文案缺語系 key 時退回 zh-TW 預設。
 */
import { hideUnmetAmi } from '../../core/systems/AmiPresence';
import { ACADEMY_STAT_BIAS_PCT, ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, ACADEMY_YEAR_TURNS, academyPhaseOf, academyYearOf, AcademyControlMode, AcademyId, type AcademyInterruptKind, type AcademyStateSnapshot, type AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import { readAcademyAptitude } from '../../core/systems/nurture/AcademyAptitude';
import { ACADEMY_ENERGY_MAX, chronicleKindOf, isAcademyChronicleDescKey, type AcademyChronicleKind } from '../../core/systems/nurture/AcademyTypes';
import { YINGCHUAN_EVENTS, YINGCHUAN_HAND_LIMIT, yingchuanStateOf, type EssayCard } from '../../core/systems/nurture/YingchuanAcademy';
import { academyGraduatedTextKey, academyInterruptTextKeys } from '../../core/systems/nurture/AcademyStoryTexts';
import { ACADEMY_GROWTH_RULES, clampMood, moodTierOf } from '../../core/systems/nurture/AcademyGrowthRules';
import { chainSegmentAsSeasonDef } from '../../core/systems/nurture/AcademyEventChain';
import type { AcademyRivalResult } from '../../core/systems/nurture/AcademyRival';
import { canteenDishOfTurn, canteenEaten } from '../../core/systems/nurture/AcademyCanteenWire';
import { academyHomeView } from './AcademyHomeView';
import type { AcademyGuideStep } from '../../core/systems/nurture/AcademyGuideSteps';
import { chronicleLineText } from './AcademyChronicleText';
import { listGambleEvents } from '../../core/systems/nurture/AcademyGambleOption';
import type { GambleEffects } from '../../core/systems/nurture/AcademyGambleOption';
import { ACADEMY_SCHOOL_EVENTS } from '../../core/systems/nurture/AcademyTrainingEngine';
import { academySessionPointsFields, type AcademyHintRow } from '../../core/systems/nurture/AcademyPointsViewModel';
import { buildAcademyYear2HomeViewModel } from '../../core/systems/nurture/AcademyYear2HomeView';
import { readSummerCampState, summerCampRules } from '../../core/systems/nurture/AcademySummerCamp';
import { fatigueLevel, readAcademyFatigue } from '../../core/systems/nurture/AcademyFatigue';
import { sameSchoolBonusPct } from '../../core/systems/nurture/AcademySameSchoolTraining';
import { buildKnowledgeLedgerView } from '../../core/systems/nurture/AcademyKnowledgeLedgerView';
import { readSnapshotKnowledgeLedger } from '../../core/systems/nurture/AcademyKnowledgeLedger';
import type { AcademyGoddessPrayerView } from '../../core/systems/nurture/AcademyGoddessPrayerView';
import type { PrayerFxPlan } from './AcademyGoddessPrayerFxAdapter';
import { academyOutingMenuView, buildAcademyOutingMenuModel } from './AcademyOutingMenuView';
import { academyTutorBonds, isTutorBondUnlocked } from '../../core/systems/nurture/AcademyOutingMenuViewModel';
import { ACADEMY_MOOD_STAGES, ACADEMY_MOOD_STAGE_RULES, moodStageOf } from '../../core/systems/nurture/AcademyMood';
import { academyMoodHintView, buildAcademyMoodHintModel } from './AcademyMoodHintBar';
import { academyMidtermProgressView, buildAcademyMidtermProgressModel, isAcademyMidtermBarVisible } from './AcademyMidtermProgressBar';
import { academySummerCampSelectView, buildAcademySummerCampSelectModel, type AcademySummerCampSelectModel } from './AcademySummerCampSelectView';
import { academyKnowledgeShopView, type KnowledgeShopTab, type KnowledgeShopViewModel } from './AcademyKnowledgeShopView';
import { ACADEMY_TACTIC_TIER_TABLE } from '../../core/systems/nurture/AcademyGraduationPurchase';
import { hintLevelFor } from '../../core/systems/nurture/AcademyHintSource';

/** 校內事件的提示句語系鍵（ui.academy.school_event.*，PROG-2-11179） */
const SCHOOL_EVENT_HINT_KEY = 'ui.academy.school_event.hint';

/** 校內事件的標題、說明與選項取事件表的 zh-TW 欄位（事件表目前只有繁中文字） */
function zhTwText(map: Readonly<Record<string, string>>): string {
    return map['zh-TW'] ?? Object.values(map)[0] ?? '';
}

export const ACADEMY_FLOW_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    "ui.academy.flow.title_enroll": "學府入學",
    "ui.academy.flow.title_session": "學府修業",
    "ui.academy.flow.back": "返回",
    "ui.academy.flow.leave": "暫離（進度保留）",
    "ui.academy.flow.name.yingchuan": "潁川書院",
    "ui.academy.flow.name.youzhou": "幽州演武堂",
    "ui.academy.flow.name.jiangdong": "江東督府",
    "ui.academy.flow.name.luoyang": "洛陽太學",
    "ui.academy.flow.name.longzhong": "隆中草廬",
    "ui.academy.flow.soon": "即將開放",
    "ui.academy.flow.soon_toast": "{0} 即將開放，目前只開放潁川書院",
    "ui.academy.flow.bias": "偏向 {0}",
    "ui.academy.flow.mode.MANUAL": "親自操作（效率 100%）",
    "ui.academy.flow.mode.SEMI_AUTO": "半代管（效率 95%）",
    "ui.academy.flow.mode.AUTO": "全代管（效率 70%）",
    "ui.academy.flow.mode_label": "控制：{0}",
    "ui.academy.flow.enroll.pager": "{0} / {1}",
    "ui.academy.flow.enroll.child": "{0}（{1} 歲）",
    "ui.academy.flow.enroll.stats": "武力 {0}　統率 {1}　智力 {2}　政治 {3}　魅力 {4}",
    "ui.academy.flow.enroll.empty": "目前沒有可入學的子嗣（需已抓周、未結業，且年滿 15 歲及冠）",
    "ui.academy.flow.enroll.prep_board": "【學府籌備看板】\n目前尚無及冠門生可直接入學。\n\n【即將及冠預告】\n{0}\n\n【推薦籌備行動】\n1. 前往轉蛋教官池：召募 SSR 先賢教官\n2. 前往結緣：與配偶結緣，培育新的子嗣\n3. 備妥入學令：入學要消耗一枚，每季開頭家中會補發一枚，用完就等下一季",
    "ui.academy.flow.enroll.prep_item": "• {0}（{1} 歲，距入學還差 {2} 年）",
    "ui.academy.flow.enroll.prep_none": "（暫無即將及冠門生，請先至家族培育子嗣）",
    "ui.academy.flow.enroll.hint_young": "15 歲及冠方可入學（還差 {0} 年）",
    "ui.academy.flow.enroll.err.too_young": "15 歲及冠方可入學（還差 {0} 年）",
    "ui.academy.flow.enroll.hint_adult": "已及冠：建議請先祖教官指導（已置頂）",
    "ui.academy.flow.enroll.academy_picked": "▶ {0}\n{1}",
    "ui.academy.flow.enroll.academy_card": "{0}\n{1}",
    "ui.academy.flow.enroll.mentor_slot": "教官 {0}\n{1}",
    "ui.academy.flow.enroll.mentor_empty": "（空）",
    "ui.academy.flow.enroll.mentor_ancestor": "【先祖】{0}",
    "ui.academy.flow.enroll.mentor_guest": "家中沒有教官，將由客卿名儒（水鏡先生）任教",
    "ui.academy.flow.enroll.mentor_hint": "教官插槽 {0} 個（祠堂 Lv.4 起 +1），點格子輪換",
    "ui.academy.flow.enroll.tokens": "入學令 {0} 張",
    "ui.academy.flow.enroll.confirm": "入學",
    "ui.academy.flow.enroll.bias": "課程偏向：{0}（課程站會更常出這一項；不選就照教官專長）",
    "ui.academy.flow.enroll.bias_none": "課程偏向：不偏向",
    "ui.academy.flow.enroll.loading": "學府資料讀取中，請稍候…",
    "ui.academy.flow.enroll.ami_hint": "阿米：選好少主和教官，按「入學」就能開始。每回合訓練或休息，36 回合後結業。",
    "ui.academy.flow.enroll.done": "{0} 進入{1}，36 回合修業開始",
    "ui.academy.flow.enroll.err.no_child": "請先選擇子嗣",
    "ui.academy.flow.enroll.err.no_token": "本季入學令已用完，下一季開頭會再補發一枚",
    "ui.academy.flow.enroll.err.active": "已有進行中的修業，請先回到修業畫面",
    "ui.academy.flow.enroll.err.no_mentor": "沒有可用的教官",
    "ui.academy.flow.enroll.err.failed": "入學失敗：{0}",
    "ui.academy.flow.enroll.err.save": "存檔失敗，入學未成立",
    "ui.academy.flow.sess.turn": "第 {0} / {1} 回合",
    "ui.academy.flow.sess.phase.FOUNDATION": "建基期",
    "ui.academy.flow.sess.phase.MASTERY": "造詣期",
    "ui.academy.flow.sess.phase.CULMINATION": "大成期",
    "ui.academy.flow.sess.energy": "精力 {0} / {1}",
    "ui.academy.flow.sess.energy_mood": "精力 {0} / {1}　心情 {2}（{3}）",
    "ui.academy.flow.sess.mood.EXCELLENT": "絕佳",
    "ui.academy.flow.sess.mood.GOOD": "良好",
    "ui.academy.flow.sess.mood.NORMAL": "普通",
    "ui.academy.flow.sess.mood.LOW": "低落",
    "ui.academy.flow.sess.stat": "{0} {1}",
    "ui.academy.flow.sess.train": "訓練{0}",
    "ui.academy.flow.sess.aptitude": "適性 {0}",
    "ui.academy.flow.sess.rest": "休息（精力 +{0}～{1}）",
    "ui.academy.flow.sess.mentors": "教官：{0}",
    "ui.academy.flow.sess.mentor_entry": "{0} 好感 {1}/{2}",
    "ui.academy.flow.sess.mentors_none": "教官：無",
    "ui.academy.flow.sess.log_empty": "選擇訓練或休息。",
    "ui.academy.flow.sess.summer_start": "開始夏訓",
    "ui.academy.flow.sess.summer_low": "夏訓（精力不足，先休息）",
    "ui.academy.flow.sess.summer_left": "夏訓進行中，還剩 {0} 回合",
    "ui.academy.flow.sess.summer_hint": "夏訓期間：照方針加成，外出事件剩 {0} 次",
    "ui.academy.flow.sess.fatigue.NONE": "疲勞：連續訓練 {0} 回合",
    "ui.academy.flow.sess.fatigue.WARN": "疲勞：連續訓練 {0} 回合，該休息了",
    "ui.academy.flow.sess.fatigue.EXHAUSTED": "疲勞過度：連續訓練 {0} 回合，失敗率上升",
    "ui.academy.flow.sess.same_school": "同校加成 ×{0}",
    "ui.academy.flow.sess.midterm_now": "期中目標：目前 {0}／{1}",
    "ui.academy.flow.sess.midterm_proj": "預估 {0}",
    "ui.academy.flow.sess.midterm_proj_none": "預估：尚無趨勢",
    "ui.academy.flow.sess.ledger_open": "學識點帳本",
    "ui.academy.flow.sess.ledger_close": "關閉",
    "ui.academy.flow.sess.ledger_row": "{0} {1}",
    "ui.academy.flow.sess.ledger_recent_row": "{0}・{1} {2}（餘 {3}）",
    "ui.academy.flow.sess.ledger_none": "尚無紀錄",
    "ui.academy.flow.sess.prayer_summary": "第 {0} 學年祈禱：主祈願{1}，五維共提升 {2} 點",
    "ui.academy.flow.sess.prayer_stat_row": "{0} {1}→{2}",
    "ui.academy.flow.sess.prayer_overflow": "溢出轉成學識點 +{0}",
    "ui.academy.flow.sess.prayer_clipped": "總量上限扣除 {0}",
    "ui.academy.flow.sess.prayer_final": "最後衝刺：訓練 {0} 次，彩圈 {1} 圈",
    "ui.academy.flow.sess.blocked": "請先完成清談或事件，才能訓練或休息",
    "ui.academy.flow.sess.err.action": "操作失敗：{0}",
    "ui.academy.flow.sess.err.save": "存檔失敗，本次操作已撤回",
    "ui.academy.flow.settle.header": "第 {0} 回合結算",
    "ui.academy.flow.settle.gain": "{0} +{1}",
    "ui.academy.flow.settle.no_gain": "本回合五維沒有變化",
    "ui.academy.flow.settle.energy": "精力 {0} → {1}",
    "ui.academy.flow.settle.chronicle": "紀事：{0}（{1}）",
    "ui.academy.flow.settle.awaken": "天賦覺醒！主修{0}，學識點 +{1}，之後訓練收益提高 {2}%",
    "ui.academy.flow.settle.recovered": "上次的結算尚未確認，已直接顯示結果",
    "ui.academy.flow.settle.warning": "結算曾被中斷 {0} 次，結算時請勿強制關閉遊戲",
    "ui.academy.flow.settle.confirm": "確認",
    "ui.academy.flow.yc.debate_title": "清談大會：選 {0} 張策論牌（已選 {1} 張）",
    "ui.academy.flow.yc.event_title": "清談事件：{0}",
    "ui.academy.flow.yc.pending_card": "新得{0}：點選手牌換掉，或放棄新牌",
    "ui.academy.flow.yc.idle": "清談手牌 {0}/{1}　辯論點 {2}",
    "ui.academy.flow.yc.card": "{0}\n{1}★ 辯力 {2}",
    "ui.academy.flow.yc.card_picked": "✔ {0}\n{1}★ 辯力 {2}",
    "ui.academy.flow.yc.btn_debate": "出牌",
    "ui.academy.flow.yc.btn_skip": "略過",
    "ui.academy.flow.yc.btn_decline": "放棄新牌",
    "ui.academy.flow.yc.event.EVT_SHUIJING_QUESTION.title": "水鏡先生之問",
    "ui.academy.flow.yc.event.EVT_SHUIJING_QUESTION.a": "A 答以兵爭大勢（天時牌更常出現、智力 +15）",
    "ui.academy.flow.yc.event.EVT_SHUIJING_QUESTION.b": "B 答以仁德教化（人和牌更常出現、政治 +15）",
    "ui.academy.flow.yc.event.EVT_YINGSHUI_GATHERING.title": "潁水文會偶遇",
    "ui.academy.flow.yc.event.EVT_YINGSHUI_GATHERING.a": "A 欣然賦詩清談（魅力 +20、教官好感 +10）",
    "ui.academy.flow.yc.event.EVT_YINGSHUI_GATHERING.b": "B 閉門靜思農政（獲得《陳平屯田策》）",
    "ui.academy.flow.yc.event.EVT_XUN_LIBRARY.title": "荀氏藏書閣",
    "ui.academy.flow.yc.event.EVT_XUN_LIBRARY.a": "A 研讀《太公六韜》（獲得《星象分野考》）",
    "ui.academy.flow.yc.event.EVT_XUN_LIBRARY.b": "B 考證《春秋經傳》（政治 +25、道德聲望 +10）",
    "ui.academy.flow.yc.event.EVT_CRITIC_DISPUTE.title": "名士品評異議",
    "ui.academy.flow.yc.event.EVT_CRITIC_DISPUTE.a": "A 舌戰群儒（可能獲得名聲 +25）",
    "ui.academy.flow.yc.event.EVT_CRITIC_DISPUTE.b": "B 虛懷若谷拜謝（精力 +20）",
    "ui.academy.flow.yc.event.EVT_FINAL_STRATEGY.title": "終考：王佐之策",
    "ui.academy.flow.yc.event.EVT_FINAL_STRATEGY.a": "A 獻平天下策（解鎖【料敵機先】）",
    "ui.academy.flow.yc.event.EVT_FINAL_STRATEGY.b": "B 獻固本安民策（解鎖【潁水清流】）",
    "ui.academy.flow.int.title": "{0}：選定後不可取消，請作答",
    "ui.academy.flow.int.kind.MIDTERM": "期中考評",
    "ui.academy.flow.int.kind.COMING_OF_AGE": "弱冠禮",
    "ui.academy.flow.int.kind.RESONANCE": "重大共鳴",
    "ui.academy.flow.int.kind.GRADUATION": "結業確認",
    "ui.academy.flow.int.kind.SEASON_EVENT": "季事件",
    "ui.academy.flow.int.season_note": "{0}（請二選一，選定的選項即時結算；預設為「{1}」）",
    "ui.academy.flow.season.SE_STUDY_CIRCLE.title": "讀書會缺人手",
    "ui.academy.flow.season.SE_STUDY_CIRCLE.a": "硬著頭皮加入（至少有點心）",
    "ui.academy.flow.season.SE_STUDY_CIRCLE.b": "裝忙溜回宿舍",
    "ui.academy.flow.season.SE_CHESS_MATCH.title": "同窗拉你下棋",
    "ui.academy.flow.season.SE_CHESS_MATCH.a": "接招（輸了別哭）",
    "ui.academy.flow.season.SE_CHESS_MATCH.b": "說自己正在盤算天下大勢",
    "ui.academy.flow.season.SE_DRILL_FIELD.title": "校場有人在耍大刀",
    "ui.academy.flow.season.SE_DRILL_FIELD.a": "衝下去秀兩招",
    "ui.academy.flow.season.SE_DRILL_FIELD.b": "站旁邊假裝內行",
    "ui.academy.flow.season.SE_LAMP_NIGHT.title": "半夜翻來覆去睡不著",
    "ui.academy.flow.season.SE_LAMP_NIGHT.a": "點燈偷偷再讀兩頁",
    "ui.academy.flow.season.SE_LAMP_NIGHT.b": "數羊數到天快亮才睡著",
    "ui.academy.flow.season.SE_MARKET_TRIP.title": "被同學拖去逛市集",
    "ui.academy.flow.season.SE_MARKET_TRIP.a": "直奔書肆，錢包發抖",
    "ui.academy.flow.season.SE_MARKET_TRIP.b": "跟著小販吆喝看熱鬧",
    "ui.academy.flow.season.SE_ELDER_TALK.title": "學長拉你聊天",
    "ui.academy.flow.season.SE_ELDER_TALK.a": "趕緊掏出筆記本請教",
    "ui.academy.flow.season.SE_ELDER_TALK.b": "聽他把當年勇講第三遍",
    "ui.academy.flow.season.SE_RAINY_BOOKHOUSE.title": "大雨把你困在書樓",
    "ui.academy.flow.season.SE_RAINY_BOOKHOUSE.a": "抄書抄到手抽筋",
    "ui.academy.flow.season.SE_RAINY_BOOKHOUSE.b": "煮茶看雨，假裝很文青",
    "ui.academy.flow.season.SE_HORSE_TRIAL.title": "馬場有匹脾氣很大的馬",
    "ui.academy.flow.season.SE_HORSE_TRIAL.a": "跳上去，祈禱不被甩下來",
    "ui.academy.flow.season.SE_HORSE_TRIAL.b": "先問馬倌：牠今天心情好嗎",
    "ui.academy.flow.season.SE_LOST_PURSE.title": "拾得失物",
    "ui.academy.flow.season.SE_LOST_PURSE.a": "送還失主",
    "ui.academy.flow.season.SE_LOST_PURSE.b": "原地等失主來尋",
    "ui.academy.flow.season.SE_DEBATE_HALL.title": "學堂辯論",
    "ui.academy.flow.season.SE_DEBATE_HALL.a": "上台立論",
    "ui.academy.flow.season.SE_DEBATE_HALL.b": "當聽眾記筆記",
    "ui.academy.flow.season.SE_LANTERN_FESTIVAL.title": "元宵燈會",
    "ui.academy.flow.season.SE_LANTERN_FESTIVAL.a": "猜燈謎",
    "ui.academy.flow.season.SE_LANTERN_FESTIVAL.b": "幫忙搭燈棚",
    "ui.academy.flow.season.SE_HERB_SHOP.title": "藥鋪抓藥",
    "ui.academy.flow.season.SE_HERB_SHOP.a": "跟老大夫認藥",
    "ui.academy.flow.season.SE_HERB_SHOP.b": "回舍歇息",
    "ui.academy.flow.guide.title": "{0}：{1}",
    "ui.academy.flow.guide.ok": "知道了",
    "ui.academy.flow.guide.skip": "略過導覽",
    "ui.academy.flow.season.SE_NEW_STUDENT.title": "迷路的新生",
    "ui.academy.flow.season.SE_NEW_STUDENT.a": "一路帶他走到講堂",
    "ui.academy.flow.season.SE_NEW_STUDENT.b": "把指路木牌讓他看",
    "ui.academy.flow.season.SE_BROKEN_BRUSH.title": "斷了的筆",
    "ui.academy.flow.season.SE_BROKEN_BRUSH.a": "換一支新筆重寫",
    "ui.academy.flow.season.SE_BROKEN_BRUSH.b": "削竹自己做筆",
    "ui.academy.flow.season.SE_OVERSLEPT.title": "睡過頭了",
    "ui.academy.flow.season.SE_OVERSLEPT.a": "一路狂奔趕上晨課",
    "ui.academy.flow.season.SE_OVERSLEPT.b": "乾脆補個回籠覺",
    "ui.academy.flow.season.SE_BLAMED_SEAL.title": "印章蓋錯了",
    "ui.academy.flow.season.SE_BLAMED_SEAL.a": "立刻認錯賠不是",
    "ui.academy.flow.season.SE_BLAMED_SEAL.b": "笑著打圓場帶過",
    "ui.academy.flow.season.SE_KITCHEN_HELP.title": "廚房缺人手",
    "ui.academy.flow.season.SE_KITCHEN_HELP.a": "留下來幫忙炒菜",
    "ui.academy.flow.season.SE_KITCHEN_HELP.b": "回房抄寫筆記",
    "ui.academy.flow.season.SE_GHOST_STORY.title": "夜半鬼故事",
    "ui.academy.flow.season.SE_GHOST_STORY.a": "膽大聽到最後",
    "ui.academy.flow.season.SE_GHOST_STORY.b": "早早熄燈睡覺",
    "ui.academy.flow.int.continue": "以預設選項繼續",
    "ui.academy.flow.graduated": "修業圓滿！結業結算已寫回武將。",
    "ui.academy.flow.lobby.resume_toast": "學府修業進行中，請回到學府繼續",
    "ui.academy.flow.lobby.frozen_toast": "學府修業中，外界時間靜止",
    "ui.academy.flow.lobby.menu": "學府",
    "ui.academy.flow.lobby.menu_resume": "學府修業中",
    "ui.academy.flow.sess.points": "學識點 {0}",
    "ui.academy.flow.sess.hints": "師承提示：{0}",
    "ui.academy.flow.sess.hint_entry": "{0} Lv{1}（便宜 {2}%）",
    "ui.academy.flow.sess.hint_sep": "、",
    "ui.academy.flow.sess.hint_more": "{0} 等 {1} 項",
    "ui.academy.flow.sess.hint_chronicle": "師承提示 {0}（Lv {1}）",
    "ui.academy.flow.settle.points": "學識點 {0} → {1}",
    "ui.academy.flow.points_gain": "學識點 +{0}",
    "ui.academy.flow.tactic_unnamed": "未命名戰法",
    "ui.academy.flow.tactic.TACA_01": "識人慧眼",
    "ui.academy.flow.tactic.TACA_02": "薦賢連線",
    "ui.academy.flow.tactic.TACA_03": "和稀泥",
    "ui.academy.flow.tactic.TACA_04": "經義正名",
    "ui.academy.flow.tactic.TACA_05": "注疏大全",
    "ui.academy.flow.tactic.TACA_06": "春秋筆法",
    "ui.academy.flow.tactic.TACA_07": "五禽養息",
    "ui.academy.flow.tactic.TACA_08": "無為而治",
    "ui.academy.flow.tactic.TACA_09": "裝病誘敵",
    "ui.academy.flow.tactic.TACA_10": "虛實相生",
    "ui.academy.flow.tactic.TACA_11": "奇正之變",
    "ui.academy.flow.tactic.TACA_12": "圍魏救趙",
    "ui.academy.flow.tactic.TACA_13": "陣中陣",
    "ui.academy.flow.tactic.TACA_14": "琴音亂心",
    "ui.academy.flow.tactic.TACA_15": "連環巧計",
    "ui.academy.flow.tactic.TACA_16": "神兵相授",
    'ui.stat.str': '武力',
    'ui.stat.lea': '統率',
    'ui.stat.int': '智力',
    'ui.stat.pol': '政治',
    'ui.stat.cha': '魅力',
};

export type AcademyFlowTextLookup = (key: string) => string;
const IDENTITY_LOOKUP: AcademyFlowTextLookup = (key) => key;

export interface AcademyFlowViewState {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
    fills?: Record<string, number>;
    /** 只給新修業頁（coreux）用的分段文字；不對應 ui-spec 節點，舊畫面套用時忽略 */
    pageTexts?: Record<string, string>;
    /** 新手引導要框起來的節點 id；null＝收起高亮框，欄位不存在＝不處理（PROG-2-11725） */
    highlight?: string | null;
}

/**
 * 新文字申請中、四語系 JSON 尚未收錄的預設中文（翻譯管理員收錄後移出）。
 * 不放進 ACADEMY_FLOW_FALLBACK_ZH_TW，避免語系對照測試要求四語系先有鍵。
 */
export const ACADEMY_FLOW_PENDING_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.flow.enroll.trial_bonus': '因為歷練，{0}起始 +{1}',
    'ui.academy.ledger.source.festival': '風華祭',
    'ui.academy.flow.enroll.err.governor': '正任內政主事，卸下後才能入學',
    'ui.academy.flow.sess.rest_energy_only': '心情普通時，休息只回精力',
    'ui.academy.flow.enroll.need_token': '缺入學令：每季發放，或到商城購買',
    'ui.academy.flow.enroll.err.duplicate_person': '同一位武將不能重複上陣，請換掉一張',
    'ui.academy.flow.enroll.need_token_next_season': '缺入學令：按下一季就會再得到一張，也可以到商城買',
    'ui.academy.flow.enroll.shop': '前往商城',
    'ui.academy.flow.settle.mentor_bonus': '含師承共鳴加成 {0}%',
    'ui.academy.flow.shop.quick_up': '學習變得更靈光：{0}（買戰法更便宜）',
    'ui.academy.flow.shop.quick_tier.QUICK': '速學',
    'ui.academy.flow.shop.quick_tier.SHARP': '敏學',
    'ui.academy.flow.enroll.legacy_hint': '師承提示：{0}（Lv1）',
    // 直屏修業頁：外出／食堂／夏訓／學識帳本入口與商店回饋（翻譯管理員收錄前先走中文）
    // 食堂入口鈕拆兩行：第一行「食堂」，第二行菜名＋效果（直屏／橫屏都不截字）
    'ui.academy.flow.canteen.short': '食堂',
    'ui.academy.flow.canteen.effect_energy': '精力 +{0}',
    'ui.academy.flow.canteen.effect_mood': '心情 +{0}',
    'ui.academy.flow.sess.ledger_turn_row': '第 {0} 回合・{1}・{2} {3}（餘 {4}）',
    'ui.academy.flow.shop.bought': '學會了：{0}（花 {1} 點）',
    'ui.academy.flow.shop.upgraded': '學堂升到 {0} 級（花 {1} 點）',
    'ui.academy.flow.shop.slot_full': '戰法格已滿，先到戰法欄替換再買',
    // 外出結算浮字：心情變好／變差一句（{0} 為事件標題；PROG-2-mood-float-1223、academy-outing-mood-1224）
    'ui.academy.flow.outing_mood_up': '{0}，心情變好了',
    'ui.academy.flow.outing_mood_down': '{0}，心情變差了',
    // 重大共鳴打斷（單一見證鈕）內文；PROG-2-academy-mobile-1224 申請中
    'ui.academy.int.resonance.body': '武將與您心意相通，請見證這一刻',
    // 待收新牌的決定視窗（AcademyPendingCardGuard）
    'ui.academy.flow.pendingcard.title': '先決定新得的策論牌',
    'ui.academy.flow.pendingcard.hint': '點一張手牌換掉它，或放棄新牌；決定後照原本的安排繼續。',
    'ui.academy.flow.pendingcard.new_label': '新牌',
    'ui.academy.flow.pendingcard.current_label': '換掉哪一張',
    'ui.academy.flow.pendingcard.give_up': '放棄新牌',
    'ui.academy.flow.pendingcard.give_up_confirm': '再按一次，確定放棄',
    'ui.academy.flow.pendingcard.cancel': '先不決定（返回）',
    'ui.academy.flow.pendingcard.blocked': '新得的策論牌還沒處理，請先在手牌換掉或放棄。',
};

/** 查語系並代入 {0}{1}…；查無時退回 zh-TW 預設（lookup 回傳 key 本身視為查無） */
export function academyTextOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_FLOW_FALLBACK_ZH_TW[key] ?? ACADEMY_FLOW_PENDING_ZH_TW[key] ?? key) : localized;
    return hideUnmetAmi(template).replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

const K = 'ui.academy.flow.';

/** 五所學府依序排列：目前只開潁川（PROG-2-9189），其餘顯示「即將開放」 */
export const ACADEMY_ORDER: readonly { id: AcademyId; slug: string; open: boolean }[] = [
    { id: AcademyId.YINGCHUAN, slug: 'yingchuan', open: true },
    { id: AcademyId.YOUZHOU, slug: 'youzhou', open: false },
    { id: AcademyId.JIANGDONG, slug: 'jiangdong', open: false },
    { id: AcademyId.LUOYANG, slug: 'luoyang', open: false },
    { id: AcademyId.LONGZHONG, slug: 'longzhong', open: false },
];

export function academyNameOf(lookup: AcademyFlowTextLookup, academyId: AcademyId): string {
    const entry = ACADEMY_ORDER.find((a) => a.id === academyId);
    return academyTextOf(lookup, `${K}name.${entry?.slug ?? 'yingchuan'}`);
}

export function statLabelText(lookup: AcademyFlowTextLookup, key: AcademyStatKey): string {
    return academyTextOf(lookup, `ui.stat.${key}`);
}

function biasText(lookup: AcademyFlowTextLookup, academyId: AcademyId): string {
    const bias = ACADEMY_STAT_BIAS_PCT[academyId];
    return ACADEMY_STAT_KEYS
        .filter((k) => (bias[k] ?? 0) > 0)
        .map((k) => `${statLabelText(lookup, k)}+${bias[k]}%`)
        .join(' ');
}

// ── 入學畫面 ──────────────────────────────────────────

export interface EnrollChildInfo {
    id: string;
    name: string;
    age: number;
    stats: Record<AcademyStatKey, number>;
}

export interface EnrollMentorSlotInfo {
    /** 教官顯示名；null 表示空格 */
    name: string | null;
    isAncestor: boolean;
}

export interface PrepUpcomingStudent {
    id: string;
    name: string;
    age: number;
    yearsUntilEnroll: number;
}

export interface EnrollViewModel {
    childCount: number;
    /** 目前子嗣（沒有時為 null，顯示空白提示） */
    child: EnrollChildInfo | null;
    childIndex: number;
    /** 距離最低入學年齡還差幾年；0 表示年齡已夠 */
    yearsShort: number;
    ancestorRecommended: boolean;
    mentorSlots: number;
    mentors: readonly EnrollMentorSlotInfo[];
    /** 家中沒有教官時由客卿任教 */
    guestTeaching: boolean;
    controlMode: AcademyControlMode;
    tokens: number;
    notice: string;
    /** 控制器判定的最終可否入學（年齡、令牌、教官與既有修業都已算入） */
    canEnroll: boolean;
    /** 缺入學令（顯示前往商城鈕與提示） */
    needToken?: boolean;
    /** 課程偏向（家學解鎖才有）：available 為 false 時不顯示按鈕；stat 為目前選的偏向，null＝不偏向 */
    courseBias?: { available: boolean; stat: AcademyStatKey | null };
    /** 學府籌備看板：即將入學的少年倒數名單（當無可立即入學的子嗣時提供） */
    prepUpcoming?: readonly PrepUpcomingStudent[];
    /** 入學後會帶的傳承提示戰法名（父母已學；已轉成顯示名，查不到名字的不放） */
    legacyHints?: readonly string[];
}

const CONTROL_MODES: readonly AcademyControlMode[] = [AcademyControlMode.MANUAL, AcademyControlMode.SEMI_AUTO, AcademyControlMode.AUTO];

export function controlModeText(lookup: AcademyFlowTextLookup, mode: AcademyControlMode): string {
    return academyTextOf(lookup, `${K}mode.${mode}`);
}

export function nextControlMode(mode: AcademyControlMode): AcademyControlMode {
    return CONTROL_MODES[(CONTROL_MODES.indexOf(mode) + 1) % CONTROL_MODES.length];
}

/** 課程偏向按鈕文字：未選為「不偏向」，否則帶出偏向的那一課 */
export function courseBiasLabelText(lookup: AcademyFlowTextLookup, stat: AcademyStatKey | null): string {
    return stat === null
        ? academyTextOf(lookup, `${K}enroll.bias_none`)
        : academyTextOf(lookup, `${K}enroll.bias`, statLabelText(lookup, stat));
}

/** 偏向循環：不偏向 → 五課依序 → 回到不偏向 */
export function nextCourseBias(stat: AcademyStatKey | null): AcademyStatKey | null {
    if (stat === null) return ACADEMY_STAT_KEYS[0];
    const i = ACADEMY_STAT_KEYS.indexOf(stat);
    return i + 1 < ACADEMY_STAT_KEYS.length ? ACADEMY_STAT_KEYS[i + 1] : null;
}

export const ENROLL_MENTOR_BUTTONS = 4;

export function enrollView(vm: Readonly<EnrollViewModel>, lookup: AcademyFlowTextLookup = IDENTITY_LOOKUP): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => academyTextOf(lookup, K + key, ...args);
    const has = vm.child !== null;
    let emptyText = t('enroll.empty');
    if (!has && vm.prepUpcoming !== undefined) {
        const items = vm.prepUpcoming.length > 0
            ? vm.prepUpcoming.slice(0, 5).map((s) => t('enroll.prep_item', s.name, s.age, s.yearsUntilEnroll)).join('\n')
            : t('enroll.prep_none');
        emptyText = t('enroll.prep_board', items);
    }
    const texts: Record<string, string> = {
        acEnrollTitle: t('title_enroll'),
        acEnrollPager: has ? t('enroll.pager', vm.childIndex + 1, vm.childCount) : '',
        acEnrollBackLabel: t('back'),
        acEnrollEmpty: emptyText,
        acEnrollChild: vm.child ? t('enroll.child', vm.child.name, vm.child.age) : '',
        acEnrollStats: vm.child
            ? t('enroll.stats', vm.child.stats.str, vm.child.stats.lea, vm.child.stats.int, vm.child.stats.pol, vm.child.stats.cha)
            : '',
        acEnrollHint: [
            vm.yearsShort > 0 ? t('enroll.hint_young', vm.yearsShort) : vm.ancestorRecommended ? t('enroll.hint_adult') : '',
            vm.legacyHints && vm.legacyHints.length > 0 ? t('enroll.legacy_hint', vm.legacyHints.join(t('sess.hint_sep'))) : '',
        ].filter((x) => x !== '').join('\n'),
        acMentorHint: vm.guestTeaching ? t('enroll.mentor_guest') : t('enroll.mentor_hint', vm.mentorSlots),
        acEnrollModeLabel: t('mode_label', controlModeText(lookup, vm.controlMode)),
        acEnrollBiasLabel: vm.courseBias?.available ? courseBiasLabelText(lookup, vm.courseBias.stat) : '',
        acEnrollTokens: t('enroll.tokens', vm.tokens),
        acEnrollConfirmLabel: t('enroll.confirm'),
        acEnrollNotice: vm.notice,
        acEnrollShopLabel: t('enroll.shop'),
    };
    const actives: Record<string, boolean> = { acEnrollBody: has, acEnrollEmpty: !has, btnAcEnrollBias: has && vm.courseBias?.available === true };
    const enabled: Record<string, boolean> = {
        btnAcPrevChild: vm.childCount > 1,
        btnAcNextChild: vm.childCount > 1,
        btnAcEnrollBack: true,
        btnAcEnrollMode: has,
        btnAcEnrollBias: has && vm.courseBias?.available === true,
        btnAcEnrollConfirm: vm.canEnroll,
        btnAcEnrollShop: vm.needToken === true,
    };
    ACADEMY_ORDER.forEach((entry, i) => {
        const name = academyTextOf(lookup, `${K}name.${entry.slug}`);
        texts[`acAcademyLabel${i}`] = entry.open
            ? t('enroll.academy_picked', name, biasText(lookup, entry.id))
            : t('enroll.academy_card', name, t('soon'));
        // 尚未開放的學府鈕灰階停用（舊版仍可點、只彈 toast，新手分不出差別；新手報告 #9）
        enabled[`btnAcAcademy${i}`] = entry.open;
    });
    for (let i = 0; i < ENROLL_MENTOR_BUTTONS; i++) {
        const slot = vm.mentors[i];
        actives[`btnAcMentor${i}`] = i < vm.mentorSlots;
        const body = slot?.name ? (slot.isAncestor ? t('enroll.mentor_ancestor', slot.name) : slot.name) : t('enroll.mentor_empty');
        texts[`acMentorLabel${i}`] = t('enroll.mentor_slot', i + 1, body);
        enabled[`btnAcMentor${i}`] = has;
    }
    return { texts, actives, enabled };
}

// ── 修業畫面 ──────────────────────────────────────────

export interface AcademySettleSummary {
    turn: number;
    gains: { key: AcademyStatKey; delta: number }[];
    energyBefore: number;
    energyAfter: number;
    chronicles: { kind?: AcademyChronicleKind; title: string; turn: number; description?: string }[];
    /** 這一步剛天賦覺醒時的效果（PROG-2-11312）；沒覺醒為 undefined */
    awaken?: { stat: AcademyStatKey; skillPoints: number; trainGainPct: number };
    /** 本回合師承共鳴多出的百分比（例 86）；沒有師承加成時為 undefined，結算不顯示 */
    mentorBonusPct?: number;
    pointsBefore: number;
    pointsAfter: number;
    /** 期中、期末結算時同窗勁敵的比分與台詞（沒有考試或未知學府為 undefined） */
    rival?: AcademyRivalResult;
    /** 這一步新增的師承提示（級數為結算後） */
    hintsGained: AcademyHintRow[];
    /** 上次結算沒按確認就離開（由 recover 帶回），直接顯示結果 */
    recovered: boolean;
    /** 異常中斷累計次數（達警告門檻才顯示） */
    crashWarning: number;
}

export type AcademySessionMode = 'idle' | 'settling' | 'interrupt' | 'graduated';

export interface SessionViewModel {
    snapshot: Readonly<AcademyStateSnapshot>;
    childName: string;
    mode: AcademySessionMode;
    settle: AcademySettleSummary | null;
    notice: string;
    /** 清談大會已選的手牌索引 */
    pickedCards: readonly number[];
    /** 打斷彈窗已有獨立宿主（AcademyInterruptView）時，修業畫面的占位框不再顯示 */
    interruptHosted?: boolean;
    /** 校內事件／季事件的專用畫面接手時為 true：修業畫面的 A／B 占位不再重複顯示 */
    eventPageHosted?: boolean;
    /** 阿米導覽目前要顯示的一步（PROG-2-11350）；沒有就不顯示導覽框 */
    guideStep?: Readonly<AcademyGuideStep> | null;
    /** 玩家按過一次「略過導覽」、等第二次確認 */
    guideSkipAsk?: boolean;
    /** 新手按鈕高亮引導要框的節點 id（控制器由 pickOnboardingHint 算出）；有彈窗或面板打開時不框 */
    highlightId?: string | null;
    /** 高亮那一步阿米的提示語系鍵（academy.onboard.*.hint）；框出按鈕時顯示在提示列（沒有通知時） */
    highlightHintKey?: string | null;
    /** 戰法庫顯示名；學府戰法（TACA_xx）以語系鍵為準 */
    tacticName?: AcademyTacticNameLookup;
    /** 學員台詞（PROG-2-11573）：選句器取到的句子，空字串或沒給＝不顯示泡泡 */
    lineText?: string;
    /** 學識點帳本面板是否打開（主畫面入口鈕切換） */
    ledgerOpen?: boolean;
    /** 外出／療養選單是否打開（主畫面入口鈕切換，outingwire） */
    outingOpen?: boolean;
    /** 夏訓方針選擇是否打開（flowwire：窗口可開時自動跳出，入口鈕也可打開） */
    summerSelectOpen?: boolean;
    /** 學識點商店：有值＝打開，帶目前頁籤與頁碼（flowwire；購買邏輯另卡，購買鈕先停用） */
    shop?: { tab: KnowledgeShopTab; page: number; ownedIds?: readonly string[] } | null;
    /** 女神祈禱結果面板：有值＝顯示（演出結束或沒有演出元件時由控制器帶入） */
    prayer?: { view: AcademyGoddessPrayerView; plan: PrayerFxPlan } | null;
}

export type AcademyTacticNameLookup = (tacticId: string) => string | undefined;

/** 引擎寫入師承提示紀事的內文格式（AcademyTrainingEngine.grantHint；類別看 kind = MASTER_HINT） */
const HINT_CHRONICLE_DESC = /^獲得提示 (.+)（Lv (\d+)）$/;
/** 師承提示紀事的〔提示 id, 等級〕：新紀錄讀 descArgs（PROG-2-11585）；舊存檔解析繁中文字 */
function masterHintParts(c: { description?: string; descArgs?: readonly (string | number)[] }): [string, string] | null {
    if (isAcademyChronicleDescKey(c.description) && c.descArgs && c.descArgs.length >= 2) return [String(c.descArgs[0]), String(c.descArgs[1])];
    const m = HINT_CHRONICLE_DESC.exec(c.description ?? '');
    return m ? [m[1], m[2]] : null;
}
/** 提示清單最多列幾項，其餘併成總數 */
const HINT_LIST_LIMIT = 3;

/** 戰法顯示名：學府戰法語系鍵 → 戰法庫 → 「未命名戰法」；畫面不露原始 id */
export function academyTacticNameText(lookup: AcademyFlowTextLookup, tacticId: string, tacticName?: AcademyTacticNameLookup): string {
    const key = `${K}tactic.${tacticId}`;
    const own = academyTextOf(lookup, key);
    return own !== key ? own : tacticName?.(tacticId) ?? academyTextOf(lookup, `${K}tactic_unnamed`);
}

/** 師承提示整句；沒有提示回空字串 */
export function academyHintLineText(lookup: AcademyFlowTextLookup, rows: readonly AcademyHintRow[], tacticName?: AcademyTacticNameLookup): string {
    if (rows.length === 0) return '';
    const list = rows.slice(0, HINT_LIST_LIMIT)
        .map((r) => academyTextOf(lookup, `${K}sess.hint_entry`, academyTacticNameText(lookup, r.tacticId, tacticName), r.level, r.discountPct))
        .join(academyTextOf(lookup, `${K}sess.hint_sep`));
    const body = rows.length > HINT_LIST_LIMIT ? academyTextOf(lookup, `${K}sess.hint_more`, list, rows.length) : list;
    return academyTextOf(lookup, `${K}sess.hints`, body);
}

function chronicleText(lookup: AcademyFlowTextLookup, c: { kind?: AcademyChronicleKind; title: string; turn: number; description?: string; descArgs?: readonly (string | number)[] }, tacticName?: AcademyTacticNameLookup): string {
    const hint = chronicleKindOf(c) === 'MASTER_HINT' ? masterHintParts(c) : null;
    const title = hint
        ? academyTextOf(lookup, `${K}sess.hint_chronicle`, academyTacticNameText(lookup, hint[0], tacticName), hint[1])
        : chronicleLineText(c, lookup, tacticName);
    return academyTextOf(lookup, `${K}settle.chronicle`, title, c.turn);
}

/** 打斷種類的名稱：文字 key 讀劇情資料（story-config.json 的 popup 標題），資料缺漏回空字串 */
export function interruptKindText(lookup: AcademyFlowTextLookup, kind: AcademyInterruptKind): string {
    const keys = academyInterruptTextKeys(kind);
    return keys && keys.titleKey ? academyTextOf(lookup, keys.titleKey) : '';
}

/** 季事件文案：語系鍵 ui.academy.flow.season.<事件 id>.{title|a|b}，查無退回 zh-TW */
function seasonEventText(lookup: AcademyFlowTextLookup, eventId: string, field: 'title' | 'a' | 'b'): string {
    return academyTextOf(lookup, `${K}season.${eventId}.${field}`);
}

/** 打斷點占位彈窗的整句文字：內文 key 讀劇情資料，{0} 代入打斷種類名稱 */
function interruptPopupText(lookup: AcademyFlowTextLookup, kind: AcademyInterruptKind, seasonEventId?: string | null): string {
    if (kind === 'SEASON_EVENT') {
        // 季事件沒有劇本檔，直接讀規格資料；標題與選項文字走語系鍵
        const def = ACADEMY_GROWTH_RULES.seasonEvent.pool.find((e) => e.id === seasonEventId) ?? chainSegmentAsSeasonDef(seasonEventId);
        if (!def) return academyTextOf(lookup, 'ui.academy.flow.int.kind.SEASON_EVENT');
        return academyTextOf(lookup, 'ui.academy.flow.int.season_note', seasonEventText(lookup, def.id, 'title'), seasonEventText(lookup, def.id, 'a'));
    }
    const keys = academyInterruptTextKeys(kind);
    return keys && keys.textKey ? academyTextOf(lookup, keys.textKey, interruptKindText(lookup, kind)) : '';
}

/** 清談大會要選幾張：手牌不足 3 張時全選 */
export function debatePickCount(handSize: number): number {
    return Math.min(3, handSize);
}

function cardText(lookup: AcademyFlowTextLookup, card: EssayCard, picked: boolean): string {
    return academyTextOf(lookup, `${K}yc.${picked ? 'card_picked' : 'card'}`, card.name, card.star, card.debatePower);
}

export function settleText(lookup: AcademyFlowTextLookup, settle: Readonly<AcademySettleSummary>, tacticName?: AcademyTacticNameLookup): string {
    const lines: string[] = [academyTextOf(lookup, `${K}settle.header`, settle.turn)];
    if (settle.recovered) lines.push(academyTextOf(lookup, `${K}settle.recovered`));
    const gains = settle.gains.filter((g) => g.delta > 0)
        .map((g) => academyTextOf(lookup, `${K}settle.gain`, statLabelText(lookup, g.key), g.delta));
    lines.push(gains.length > 0 ? gains.join('　') : academyTextOf(lookup, `${K}settle.no_gain`));
    if (settle.mentorBonusPct !== undefined) lines.push(academyTextOf(lookup, `${K}settle.mentor_bonus`, `+${settle.mentorBonusPct}`));
    lines.push(academyTextOf(lookup, `${K}settle.energy`, settle.energyBefore, settle.energyAfter));
    if (settle.awaken) {
        lines.push(academyTextOf(lookup, `${K}settle.awaken`, statLabelText(lookup, settle.awaken.stat), settle.awaken.skillPoints, settle.awaken.trainGainPct - 100));
    }
    if (settle.rival) {
        const r = settle.rival;
        lines.push(academyTextOf(lookup, `${K}settle.rival.${r.exam}.${r.outcome}`, academyTextOf(lookup, r.rivalNameKey), r.rivalScore, r.playerScore));
        lines.push(academyTextOf(lookup, r.lineKey));
    }
    if (settle.pointsAfter !== settle.pointsBefore) lines.push(academyTextOf(lookup, `${K}settle.points`, settle.pointsBefore, settle.pointsAfter));
    const hintLine = academyHintLineText(lookup, settle.hintsGained, tacticName);
    if (hintLine) lines.push(hintLine);
    // 新提示已另起一行，紀事名額留給其他事件
    const others = settle.chronicles.filter((c) => !hintLine || chronicleKindOf(c) !== 'MASTER_HINT');
    for (const c of others.slice(0, 2)) lines.push(chronicleText(lookup, c, tacticName));
    if (settle.crashWarning > 0) lines.push(academyTextOf(lookup, `${K}settle.warning`, settle.crashWarning));
    return lines.join('\n');
}

/** 疲勞顯示字串（AcademyFatigue）：沒有連續訓練就回空字串；舊存檔缺欄位視為 0 */
export function academyFatigueText(lookup: AcademyFlowTextLookup, raw: unknown): string {
    const fatigue = readAcademyFatigue(raw);
    if (fatigue.consecutiveTraining <= 0) return '';
    return academyTextOf(lookup, `${K}sess.fatigue.${fatigueLevel(fatigue)}`, fatigue.consecutiveTraining);
}

/** 這個心情下休息只回體力、心情不會變（照現行規則與資料判斷，只用來顯示說明） */
export function restEnergyOnly(mood: number | undefined): boolean {
    const r = ACADEMY_MOOD_STAGE_RULES;
    return ACADEMY_MOOD_STAGES.enabled && r.p1.restNormalRisePct === 0 && moodStageOf(mood) === r.normalStage;
}

/** 賭一把選項的效果字（跟引擎實際套用的同一份資料） */
export function gambleEffectText(lookup: (key: string) => string | undefined, fx: GambleEffects): string {
    const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);
    const word = (key: string, zh: string): string => { const v = lookup(key); return v && v !== key ? v : zh; };
    const parts = [
        fx.growth > 0 ? `${word('ui.academy.mobile.fx.top_stat', '最強能力')}${signed(fx.growth)}` : '',
        fx.mood !== 0 ? `${word('ui.academy.mobile.fx.mood', '心情')}${signed(fx.mood)}` : '',
        fx.energy !== 0 ? `${word('ui.academy.mobile.fx.energy', '體力')}${signed(fx.energy)}` : '',
        fx.injured ? word('ui.academy.mobile.fx.sprain', '可能扭傷') : '',
    ].filter(Boolean);
    return parts.join('、') || word('ui.academy.mobile.fx.none', '沒有變化');
}

export function sessionView(vm: Readonly<SessionViewModel>, lookup: AcademyFlowTextLookup = IDENTITY_LOOKUP): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => academyTextOf(lookup, K + key, ...args);
    const s = vm.snapshot;
    const g = yingchuanStateOf(s as AcademyStateSnapshot);
    const energyMax = s.energyMax ?? ACADEMY_ENERGY_MAX;
    const idle = vm.mode === 'idle';
    const blockedByGimmick = g.eventPending !== null || g.debatePending;
    const turnShown = Math.min(s.currentTurn, ACADEMY_TOTAL_TURNS);

    const points = academySessionPointsFields(s);
    // 夏訓入口與剩餘回合（資料來自第二年主畫面模型 AcademyYear2HomeView）：窗口內未開始＝入口；進行中＝剩餘回合標籤
    const summer = buildAcademyYear2HomeViewModel(s as AcademyStateSnapshot).summer;
    const camp = readSummerCampState(s.summerCamp);
    const summerLeft = summer.state === 'active' && camp ? Math.max(0, summerCampRules().turns - camp.turnsDone) : 0;
    const texts: Record<string, string> = {
        acSessPoints: t('sess.points', points.pointsBalance),
        acSessHints: academyHintLineText(lookup, points.hints, vm.tacticName),
        acSessTitle: `${academyNameOf(lookup, s.academyId)}　${vm.childName}`,
        acSessTurn: t('sess.turn', turnShown, ACADEMY_TOTAL_TURNS),
        acSessPhase: t(`sess.phase.${academyPhaseOf(turnShown)}`),
        acSessEnergy: t('sess.energy_mood', s.energy, energyMax, clampMood(s.mood), t(`sess.mood.${moodTierOf(s.mood).id}`)),
        acLeaveLabel: t('leave'),
        acModeLabel: t('mode_label', controlModeText(lookup, s.controlMode)),
        acRestLabel: t('sess.rest', ACADEMY_GROWTH_RULES.energy.restGain.min, ACADEMY_GROWTH_RULES.energy.restGain.max)
            + (restEnergyOnly(s.mood) ? `\n${t('sess.rest_energy_only')}` : ''),
        acSessNotice: vm.notice,
        acLineBubble: vm.lineText ?? '',
        acConfirmLabel: t('settle.confirm'),
        acInterruptLabel: t('int.continue'),
        acInterruptText: s.pendingInterrupt ? interruptPopupText(lookup, s.pendingInterrupt, s.seasonEventPending ?? null) : '',
        acDebateLabel: t('yc.btn_debate'),
        acSkipLabel: t('yc.btn_skip'),
        acDeclineLabel: t('yc.btn_decline'),
        acSummerLabel: summer.state === 'lowEnergy' ? t('sess.summer_low') : t('sess.summer_start'),
        acSummerStatus: summerLeft > 0 ? t('sess.summer_left', summerLeft) : '',
    };
    // 夏訓期間提示（AcademySummerCamp）：接在學期階段那行，提醒方針加成與剩餘外出事件
    if (summerLeft > 0 && camp) texts.acSessPhase += `　${t('sess.summer_hint', Math.max(0, camp.outingEventsLeft))}`;
    texts.acSessMentors = g.mentors.length === 0
        ? t('sess.mentors_none')
        : t('sess.mentors', g.mentors.map((m) => {
            const entry = t('sess.mentor_entry', m.name, m.bond, 100);
            const pct = sameSchoolBonusPct(m.bond);
            return pct > 0 ? `${entry}（${t('sess.same_school', (pct / 100).toFixed(2))}）` : entry;
        }).join('、'));
    if (vm.mode === 'settling' && vm.settle) texts.acSessLog = settleText(lookup, vm.settle, vm.tacticName);
    else if (vm.mode === 'graduated') {
        const graduatedKey = academyGraduatedTextKey();
        texts.acSessLog = graduatedKey ? academyTextOf(lookup, graduatedKey) : '';
    }
    else if (blockedByGimmick) texts.acSessLog = t('sess.blocked');
    else texts.acSessLog = s.chronicles.length > 0
        ? s.chronicles.slice(-2).map((c) => chronicleText(lookup, c, vm.tacticName)).join('\n')
        : t('sess.log_empty');

    const actives: Record<string, boolean> = {
        acTrainBox: idle || vm.mode === 'settling',
        acGimmickBox: idle && (blockedByGimmick || g.pendingCard !== null || g.handCards.length > 0),
        acInterruptBox: vm.mode === 'interrupt' && !vm.interruptHosted,
        btnAcConfirm: vm.mode === 'settling' || vm.mode === 'graduated',
        btnAcMode: vm.mode !== 'graduated',
        acLineBubble: (vm.lineText ?? '') !== '',
        btnAcSummerCamp: vm.mode !== 'graduated' && (summer.state === 'available' || summer.state === 'lowEnergy'),
        acSummerStatus: vm.mode !== 'graduated' && summerLeft > 0,
    };
    const enabled: Record<string, boolean> = {
        btnAcLeave: true,
        btnAcMode: idle,
        btnAcConfirm: true,
        btnAcInterrupt: true,
        // 被清談／事件擋住時按鈕仍可按：按下去由 Controller 跳明顯提示，避免玩家以為沒反應
        btnAcRest: idle,
        btnAcSummerCamp: idle && !blockedByGimmick && summer.enabled,
    };
    const fills: Record<string, number> = { acEnergyFill: energyMax > 0 ? s.energy / energyMax : 0 };

    const bias = ACADEMY_STAT_BIAS_PCT[s.academyId];
    for (const k of ACADEMY_STAT_KEYS) {
        texts[`acStat_${k}`] = t('sess.stat', statLabelText(lookup, k), s.stats[k]);
        const pct = bias[k] ?? 0;
        // 偏向與抽到的適性（S／A／B／C／D）共用同一個小字節點；舊存檔沒有適性就不顯示（新機制接線 #7）
        const grade = readAcademyAptitude(s.aptitude)[k];
        const biasText = pct > 0 ? t('bias', `+${pct}%`) : '';
        const aptText = grade ? t('sess.aptitude', grade) : '';
        texts[`acBias_${k}`] = biasText && aptText ? `${biasText} ${aptText}` : biasText || aptText;
        texts[`acTrainLabel_${k}`] = t('sess.train', statLabelText(lookup, k));
        enabled[`btnAcTrain_${k}`] = idle;
    }

    // 潁川專屬：事件抉擇、清談選牌、待收新牌
    const event = g.eventPending ? YINGCHUAN_EVENTS.find((e) => e.id === g.eventPending) : undefined;
    const need = debatePickCount(g.handCards.length);
    texts.acGimmickTitle = g.eventPending
        ? t('yc.event_title', event ? t(`yc.event.${event.id}.title`) : g.eventPending)
        : g.debatePending
            ? t('yc.debate_title', need, vm.pickedCards.length)
            : g.pendingCard
                ? t('yc.pending_card', g.pendingCard.name)
                : t('yc.idle', g.handCards.length, YINGCHUAN_HAND_LIMIT, g.debatePointsPool);
    texts.acEventALabel = g.eventPending ? t(`yc.event.${g.eventPending}.a`) : '';
    texts.acEventBLabel = g.eventPending ? t(`yc.event.${g.eventPending}.b`) : '';
    const showEvent = idle && g.eventPending !== null;
    actives.btnAcEventA = showEvent;
    actives.btnAcEventB = showEvent;
    enabled.btnAcEventA = showEvent;
    enabled.btnAcEventB = showEvent;
    /** 手牌類型（天時／地利／人和），新版頁面畫類型圖示用；不是版面節點文字 */
    const cardKinds: Record<string, string> = {};
    for (let i = 0; i < YINGCHUAN_HAND_LIMIT; i++) {
        const card = g.handCards[i];
        actives[`btnAcCard${i}`] = !showEvent && card !== undefined;
        texts[`acCardLabel${i}`] = card ? cardText(lookup, card, vm.pickedCards.indexOf(i) >= 0) : '';
        cardKinds[`acCardKind${i}`] = card?.category ?? '';
        enabled[`btnAcCard${i}`] = idle && card !== undefined && (g.debatePending || g.pendingCard !== null);
    }
    const showDebate = idle && g.debatePending && !showEvent;
    actives.btnAcDebate = showDebate;
    actives.btnAcSkip = showDebate;
    enabled.btnAcDebate = showDebate && need > 0 && vm.pickedCards.length === need;
    enabled.btnAcSkip = showDebate && g.handCards.length === 0;
    actives.btnAcDecline = idle && g.pendingCard !== null && !showEvent;
    enabled.btnAcDecline = idle && g.pendingCard !== null;

    // 季事件（打斷點）：沒有彈窗宿主時，借用潁川事件的 A／B 按鈕做二選一；有彈窗宿主就只讓彈窗顯示，避免同一則事件出現兩次
    const seasonDef = s.pendingInterrupt === 'SEASON_EVENT' && !vm.interruptHosted && !vm.eventPageHosted
        ? (ACADEMY_GROWTH_RULES.seasonEvent.pool.find((e) => e.id === s.seasonEventPending) ?? chainSegmentAsSeasonDef(s.seasonEventPending) ?? undefined)
        : undefined;
    // 校內事件（PROG-2-11179）：同樣借用 A／B 二選一；標題與選項取事件表 zh-TW，說明放在修業紀錄區
    // 賭一把（二選一）：A＝安全選項，B＝賭一把；標題與台詞取事件語系鍵，說明放修業紀錄區
    // 事件排隊：結算面板未關閉（settling）前不開校內／賭一把事件，確認結算後（interrupt／idle）才出現，避免蓋住修習結算
    const eventQueueOpen = vm.mode !== 'settling';
    const gambleDef = eventQueueOpen && s.pendingInterrupt === 'GAMBLE_EVENT' ? listGambleEvents().find((e) => e.id === s.gambleEventPending) : undefined;
    const schoolDef = eventQueueOpen && !vm.eventPageHosted && s.pendingInterrupt === 'SCHOOL_EVENT'
        ? ACADEMY_SCHOOL_EVENTS.find((e) => e.id === s.schoolEventPending)
        : undefined;
    const schoolOptions = schoolDef?.options.filter((o) => s.interruptOptions.indexOf(o.id) >= 0) ?? [];
    if (gambleDef) {
        texts.acGimmickTitle = academyTextOf(lookup, gambleDef.titleKey);
        const fxOf = (e: GambleEffects): string => gambleEffectText(lookup, e);
        const g = gambleDef.gamble;
        texts.acEventALabel = `${academyTextOf(lookup, gambleDef.safe.labelKey)}（${fxOf(gambleDef.safe.effects)}）`;
        texts.acEventBLabel = `${academyTextOf(lookup, g.labelKey)}（${g.bigSuccessPercent}% ${fxOf(g.bigSuccess.effects)}／否則 ${fxOf(g.failure.effects)}）`;
        texts.acSessLog = academyTextOf(lookup, gambleDef.lineKey);
    } else if (schoolDef) {
        texts.acGimmickTitle = zhTwText(schoolDef.title);
        texts.acEventALabel = zhTwText(schoolOptions[0]?.label ?? {});
        texts.acEventBLabel = zhTwText(schoolOptions[1]?.label ?? {});
        texts.acEventCLabel = zhTwText(schoolOptions[2]?.label ?? {});
        texts.acSessLog = `${academyTextOf(lookup, SCHOOL_EVENT_HINT_KEY)}\n${zhTwText(schoolDef.description)}`;
    } else if (seasonDef) {
        texts.acGimmickTitle = seasonEventText(lookup, seasonDef.id, 'title');
        texts.acEventALabel = seasonEventText(lookup, seasonDef.id, 'a');
        texts.acEventBLabel = seasonEventText(lookup, seasonDef.id, 'b');
    }
    if (seasonDef || schoolDef || gambleDef) {
        actives.acGimmickBox = true;
        actives.acInterruptBox = false;
        actives.btnAcEventA = true;
        actives.btnAcEventB = true;
        enabled.btnAcEventA = true;
        enabled.btnAcEventB = true;
        for (let i = 0; i < YINGCHUAN_HAND_LIMIT; i++) actives[`btnAcCard${i}`] = false;
        actives.btnAcDebate = false;
        actives.btnAcSkip = false;
        actives.btnAcDecline = false;
    }
    // 校內事件三選項：舊鈕多一顆 C（第 3 個選項）；兩選項與其他事件不出現
    const eventC = schoolOptions.length >= 3;
    actives.btnAcEventC = eventC;
    enabled.btnAcEventC = eventC;
    // 期中進度條（flowwire 接 #3891）：目標回合（讀 academy-growth-rules.json）之前常駐；過了期中再留兩回合顯示結果才收起（code review 8 L7、9 #6）
    const midterm = buildAcademyMidtermProgressModel({ stats: s.stats, currentTurn: turnShown, turnTotalHistory: s.turnTotalHistory, midtermMissed: s.midtermMissed });
    const midtermBar = academyMidtermProgressView(midterm, lookup);
    Object.assign(texts, midtermBar.texts);
    actives.midtermBarRoot = vm.mode !== 'graduated' && isAcademyMidtermBarVisible(turnShown, midterm.goalTurn);
    fills.midtermBarFill = midtermBar.fill.ratio;
    // 心情提示條（flowwire 接 #3873）：可操作回合且心情落在低落分段才顯示
    const moodHint = academyMoodHintView(buildAcademyMoodHintModel(s), lookup);
    Object.assign(texts, moodHint.texts);
    actives.moodHintBar = idle && moodHint.actives.moodHintBar === true;
    // 食堂：可操作回合顯示本回合推薦菜，點了套用小回復；吃過的回合鈕變灰並改顯示「已用餐」
    const pageTexts: Record<string, string> = {};
    const dish = vm.mode === 'graduated' || s.graduated ? null : canteenDishOfTurn(s);
    if (dish) {
        const eaten = canteenEaten(s);
        texts.acCanteenLabel = eaten
            ? t('canteen.eaten', academyTextOf(lookup, dish.nameKey))
            : t(dish.effect.stat === 'energy' ? 'canteen.offer_energy' : 'canteen.offer_mood', academyTextOf(lookup, dish.nameKey), dish.effect.amount);
        enabled.btnAcCanteen = idle && !eaten;
        // 新修業頁入口鈕分段資料：標題、菜名、效果各自一欄（吃過後第二行改「已用餐：菜名」，沒有效果欄）
        const dishName = academyTextOf(lookup, dish.nameKey);
        pageTexts.acCanteenShort = t('canteen.short');
        pageTexts.acCanteenName = eaten ? t('canteen.eaten', dishName) : dishName;
        pageTexts.acCanteenEffect = eaten ? '' : t(dish.effect.stat === 'energy' ? 'canteen.effect_energy' : 'canteen.effect_mood', dish.effect.amount);
    }
    actives.btnAcCanteen = dish !== null;
    // 學識點帳本：入口鈕常駐，面板由 ledgerOpen 控制
    texts.acLedgerLabel = t('sess.ledger_open');
    texts.acLedgerCloseLabel = t('sess.ledger_close');
    actives.btnAcLedger = true;
    enabled.btnAcLedger = true;
    const ledgerOpen = vm.ledgerOpen === true;
    actives.acLedgerBox = ledgerOpen;
    actives.btnAcLedgerClose = ledgerOpen;
    enabled.btnAcLedgerClose = ledgerOpen;
    if (ledgerOpen) Object.assign(texts, ledgerTexts(lookup, s, turnShown));
    // 外出／療養選單（outingwire）：入口鈕在可操作回合常駐，選單內容沿用 AcademyOutingMenuView；收起時整塊隱藏
    texts.acOutingLabel = academyTextOf(lookup, 'ui.academy.outingmenu.title');
    actives.btnAcOuting = idle;
    enabled.btnAcOuting = idle && !blockedByGimmick;
    const outingMenu = academyOutingMenuView(buildAcademyOutingMenuModel(s, { tutorBondUnlocked: isTutorBondUnlocked(s, academyTutorBonds(s)) }), lookup);
    Object.assign(texts, outingMenu.texts);
    Object.assign(actives, outingMenu.actives);
    Object.assign(enabled, outingMenu.enabled);
    actives.acOutingMenuRoot = idle && vm.outingOpen === true;
    // 夏訓方針選擇（flowwire 接 #3890）：四方針與能不能開始沿用元件判定；開著時才填內容
    const summerSelectOpen = idle && vm.summerSelectOpen === true;
    actives.acSummerSelectRoot = summerSelectOpen;
    if (summerSelectOpen) {
        const select = academySummerCampSelectView(academySummerSelectModel(s), lookup);
        Object.assign(texts, select.texts);
        Object.assign(actives, select.actives);
        Object.assign(enabled, select.enabled);
    }
    // 學識點商店（flowwire 接 #3871）：入口鈕常駐；學習／升級鈕沿用商店元件判定（買得起才可按），購買由控制器 tapShop 執行
    texts.acShopLabel = academyTextOf(lookup, 'ui.academy.shop.title');
    actives.btnAcShop = vm.mode !== 'graduated';
    enabled.btnAcShop = idle;
    const shop = idle ? vm.shop ?? null : null;
    actives.acShopRoot = shop !== null;
    if (shop) {
        const shopView = academyKnowledgeShopView(academyShopViewModel(s, shop.tab, shop.page, shop.ownedIds), lookup, vm.tacticName);
        Object.assign(texts, shopView.texts);
        Object.assign(actives, shopView.actives);
        Object.assign(enabled, shopView.enabled);
    }
    // 女神祈禱結果面板
    const prayer = vm.prayer ?? null;
    actives.acPrayerBox = prayer !== null;
    actives.btnAcPrayerOk = prayer !== null;
    enabled.btnAcPrayerOk = prayer !== null;
    texts.acPrayerOkLabel = t('settle.confirm');
    if (prayer) Object.assign(texts, prayerTexts(lookup, prayer.view, prayer.plan));
    // 阿米導覽（PROG-2-11350）：只在可操作的回合顯示；步驟文字走 academy.guide.* 語系鍵，缺語系退回資料檔的繁中
    const guide = idle ? vm.guideStep ?? null : null;
    actives.acGuideBox = guide !== null;
    // 阿米頭像章：導覽框左側圓章，裡面是引導官名字（沒有立繪素材前先用名字章，PROG-2-11865）
    actives.acGuideFace = guide !== null;
    texts.acGuideFaceName = guide ? hideUnmetAmi(guide.speaker) : '';
    actives.btnAcGuideOk = guide !== null;
    actives.btnAcGuideSkip = guide !== null;
    enabled.btnAcGuideOk = guide !== null;
    enabled.btnAcGuideSkip = guide !== null;
    texts.acGuideTitle = guide ? t('guide.title', hideUnmetAmi(guide.speaker), guideTextOf(lookup, guide.titleKey, guide.zhTW.title)) : '';
    texts.acGuideBody = guide ? hideUnmetAmi(guideTextOf(lookup, guide.bodyKey, guide.zhTW.body)) : '';
    texts.acGuideOkLabel = t('guide.ok');
    // 重看導覽入口（PROG-2-11867）：可操作回合且導覽框沒開時顯示，點了把導覽與新手高亮清回開頭
    texts.acGuideReplayLabel = t('guide.replay');
    actives.btnAcGuideReplay = idle && guide === null;
    enabled.btnAcGuideReplay = idle && guide === null;
    texts.acGuideSkipLabel = t(vm.guideSkipAsk ? 'guide.skipConfirm' : 'guide.skip');
    // 羊皮紙主畫面新增欄位（學子面板、五維標題、引導官名、回合進度條；PROG-2-11370）
    const home = academyHomeView({
        snapshot: s, childName: vm.childName, academyId: s.academyId, turnShown, mode: vm.mode,
        moodLabels: Object.fromEntries(['EXCELLENT', 'GOOD', 'NORMAL', 'LOW'].map((id) => [id, t(`sess.mood.${id}`)])),
    }, lookup);
    const panelOpen = guide !== null || !!vm.ledgerOpen || !!vm.outingOpen || !!vm.summerSelectOpen || !!vm.shop || prayer !== null;
    const highlight = idle && !panelOpen ? vm.highlightId ?? null : null;
    // 阿米提示語（review20 新 2）：放獨立小氣泡，不再借用通知列，訓練結果通知出現也不會蓋掉；語系缺鍵（查回原鍵）不顯示
    const hint = highlight && vm.highlightHintKey ? lookup(vm.highlightHintKey) : '';
    const hintShown = !!hint && hint !== vm.highlightHintKey;
    actives.acHintBubble = hintShown;
    texts.acHintText = hintShown ? hint : '';
    const merged: Record<string, string> = { ...texts, ...home.texts };
    // 疲勞（AcademyFatigue）：主畫面會覆寫精力行，所以合併後再接上；連續訓練 1 回合以上才顯示
    const fatigueText = academyFatigueText(lookup, s.academyFatigue);
    if (fatigueText && merged.acSessEnergy !== undefined) merged.acSessEnergy += `　${fatigueText}`;
    return { texts: merged, actives, enabled, fills: { ...fills, ...home.fills }, highlight, pageTexts: { ...pageTexts, ...cardKinds } };
}

/** 夏訓方針選擇的資料（回合、精力、進行中／已完成狀態都讀快照） */
export function academySummerSelectModel(s: Readonly<AcademyStateSnapshot>): AcademySummerCampSelectModel {
    return buildAcademySummerCampSelectModel({ turn: s.currentTurn, energy: s.energy, state: readSummerCampState(s.summerCamp) });
}

/**
 * 學識點商店的輸入：帳本讀 knowledgeLedger；戰法候選＝師承提示候選在前，再接戰法檔位表（同結業商店），沒有檔位的不列。
 * 本季已買次數與花費目前沒有存檔欄位，先帶 0（購買邏輯接線時一起補）。
 */
export function academyShopViewModel(s: Readonly<AcademyStateSnapshot>, tab: KnowledgeShopTab, page: number, ownedIds: readonly string[] = []): KnowledgeShopViewModel {
    const tiers = ACADEMY_TACTIC_TIER_TABLE.tiers;
    const hintCounts = s.academyHintCounts ?? {};
    const ids = Array.from(new Set([...(s.academyHintCandidates ?? []), ...Object.keys(tiers)])).filter((id) => tiers[id] !== undefined);
    return {
        tab,
        page,
        ledger: readSnapshotKnowledgeLedger(s),
        facilityLevel: s.facilityLevel ?? 0,
        tactics: ids.map((id) => ({ id, tier: tiers[id], hintLevel: hintLevelFor(hintCounts, id) })),
        learnedIds: s.learnedTactics ?? [],
        ownedIds,
        secretIds: ACADEMY_TACTIC_TIER_TABLE.secretTacticIds,
        purchasesThisSeason: 0,
        turn: s.currentTurn,
        // 速學／敏學：折學費（買完由控制器寫回，換季點數歸零）
        quickLearn: s.quickLearn,
    };
}

/** 學識點帳本面板文字（資料來自 knowledgeLedger；本學年入帳區間由學年長度常數推得） */
function ledgerTexts(lookup: AcademyFlowTextLookup, s: Readonly<AcademyStateSnapshot>, turnShown: number): Record<string, string> {
    const year = academyYearOf(turnShown);
    const view = buildKnowledgeLedgerView(readSnapshotKnowledgeLedger(s), {
        yearTurnRange: { fromTurn: (year - 1) * ACADEMY_YEAR_TURNS + 1, toTurn: year * ACADEMY_YEAR_TURNS },
        facilityLevel: s.facilityLevel ?? 0,
    });
    const row = (labelKey: string, amount: number): string => academyTextOf(lookup, `${K}sess.ledger_row`, academyTextOf(lookup, labelKey), amount);
    // 有回合資訊的明細寫「第 N 回合」，看得出每回合加了哪些點數（學識帳本）
    const recent = view.recent.map((r) => r.turn !== undefined
        ? academyTextOf(lookup, `${K}sess.ledger_turn_row`, r.turn, academyTextOf(lookup, r.kindKey), academyTextOf(lookup, r.categoryKey), r.amount, r.balanceAfter)
        : academyTextOf(lookup, `${K}sess.ledger_recent_row`,
            academyTextOf(lookup, r.kindKey), academyTextOf(lookup, r.categoryKey), r.amount, r.balanceAfter));
    const next = view.nextFacility;
    return {
        acLedgerTitle: academyTextOf(lookup, view.titleKey),
        acLedgerBalance: academyTextOf(lookup, view.balanceKey, view.balance),
        acLedgerIncome: `${academyTextOf(lookup, view.incomeSectionKey)}\n${view.income.map((r) => row(r.labelKey, r.amount)).join('　')}`,
        acLedgerSpend: `${academyTextOf(lookup, view.spendSectionKey)}\n${view.spend.map((r) => row(r.labelKey, r.amount)).join('　')}`,
        acLedgerRecent: `${academyTextOf(lookup, view.recentSectionKey)}\n${recent.length > 0 ? recent.join('\n') : academyTextOf(lookup, `${K}sess.ledger_none`)}`,
        acLedgerNext: next ? `${academyTextOf(lookup, next.needKey, next.price)}　${academyTextOf(lookup, next.statusKey, next.shortBy)}` : '',
    };
}

/** 女神祈禱結果面板文字：標題、摘要、五維入帳、溢出與夾限、結業年最後衝刺 */
function prayerTexts(lookup: AcademyFlowTextLookup, view: AcademyGoddessPrayerView, plan: PrayerFxPlan): Record<string, string> {
    const lines: string[] = [
        academyTextOf(lookup, `${K}sess.prayer_summary`, view.year, academyTextOf(lookup, view.mainStatLabelKey), view.totalGain),
        view.settleRows.map((r) => academyTextOf(lookup, `${K}sess.prayer_stat_row`, academyTextOf(lookup, r.labelKey), r.before, r.after)).join('　'),
    ];
    if (view.overflowPoints > 0) lines.push(academyTextOf(lookup, `${K}sess.prayer_overflow`, view.overflowPoints));
    if (view.clippedTotal > 0) lines.push(academyTextOf(lookup, `${K}sess.prayer_clipped`, view.clippedTotal));
    if (plan.sprint) lines.push(academyTextOf(lookup, `${K}sess.prayer_final`, plan.sprint.trainCount, plan.sprint.ringCircles));
    return { acPrayerTitle: academyTextOf(lookup, view.titleKey), acPrayerBody: lines.join('\n') };
}

/** 導覽文字：語系有就用語系，沒有退回導覽資料檔的繁中 */
export function guideTextOf(lookup: AcademyFlowTextLookup, key: string, fallback: string): string {
    const localized = lookup(key);
    return localized === key ? fallback : localized;
}
