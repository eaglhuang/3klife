// @spec-source → 戰報單位名走 i18n（兵種 battle.troop.*、虎符部隊 battle.tally_unit.*、增益規則 battle.tile_buff.rule.*）
/**
 * BattleLogLabel.ts — 戰報裡的單位名與增益規則名（純邏輯，不依賴 services）。
 *
 * 單位名：兵種預設名或空白 → 兵種譯名；虎符部隊名 → 名稱表譯名；其他（武將名等）原樣。
 * 呼叫端注入 tr（BattleUIBridge 傳 hlTranslate），鍵缺譯時退回繁中預設字串。
 */
import { TroopType } from '../../core/config/Constants';
import { identityTranslate, type BattleLabelTranslate } from './BattleDamageSourceLabel';
import { troopFallbackName, troopLabelKey } from './TroopLabel';

/** 虎符部隊的繁中名 → i18n 鍵（涵蓋 TigerTallySpecTactics 與兵種卡目錄的部隊名） */
export const TALLY_UNIT_NAME_KEYS: Readonly<Record<string, string>> = {
  '白馬義從': 'battle.tally_unit.bai_ma_yi_cong',
  '陷陣營': 'battle.tally_unit.xian_zhen_ying',
  '曹魏虎豹騎': 'battle.tally_unit.cao_wei_hu_bao_qi',
  '丹陽精兵': 'battle.tally_unit.dan_yang_jing_bing',
  '西涼鐵騎': 'battle.tally_unit.xi_liang_tie_qi',
  '無當飛軍': 'battle.tally_unit.wu_dang_fei_jun',
  '常山女騎': 'battle.tally_unit.chang_shan_nu_qi',
  '藤甲兵': 'battle.tally_unit.teng_jia_bing',
  '先登死士': 'battle.tally_unit.xian_deng_si_shi',
  '解煩軍': 'battle.tally_unit.jie_fan_jun',
  '大喬親衛': 'battle.tally_unit.da_qiao_qin_wei',
  '吳國水師': 'battle.tally_unit.wu_guo_shui_shi',
  '都督禁衛': 'battle.tally_unit.du_du_jin_wei',
  '錦帆游擊兵': 'battle.tally_unit.jin_fan_you_ji',
  '白耳兵': 'battle.tally_unit.bai_er_bing',
  '元戎弩兵': 'battle.tally_unit.yuan_rong_nu_bing',
  '南蠻象兵': 'battle.tally_unit.nan_man_xiang_bing',
  '常山龍騎': 'battle.tally_unit.chang_shan_long_qi',
  '都督精弩': 'battle.tally_unit.du_du_jing_nu',
  '忠義鐵衛': 'battle.tally_unit.zhong_yi_tie_wei',
  '雷霆暴隊': 'battle.tally_unit.lei_ting_bao_dui',
  '神射帥營': 'battle.tally_unit.shen_she_shuai_ying',
  '虎威神騎': 'battle.tally_unit.hu_wei_shen_qi',
  '天算禁軍': 'battle.tally_unit.tian_suan_jin_jun',
  '虎衛禁軍': 'battle.tally_unit.hu_wei_jin_jun',
  '鐵戟死士': 'battle.tally_unit.tie_ji_si_shi',
  '逍遙精騎': 'battle.tally_unit.xiao_yao_jing_qi',
  '并州狼騎': 'battle.tally_unit.bing_zhou_lang_qi',
  '鳳雛軍': 'battle.tally_unit.feng_chu_jun',
  '鬼謀營': 'battle.tally_unit.gui_mou_ying',
  '冥影衛': 'battle.tally_unit.ming_ying_wei',
  '巾幗軍': 'battle.tally_unit.jin_guo_jun',
  '烈火騎': 'battle.tally_unit.lie_huo_qi',
  '機關營': 'battle.tally_unit.ji_guan_ying',
  '南蠻勇士': 'battle.tally_unit.nan_man_yong_shi',
  '南蠻豹騎': 'battle.tally_unit.nan_man_bao_qi',
  '大戟士': 'battle.tally_unit.da_ji_shi',
  '連弩手': 'battle.tally_unit.lian_nu_shou',
  '虎豹騎': 'battle.tally_unit.hu_bao_qi',
};

/** 虎符卡／部署卡上的部隊名（如「虎豹騎」）：有譯名鍵走譯文，沒有就原樣回傳 */
export function tallyUnitDisplayName(name: string, tr: BattleLabelTranslate = identityTranslate): string {
  const key = TALLY_UNIT_NAME_KEYS[name];
  return key ? tr(key, name) : name;
}

/** 戰報單位名：兵種原名、空白或虎符部隊名都走譯文；其餘（武將名）原樣回傳 */
export function battleUnitLabel(type: TroopType, rawName: string | undefined, tr: BattleLabelTranslate = identityTranslate): string {
  const name = (rawName ?? '').trim();
  if (name === '' || name === troopFallbackName(type)) return tr(troopLabelKey(type), troopFallbackName(type));
  const key = TALLY_UNIT_NAME_KEYS[name];
  return key ? tr(key, name) : name;
}

/**
 * 武將名譯文：走既有武將名多語資料 life.find.name.<id 去掉連字號>（如 lu-bu → lubu）。
 * 鍵缺或未收錄時原樣回傳武將原名。
 */
export function battleGeneralDisplayName(generalId: string | undefined, rawName: string, tr: BattleLabelTranslate = identityTranslate): string {
  const id = (generalId ?? '').replace(/-/g, '');
  if (id === '') return rawName;
  const key = `life.find.name.${id}`;
  const translated = tr(key, key);
  if (translated !== key) return translated;
  // 無譯名：原名缺、或呼叫端把 id 當原名傳入時，改回 id_unknown 譯文（不回傳 id）
  const name = (rawName ?? '').trim();
  const nameMissing = name === '' || name === generalId || name.replace(/-/g, '') === id;
  if (!nameMissing) return rawName;
  return tr('ui.general.ux.id_unknown', '未知');
}

const TILE_BUFF_RULE: Readonly<Record<string, readonly [string, string]>> = {
  attack_mul: ['battle.tile_buff.rule.attack_mul', '攻擊 x {0}'],
  hp_mul: ['battle.tile_buff.rule.hp_mul', '生命 x {0}'],
  attack_div: ['battle.tile_buff.rule.attack_div', '攻擊 / {0}'],
  hp_div: ['battle.tile_buff.rule.hp_div', '生命 / {0}'],
};

/** 增益／減益規則的戰報字：例如 attack + mul + 3 →「攻擊 x 3」（英文「ATK x 3」） */
export function tileBuffRuleLabel(stat: string, op: string, factor: number, tr: BattleLabelTranslate = identityTranslate): string {
  const rule = TILE_BUFF_RULE[`${stat === 'attack' ? 'attack' : 'hp'}_${op}`];
  if (!rule) return String(factor);
  return tr(rule[0], rule[1], factor);
}

/** 戰場 1 字圖示：攻／命／兵／糧（狀態圖示、地格標記、資源列共用）→ battle.glyph.* 鍵；其他字原樣 */
const GLYPH_KEYS: Readonly<Record<string, string>> = {
  攻: 'battle.glyph.attack',
  命: 'battle.glyph.hp',
  兵: 'battle.glyph.troops',
  糧: 'battle.glyph.food',
  // 頭頂／地格狀態圖示字（STATUS_ICON_DEFS 的 glyph）；攻、命、防 等同字的增減益共用同一鍵
  暈: 'battle.glyph.stun',
  定: 'battle.glyph.rooted',
  控: 'battle.glyph.controlled',
  毒: 'battle.glyph.poison',
  燃: 'battle.glyph.burn',
  弱: 'battle.glyph.weak',
  懼: 'battle.glyph.fear',
  緩: 'battle.glyph.slow',
  封: 'battle.glyph.no_shoot',
  防: 'battle.glyph.defense',
  準: 'battle.glyph.accuracy',
  氣: 'battle.glyph.morale',
  無: 'battle.glyph.invincible',
  盾: 'battle.glyph.shield',
  疾: 'battle.glyph.haste',
  暴: 'battle.glyph.crit',
  義: 'battle.glyph.kin',
  召: 'battle.glyph.summoned',
  反: 'battle.glyph.counter',
};

export function battleGlyphLabel(glyph: string, tr: BattleLabelTranslate = identityTranslate): string {
  const key = GLYPH_KEYS[glyph];
  return key ? tr(key, glyph) : glyph;
}

/** 剋制戰鬥句（TroopCounterScripts 與戰鬥結算的模板句）→ battle.troop_counter.* 鍵；帶數字的句子用正規式取值 */
const TROOP_COUNTER_LINE_KEYS: Readonly<Record<string, string>> = {
  '騎兵衝鋒盾陣——盾兵陣腳大亂！': 'battle.troop_counter.cavalry_shield',
  '盾兵頂矢推進——弓兵箭雨失效！': 'battle.troop_counter.shield_archer',
  '弓兵箭雨覆壓——步兵難以近身！': 'battle.troop_counter.archer_infantry',
  '步兵貼身搏殺——長矛施展不開！': 'battle.troop_counter.infantry_cavalry',
  '【攔截】槍兵舉槍，騎兵被迫停下！': 'battle.troop_counter.pike_intercept',
  '步兵嚴陣以待，騎兵衝鋒被長矛陣擋下！': 'battle.troop_counter.pike_cavalry',
};

const TROOP_COUNTER_TEMPLATES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^【拒馬槍陣】騎兵衝鋒被槍陣擋下，反受 (\d+) 傷害，停滯 (\d+) 回合$/, 'battle.troop_counter.chevaux_stall'],
  [/^【縱深突襲】騎兵衝散弓兵，造成 (\d+) 傷害，弓兵下回合無法射擊$/, 'battle.troop_counter.deep_raid'],
  [/^【高地射程】弓兵居高臨下，造成 (\d+) 傷害$/, 'battle.troop_counter.high_ground'],
];

export function troopCounterLineLabel(line: string, tr: BattleLabelTranslate = identityTranslate): string {
  const direct = TROOP_COUNTER_LINE_KEYS[line];
  if (direct) return tr(direct, line);
  for (const [pattern, key] of TROOP_COUNTER_TEMPLATES) {
    const m = pattern.exec(line);
    if (m) return tr(key, line, ...m.slice(1));
  }
  return line;
}

/** 精力不足、無法發動奧義的戰報句（UltimateScriptLines.ultimateVitalityLowLine）→ battle.log.ultimate_vitality_low（{0}＝武將名） */
const ULTIMATE_VITALITY_LOW_RE = /^(.+) 精力不足，無法發動奧義！$/;

export function vitalityBlockedLineLabel(line: string, tr: BattleLabelTranslate = identityTranslate): string {
  const m = ULTIMATE_VITALITY_LOW_RE.exec(line);
  return m ? tr('battle.log.ultimate_vitality_low', line, m[1]) : line;
}
