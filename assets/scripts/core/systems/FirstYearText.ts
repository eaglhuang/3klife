// @spec-source → 總PM 12/27 第一年文字定稿：只改第一年
/**
 * FirstYearText — 每年共用的翻譯鍵在第一年新流程改指另一把鍵（主翻譯表不動）。
 * 舊存檔、第二年起照原鍵。I18nSystem 查字前先過這裡。
 */
import { isFirstYearLineSkipActive } from './FirstYearLineSkip';

/** 原鍵 → [第一年的鍵, 中文後備] */
export const FIRST_YEAR_KEY_ALIASES: Readonly<Record<string, readonly [string, string]>> = {
    'life.scene.mkt_guild': ['life.scene.mkt_guild_first_year', '公會'],
    'life.throw.zone.gld': ['life.throw.zone.gld_first_year', '公會'],
    'life.resident.npc_10.role': ['life.resident.npc_10.role_first_year', '公會管事'],
    'life.scene_line.mkt_guild.2': ['life.scene_line.mkt_guild.2_first_year', '公會的規矩要守，大家才好做生意。'],
    'life.routine.place.mkt_guild': ['life.routine.place.mkt_guild_first_year', '在公會打聽消息'],
    'life.street_shop.mkt_guild': ['life.street_shop.mkt_guild_first_year', '這陣子沒有雜差'],
    'ui.general.ux.friend_acquaint': ['ui.general.ux.friend_acquaint_first_year', '熟人'],
};

/** 不分年份、只看是不是新流程存檔的換鍵 */
const REWORK_KEY_ALIASES: Readonly<Record<string, readonly [string, string]>> = {
    'ui.academy.flow.enroll.ami_hint': ['ui.academy.flow.enroll.ami_hint_youth', '阿米：選好少年和教官，按「入學」就能開始。每回合訓練或休息，36 回合後結業。'],
};

/** 不分年份、一律換鍵（主翻譯檔不動）：原鍵 → [新鍵（原鍵加 _v2）, 中文後備]；譯文在 i18n-requests/PROG-wording-1229b*.json */
export const ALWAYS_KEY_ALIASES: Readonly<Record<string, readonly [string, string]>> = {
    'ui.ceremony.crowd_oath_congrats.1': ['ui.ceremony.crowd_oath_congrats.1_v2', '恭喜{1}！{0}是你的{2}，今天這碗湯一定要喝完！'],
    'ui.academy.flow.season.SE_AUTUMN_KITE.a': ['ui.academy.flow.season.SE_AUTUMN_KITE.a_v2', '拚一把放高風箏（六成衝天，四成斷線）'],
    'ui.academy.season_event.SE_AUTUMN_KITE.opt_1': ['ui.academy.season_event.SE_AUTUMN_KITE.opt_1_v2', '拚一把放高風箏（六成衝天，四成斷線）'],
    'ui.academy.flow.season.SE_AUTUMN_HARVEST_DUTY.a': ['ui.academy.flow.season.SE_AUTUMN_HARVEST_DUTY.a_v2', '拚一把扛下全部麻袋（七成變壯，三成閃到腰）'],
    'ui.academy.season_event.SE_AUTUMN_HARVEST_DUTY.opt_1': ['ui.academy.season_event.SE_AUTUMN_HARVEST_DUTY.opt_1_v2', '拚一把扛下全部麻袋（七成變壯，三成閃到腰）'],
    'ui.academy.flow.season.SE_AUTUMN_CRAB_FEAST.a': ['ui.academy.flow.season.SE_AUTUMN_CRAB_FEAST.a_v2', '拚一把搶最大隻螃蟹（五成到手，五成被夾）'],
    'ui.academy.season_event.SE_AUTUMN_CRAB_FEAST.opt_1': ['ui.academy.season_event.SE_AUTUMN_CRAB_FEAST.opt_1_v2', '拚一把搶最大隻螃蟹（五成到手，五成被夾）'],
    'ui.academy.flow.season.SE_WINTER_SNOW_SHOVEL.a': ['ui.academy.flow.season.SE_WINTER_SNOW_SHOVEL.a_v2', '拚一把包下整條街的雪（六成大力士，四成累趴）'],
    'ui.academy.season_event.SE_WINTER_SNOW_SHOVEL.opt_1': ['ui.academy.season_event.SE_WINTER_SNOW_SHOVEL.opt_1_v2', '拚一把包下整條街的雪（六成大力士，四成累趴）'],
    'ui.academy.flow.season.SE_WINTER_FROZEN_INK.a': ['ui.academy.flow.season.SE_WINTER_FROZEN_INK.a_v2', '拚一把用冰碴磨墨寫大字（五成神來之筆，五成滿手墨）'],
    'ui.academy.season_event.SE_WINTER_FROZEN_INK.opt_1': ['ui.academy.season_event.SE_WINTER_FROZEN_INK.opt_1_v2', '拚一把用冰碴磨墨寫大字（五成神來之筆，五成滿手墨）'],
    'ui.academy.flow.season.SE_WINTER_ICE_SLIDE.a': ['ui.academy.flow.season.SE_WINTER_ICE_SLIDE.a_v2', '拚一把表演溜冰絕活（六成全場喝采，四成摔進冰窟）'],
    'ui.academy.season_event.SE_WINTER_ICE_SLIDE.opt_1': ['ui.academy.season_event.SE_WINTER_ICE_SLIDE.opt_1_v2', '拚一把表演溜冰絕活（六成全場喝采，四成摔進冰窟）'],
    'ui.academy.flow.season.SE_GAMBLE_DICE_SUPPER.title': ['ui.academy.flow.season.SE_GAMBLE_DICE_SUPPER.title_v2', '同學約你比腕力，贏的有宵夜'],
    'ui.academy.season_event.SE_GAMBLE_DICE_SUPPER.title': ['ui.academy.season_event.SE_GAMBLE_DICE_SUPPER.title_v2', '同學約你比腕力，贏的有宵夜'],
    'ui.academy.flow.season.SE_GAMBLE_DICE_SUPPER.a': ['ui.academy.flow.season.SE_GAMBLE_DICE_SUPPER.a_v2', '跟他比！（五成吃到撐，五成餓肚子）'],
    'ui.academy.season_event.SE_GAMBLE_DICE_SUPPER.opt_1': ['ui.academy.season_event.SE_GAMBLE_DICE_SUPPER.opt_1_v2', '跟他比！（五成吃到撐，五成餓肚子）'],
    'ui.academy.event.desc.SE_GAMBLE_DICE_SUPPER': ['ui.academy.event.desc.SE_GAMBLE_DICE_SUPPER_v2', '同學捲起袖子，笑嘻嘻地說：比一場腕力，贏的人先吃宵夜。'],
    'ui.academy.flow.season.SE_GAMBLE_CRICKET_BET.title': ['ui.academy.flow.season.SE_GAMBLE_CRICKET_BET.title_v2', '同學的蟋蟀要出賽，拉你助陣'],
    'ui.academy.season_event.SE_GAMBLE_CRICKET_BET.title': ['ui.academy.season_event.SE_GAMBLE_CRICKET_BET.title_v2', '同學的蟋蟀要出賽，拉你助陣'],
    'ui.academy.flow.season.SE_GAMBLE_CRICKET_BET.a': ['ui.academy.flow.season.SE_GAMBLE_CRICKET_BET.a_v2', '幫牠加油！（四成大獲全勝，六成白喊一場）'],
    'ui.academy.season_event.SE_GAMBLE_CRICKET_BET.opt_1': ['ui.academy.season_event.SE_GAMBLE_CRICKET_BET.opt_1_v2', '幫牠加油！（四成大獲全勝，六成白喊一場）'],
    'ui.academy.flow.season.SE_GAMBLE_CRICKET_BET.b': ['ui.academy.flow.season.SE_GAMBLE_CRICKET_BET.b_v2', '當公正裁判，誰也不幫'],
    'ui.academy.season_event.SE_GAMBLE_CRICKET_BET.opt_2': ['ui.academy.season_event.SE_GAMBLE_CRICKET_BET.opt_2_v2', '當公正裁判，誰也不幫'],
    'ui.academy.event.desc.SE_GAMBLE_CRICKET_BET': ['ui.academy.event.desc.SE_GAMBLE_CRICKET_BET_v2', '同學捧著一只小竹籠，說他的蟋蟀昨晚贏了三場，今天要拉你一起助陣。'],
};

export function firstYearAlias(key: string): readonly [string, string] | null {
    const always = ALWAYS_KEY_ALIASES[key];
    if (always) return always;
    const alias = FIRST_YEAR_KEY_ALIASES[key];
    if (alias && isFirstYearLineSkipActive()) return alias;
    // 學府第二年春才開：新流程存檔那時送進去的仍是少年伙伴
    const early = REWORK_KEY_ALIASES[key];
    return early && isReworkSaveActive() ? early : null;
}

/** 第一年新流程存檔的歲末典禮：可能在跨年後才播，所以看典禮年份，不看現在是第幾年 */
let reworkSaveSource: (() => boolean) | null = null;
export function setFirstYearSaveSource(source: (() => boolean) | null): void { reworkSaveSource = source; }
export function isReworkSaveActive(): boolean { return reworkSaveSource?.() === true; }

/** 第一年典禮改用的鍵與定稿字（使用者核准句） */
export const FIRST_YEAR_CEREMONY_TEXT = {
    roast: ['ui.ceremony.roast.first_year', '評審團揉了揉眼睛：「今年先坐台下鼓掌。別急，台階我已經幫你擦好了，明年上來踩！」'],
    hintOut: ['ui.ceremony.act3.hint.out_first_year', '第 {0} 年冠軍賞將提升到 {1} 銀兩＋{2} 靈玉，多交朋友、多練本事，明年再來衝榜！'],
    crowdWin3: ['ui.ceremony.crowd.win.3_first_year', '{0}先預約明年的慶功宴，烤雞誰請客？'],
} as const;

/** 第一年典禮回定稿字（缺譯文用中文後備），其他回原鍵的字 */
export function ceremonyText(
    year: number | undefined, line: keyof typeof FIRST_YEAR_CEREMONY_TEXT, originalKey: string,
    t: (key: string, ...args: string[]) => string, ...args: string[]
): string {
    if (year !== 1 || !isReworkSaveActive()) return t(originalKey, ...args);
    const [key, zh] = FIRST_YEAR_CEREMONY_TEXT[line];
    const text = t(key, ...args);
    return text === key ? args.reduce((out, arg, i) => out.split(`{${i}}`).join(arg), zh as string) : text;
}
