// @spec-source → 戰場虎符手牌（PROG-2-0022）、MVP遊戲驗證規格書.md (doc_spec_0045)
/**
 * TallyCardCatalog — 虎符卡片目錄（不依賴 cc）
 *
 * 從 BattleSceneLoader 搬到 core：戰場發牌（battle）與大廳選卡（ui）都要讀同一份目錄，
 * 依 import 邊界只能共用 core / shared。卡片 ID 即 tacticId。
 *
 * Unity 對照：CardDatabase（ScriptableObject），戰鬥場景與選卡場景共用同一個資產。
 */
import { TroopType } from './Constants';
import { getFieldDeployFoodCost, getMilitiaCombatStats } from '../systems/SortieDeploy';
import { resolveTallyTier } from '../systems/TallyCardStyle';
import type {
  BattleSkillTargetMode,
  BattleSkillTiming,
  SkillSourceType,
} from '../../shared/SkillRuntimeContract';
import type { TallyAffinityProfile, TallyCardData } from '../../shared/TallyCardContract';
import type { TigerTallyCard } from '../models/TigerTallyCard';
import { RULED_EXTRA_TALLIES, TIGER_TALLY_SPEC_TACTICS, type TigerTallySpecTactic } from './TigerTallySpecTactics';

const TALLY_CARD_ART_RESOURCE_FALLBACK = 'ui/tiger-tally/card-art/troops';
const TALLY_CARD_ART_RESOURCE_BY_TYPE: Record<TroopType, string> = {
  [TroopType.Cavalry]: 'ui/tiger-tally/card-art/troops_cavalry',
  [TroopType.Infantry]: 'ui/tiger-tally/card-art/troops_infantry',
  [TroopType.Shield]: 'ui/tiger-tally/card-art/troops_shield',
  [TroopType.Archer]: 'ui/tiger-tally/card-art/troops_archer',
  [TroopType.Pikeman]: 'ui/tiger-tally/card-art/troops_pikeman',
  [TroopType.Engineer]: 'ui/tiger-tally/card-art/troops_engineer',
  [TroopType.Medic]: 'ui/tiger-tally/card-art/troops_medic',
  [TroopType.Navy]: 'ui/tiger-tally/card-art/troops_navy',
};

function resolveTallyCardArtResource(type: TroopType): string {
  return TALLY_CARD_ART_RESOURCE_BY_TYPE[type] ?? TALLY_CARD_ART_RESOURCE_FALLBACK;
}

/**
 * 根據兵種資料（troops.json + Constants）建立虎符卡片目錄，key = 卡片 ID（tacticId）。
 * Unity 對照：CardDatabase（ScriptableObject）→ Dictionary<string, CardData>
 */
export function buildTallyCardCatalog(): Map<string, TallyCardData> {
  const slots: Array<{
    type: TroopType;
    name: string;
    sub: string;
    rarity: 'normal' | 'rare' | 'epic' | 'legendary' | 'mythic';
    rarityLabel: string;
    stars: string;
    artResource: string;
    traits: string[];
    traitDetails: Array<{ label: string; detail?: string }>;
    abilities: string[];
    abilityDetails: Array<{ name: string; detail?: string }>;
    source: {
      faction: string;
      origin: string;
      sourceType: string;
      obtainHint: string;
    };
    lore: {
      title: string;
      summary: string;
      body: string;
    };
    desc: string;
    /** TRP-13 虎符適性（選填；未填用預設） */
    affinity?: TallyAffinityProfile;
    tacticMeta: {
      tacticId: string;
      battleSkillId: string;
      sourceType: SkillSourceType;
      targetMode: BattleSkillTargetMode;
      timing: BattleSkillTiming;
    };
  }> = [
    {
      type: TroopType.Cavalry,
      name: '虎豹騎',
      sub: '重騎兵',
      rarity: 'normal',
      rarityLabel: 'R',
      stars: '★',
      artResource: resolveTallyCardArtResource(TroopType.Cavalry),
      traits: ['衝鋒', '剋步兵'],
      traitDetails: [
        { label: '衝鋒', detail: '先手突進時提高第一擊輸出。' },
        { label: '剋步兵', detail: '對步兵陣列有額外壓制效果。' },
      ],
      abilities: ['奔襲突破', '鐵騎威懾'],
      abilityDetails: [
        { name: '奔襲突破', detail: '部署後第一輪若未受阻，可獲得額外位移與傷害。' },
        { name: '鐵騎威懾', detail: '逼近敵前排時降低其陣型穩定度。' },
      ],
      source: {
        faction: '魏',
        origin: '曹魏禁軍系重騎',
        sourceType: '名將遺贈虎符',
        obtainHint: '完成魏系名將戰役或高階戰場掉落。',
      },
      lore: {
        title: '曹魏鐵騎之牙',
        summary: '以高速衝鋒與破陣聞名的魏軍精銳重騎。',
        body: '虎豹騎象徵曹魏對精兵速決的信仰，虎符持有者可在戰場上快速投入最具衝擊力的騎兵集群。',
      },
      desc: '機動性最強的精銳鐵騎，能快速突破敵陣。',
      tacticMeta: {
        tacticId: 'tiger-tally-cavalry-shock',
        battleSkillId: 'tiger-charge',
        sourceType: 'tiger-tally' as SkillSourceType,
        targetMode: 'enemy-single' as BattleSkillTargetMode,
        timing: 'active-cast' as BattleSkillTiming,
      },
    },
    {
      type: TroopType.Infantry,
      name: '陷陣營',
      sub: '重步兵',
      rarity: 'rare',
      rarityLabel: 'SR',
      stars: '★★',
      artResource: resolveTallyCardArtResource(TroopType.Infantry),
      traits: ['盾牆', '韌性'],
      traitDetails: [
        { label: '盾牆', detail: '受擊時優先形成正面減傷陣列。' },
        { label: '韌性', detail: '控制效果抗性 50%。' },
      ],
      abilities: ['堅陣不退', '戰線錨定'],
      abilityDetails: [
        { name: '堅陣不退', detail: '被迫迎擊時仍維持防線與反擊效率。' },
        { name: '戰線錨定', detail: '部署於關鍵地塊時提高整排防守穩定度。' },
      ],
      source: {
        faction: '群雄',
        origin: '高順麾下陷陣營',
        sourceType: '名將遺贈虎符',
        obtainHint: '擊敗對應名將後於軍功結算取得。',
      },
      lore: {
        title: '陷陣之鋒',
        summary: '以紀律與裝備完整度著稱的重步方陣。',
        body: '陷陣營的虎符不靠華麗權柄，而靠戰場紀律與持久壓力取勝，是最標準的高階步兵軍令。',
      },
      desc: '堅若磐石的步兵方陣，擅長穩守要地。',
      tacticMeta: {
        tacticId: 'tiger-tally-infantry-wall',
        battleSkillId: 'shield-wall-slam',
        sourceType: 'tiger-tally' as SkillSourceType,
        targetMode: 'enemy-single' as BattleSkillTargetMode,
        timing: 'active-cast' as BattleSkillTiming,
      },
    },
    {
      type: TroopType.Shield,
      name: '大戟士',
      sub: '防禦盾兵',
      rarity: 'legendary',
      rarityLabel: 'UR',
      stars: '★★★★',
      artResource: resolveTallyCardArtResource(TroopType.Shield),
      traits: ['重甲', '剋弓兵'],
      traitDetails: [
        { label: '重甲', detail: '承受遠程與正面斬擊時傷害更低。' },
        { label: '剋弓兵', detail: '面對遠程單位時能有效逼迫其換位。' },
      ],
      abilities: ['盾陣推進', '拒止火力'],
      abilityDetails: [
        { name: '盾陣推進', detail: '維持盾牆形態前進，壓縮敵方射擊空間。' },
        { name: '拒止火力', detail: '抵近後可顯著削弱弓兵輸出節奏。' },
      ],
      source: {
        faction: '魏',
        origin: '重裝近衛步陣',
        sourceType: '軍政工坊鍛造虎符',
        obtainHint: '透過高階軍備鍛造與資源兌換解鎖。',
      },
      lore: {
        title: '重盾拒馬線',
        summary: '以防守與阻滯為核心的重裝大盾兵。',
        body: '大戟士的虎符適合掌控陣線節奏，讓敵軍在正面推進時付出昂貴代價。',
      },
      desc: '以大盾與重甲著稱的防禦核心。',
      tacticMeta: {
        tacticId: 'tiger-tally-shield-line',
        battleSkillId: 'fortress-line',
        sourceType: 'tiger-tally' as SkillSourceType,
        targetMode: 'line' as BattleSkillTargetMode,
        timing: 'active-cast' as BattleSkillTiming,
      },
    },
    {
      type: TroopType.Archer,
      name: '連弩手',
      sub: '遠程弓兵',
      rarity: 'mythic',
      rarityLabel: 'LR',
      stars: '★★★★★',
      artResource: resolveTallyCardArtResource(TroopType.Archer),
      traits: ['穿透', '遠程'],
      traitDetails: [
        { label: '穿透', detail: '集中火力時可持續削減前排耐久。' },
        { label: '遠程', detail: '能在相對安全距離維持穩定輸出。' },
      ],
      abilities: ['弩陣齊射', '壓制掩護'],
      abilityDetails: [
        { name: '弩陣齊射', detail: '短時間內輸出高密度箭雨，迅速壓低血線。' },
        { name: '壓制掩護', detail: '為前排創造安全推進窗口。' },
      ],
      source: {
        faction: '蜀',
        origin: '改良連弩營',
        sourceType: '戰役獎勵虎符',
        obtainHint: '完成蜀系遠征關卡後於結算獲得。',
      },
      lore: {
        title: '連弩連發令',
        summary: '以連續齊射製造壓制區域的高效率遠程兵。',
        body: '連弩手的虎符象徵精密機械與紀律裝填，是在中後排維持輸出節奏的關鍵軍令。',
      },
      desc: '善用強弩齊射的遠程打擊兵種。',
      tacticMeta: {
        tacticId: 'tiger-tally-archer-volley',
        battleSkillId: 'volley-barrage',
        sourceType: 'tiger-tally' as SkillSourceType,
        targetMode: 'area' as BattleSkillTargetMode,
        timing: 'active-cast' as BattleSkillTiming,
      },
    },
    {
      type: TroopType.Cavalry,
      name: '白馬義從',
      sub: '白馬騎兵',
      rarity: 'epic',
      rarityLabel: 'SSR',
      stars: '★★★',
      artResource: resolveTallyCardArtResource(TroopType.Cavalry),
      traits: ['騎射', '機動'],
      traitDetails: [
        { label: '騎射', detail: '騎兵的機動配上弓兵的射程，可在遠處持續施壓。' },
        { label: '機動', detail: '騎兵移動力再 +1，調度快。' },
      ],
      abilities: ['騎射合一'],
      abilityDetails: [
        { name: '騎射合一', detail: '騎兵移動 +1，攻擊射程提高為弓兵射程（2 格）。戰鬥開始前即生效。' },
      ],
      source: {
        faction: '群雄',
        origin: '公孫瓚麾下白馬義從',
        sourceType: '死亡傳承虎符',
        obtainHint: '公孫瓚死亡結算後取得。',
      },
      lore: {
        title: '白馬映雪',
        summary: '以白馬為陣、騎射並重的幽州精騎。',
        body: '白馬義從的虎符象徵騎射並用的機動戰法，持有者可讓騎兵在遠距離先行壓制。',
      },
      desc: '騎兵的機動加上弓兵的射程，遠近皆能施壓。',
      tacticMeta: {
        tacticId: 'tiger-tally-bai-ma',
        battleSkillId: 'tiger-passive-bai-ma',
        sourceType: 'tiger-tally' as SkillSourceType,
        targetMode: 'self' as BattleSkillTargetMode,
        timing: 'start-of-battle' as BattleSkillTiming,
      },
    },
    {
      type: TroopType.Archer,
      name: '巾幗軍',
      sub: '弩射女兵',
      rarity: 'rare',
      rarityLabel: 'SR',
      stars: '★★',
      artResource: resolveTallyCardArtResource(TroopType.Archer),
      traits: ['連射', '協同'],
      traitDetails: [
        { label: '連射', detail: '弓兵射擊的節奏快，同一目標可被多次命中。' },
        { label: '協同', detail: '主將為男性時，推進到敵陣最後一排火力更密。' },
      ],
      abilities: ['結姻連射'],
      abilityDetails: [
        { name: '結姻連射', detail: '主將為男性時，部隊推進到敵陣最後一排，每次攻擊次數 +1。' },
      ],
      source: {
        faction: '蜀',
        origin: '孫尚香麾下巾幗軍',
        sourceType: '死亡傳承虎符',
        obtainHint: '孫尚香死亡結算後取得。',
      },
      lore: {
        title: '結姻連射',
        summary: '以弓弩與婚盟凝聚的女子親衛。',
        body: '巾幗軍的虎符象徵同盟之義，持有者的弓手與男性主將並肩時，箭矢會更密。',
      },
      desc: '主將為男性時，部隊推進到敵陣最後一排，每次攻擊次數 +1。',
      tacticMeta: {
        tacticId: 'tiger-tally-xiao-ji-fu',
        battleSkillId: 'tiger-passive-jiao-ji',
        sourceType: 'tiger-tally' as SkillSourceType,
        targetMode: 'self' as BattleSkillTargetMode,
        timing: 'on-attack' as BattleSkillTiming,
      },
    },
  ];

  const TROOP_DEFAULTS: Record<string, { hp: number; attack: number; defense: number; moveRange: number }> = {
    cavalry:  { hp: 100, attack: 40, defense: 20, moveRange: 2 },
    infantry: { hp: 120, attack: 35, defense: 25, moveRange: 1 },
    shield:   { hp: 150, attack: 20, defense: 35, moveRange: 1 },
    archer:   { hp:  80, attack: 30, defense: 15, moveRange: 1 },
  };
  const troopData: Record<string, any> = TROOP_DEFAULTS;

  const catalog = new Map(slots.map((s): [string, TallyCardData] => {
    const stats = troopData[s.type as string] || {};
    return [s.tacticMeta.tacticId, {
      unitType:    s.type as string,
      unitName:    s.name,
      unitSub:     s.sub,
      atk:         stats.attack    ?? 0,
      def:         stats.defense   ?? 0,
      hp:          stats.hp        ?? 0,
      spd:         stats.moveRange ?? 1,
      cost:        getFieldDeployFoodCost(s.type),
      rarity:      s.rarity,
      rarityLabel: s.rarityLabel,
      stars:       s.stars,
      artResource: s.artResource,
      traits:      s.traits,
      traitDetails: s.traitDetails,
      abilities:   s.abilities,
      abilityDetails: s.abilityDetails,
      source:      s.source,
      lore:        s.lore,
      tacticId:    s.tacticMeta.tacticId,
      battleSkillId: s.tacticMeta.battleSkillId,
      battleSkillSourceType: s.tacticMeta.sourceType,
      targetMode: s.tacticMeta.targetMode,
      timing: s.tacticMeta.timing,
      desc:        s.desc,
      isDisabled:  false,
      affinity:    s.affinity,
    } as TallyCardData];
  }));

  // 規格表 34 張虎符（PROG-2-1592）：手寫卡沒有的才補上，排在後面，不影響 demo 預設卡組（取前幾張）
  for (const spec of TIGER_TALLY_SPEC_TACTICS) {
    if (catalog.has(spec.tacticId) || SPEC_TALLY_HAND_WRITTEN_ALIAS[spec.tacticId]) continue;
    catalog.set(spec.tacticId, buildSpecTallyCard(spec, troopData));
  }
  // 裁定追加虎符（PROG-2-1617）：規格表外，數值以基礎兵種 ×statMultiplier 推算（暫定）
  for (const extra of RULED_EXTRA_TALLIES) {
    catalog.set(extra.tacticId, buildSpecTallyCard(extra, troopData, extra.statMultiplier));
  }
  return catalog;
}

/** 規格表 id 與既有手寫卡 id 不同、但其實是同一張虎符的對照（避免重複） */
const SPEC_TALLY_HAND_WRITTEN_ALIAS: Readonly<Record<string, string>> = {
  'tiger-tally-bai-ma-yi-cong': 'tiger-tally-bai-ma',
};

/** 規格表「基礎兵種」欄（兵種（虎符）系統.md §特殊兵種列表；機械 = 工兵） */
export const SPEC_TALLY_TROOP_TYPE: Readonly<Record<string, TroopType>> = {
  'tiger-tally-bai-ma-yi-cong': TroopType.Cavalry,
  'tiger-tally-xian-zhen': TroopType.Infantry,
  'tiger-tally-hu-bao': TroopType.Cavalry,
  'tiger-tally-dan-yang': TroopType.Infantry,
  'tiger-tally-tie-qi': TroopType.Cavalry,
  'tiger-tally-wu-dang': TroopType.Archer,
  'tiger-tally-changshan-nu': TroopType.Cavalry,
  'tiger-tally-teng-jia': TroopType.Infantry,
  'tiger-tally-xian-deng': TroopType.Archer,
  'tiger-tally-jie-fan': TroopType.Infantry,
  'tiger-tally-da-qiao': TroopType.Archer,
  'tiger-tally-wu-guo': TroopType.Navy,
  'tiger-tally-du-du': TroopType.Archer,
  'tiger-tally-jin-fan': TroopType.Infantry,
  'tiger-tally-bai-er': TroopType.Shield,
  'tiger-tally-yuan-rong': TroopType.Archer,
  'tiger-tally-nan-man': TroopType.Cavalry,
  'tiger-tally-long-dan': TroopType.Cavalry,
  'tiger-tally-du-du-fu': TroopType.Archer,
  'tiger-tally-zhong-yi-fu': TroopType.Infantry,
  'tiger-tally-dang-yang-fu': TroopType.Cavalry,
  'tiger-tally-lie-gong-fu': TroopType.Archer,
  'tiger-tally-shen-wei-fu': TroopType.Cavalry,
  'tiger-tally-qi-lin-fu': TroopType.Pikeman,
  'tiger-tally-hu-chi-fu': TroopType.Infantry,
  'tiger-tally-e-lai-fu': TroopType.Infantry,
  'tiger-tally-zhi-ti-fu': TroopType.Cavalry,
  'tiger-tally-wu-shuang-fu': TroopType.Cavalry,
  'tiger-tally-lian-huan-fu': TroopType.Archer,
  'tiger-tally-feng-xiao-fu': TroopType.Archer,
  'tiger-tally-lang-gu-fu': TroopType.Archer,
  'tiger-tally-xiao-ji-fu': TroopType.Archer,
  'tiger-tally-huo-shen-fu': TroopType.Cavalry,
  'tiger-tally-gong-jia-fu': TroopType.Engineer,
  // 裁定追加（PROG-2-1617）
  'tiger-tally-nan-man-yong-shi': TroopType.Infantry,
  'tiger-tally-nan-man-bao-qi': TroopType.Cavalry,
};

const SPEC_TALLY_RARITY: Record<TigerTallySpecTactic['quality'], { rarity: TallyCardData['rarity']; stars: string }> = {
  R: { rarity: 'normal', stars: '★' },
  SR: { rarity: 'rare', stars: '★★' },
  SSR: { rarity: 'epic', stars: '★★★' },
  UR: { rarity: 'legendary', stars: '★★★★' },
};

/** 由規格表一列建出虎符卡（文案取規格欄位，卡圖用兵種通用圖；暫定） */
function buildSpecTallyCard(spec: TigerTallySpecTactic, troopData: Record<string, any>, statMultiplier = 1): TallyCardData {
  const type = SPEC_TALLY_TROOP_TYPE[spec.tacticId] ?? TroopType.Infantry;
  const stats = troopData[type as string] || {};
  const [skillName, skillDetail] = spec.effect.split('：');
  const grade = SPEC_TALLY_RARITY[spec.quality];
  const sourceType = spec.group === 'named' ? '名將專屬虎符' : '死亡傳承虎符';
  return {
    unitType:    type as string,
    unitName:    spec.unitName,
    unitSub:     spec.tallyName,
    atk:         Math.round((stats.attack  ?? 0) * statMultiplier),
    def:         Math.round((stats.defense ?? 0) * statMultiplier),
    hp:          Math.round((stats.hp      ?? 0) * statMultiplier),
    spd:         stats.moveRange ?? 1,
    cost:        getFieldDeployFoodCost(type),
    rarity:      grade.rarity,
    rarityLabel: spec.quality,
    stars:       grade.stars,
    artResource: resolveTallyCardArtResource(type),
    traits:      [],
    traitDetails: [],
    abilities:   [skillName],
    abilityDetails: [{ name: skillName, detail: skillDetail ?? spec.effect }],
    source: {
      faction: '',
      origin: spec.sourceGeneral,
      sourceType,
      obtainHint: `${spec.sourceGeneral}死亡結算後取得。`,
    },
    lore: { title: spec.tallyName, summary: spec.effect, body: spec.effect },
    tacticId:    spec.tacticId,
    battleSkillId: spec.battleSkillId,
    battleSkillSourceType: 'tiger-tally' as SkillSourceType,
    targetMode: 'self' as BattleSkillTargetMode,
    timing: 'start-of-battle' as BattleSkillTiming,
    desc:        spec.effect,
    isDisabled:  false,
  } as TallyCardData;
}

/** 選卡 UI 用的卡片摘要（ID 與顯示名稱），順序同目錄 */
export function getTallyCardSummaries(): Array<{ id: string; name: string; sub: string }> {
  return Array.from(buildTallyCardCatalog().entries()).map(([id, card]) => ({
    id,
    name: card.unitName,
    sub: card.unitSub,
  }));
}

/** 出陣參數：cardUid 是玩家持有的卡片實例 uid（星級與戰後經驗以它為鍵），templateId 是目錄卡 id（適性用） */
export interface TallyDeployRef {
    cardUid: string;
    templateId: string;
    /** 卡面品階（R／SR／SSR／UR），出陣照它扣兵；缺漏視為 R */
    quality?: string;
}

/** 手牌卡的出陣參數；沒有目錄 id 時回傳 null（一般兵種） */
export function tallyDeployRefOf(
    card: Pick<TallyCardData, 'tacticId' | 'instanceUid'> & Partial<Pick<TallyCardData, 'rarity' | 'qualityTier'>>,
): TallyDeployRef | null {
    if (!card.tacticId) return null;
    const ref: TallyDeployRef = { cardUid: card.instanceUid ?? card.tacticId, templateId: card.tacticId };
    // 品階與卡面顯示同一判定（resolveTallyTier），扣兵才會等於卡上看到的數字
    if (card.rarity || card.qualityTier) ref.quality = resolveTallyTier({ rarity: card.rarity!, qualityTier: card.qualityTier });
    return ref;
}

/**
 * 把手牌綁到玩家持有的卡片實例（PROG-2-0579）。
 * 規則：卡組的每張目錄卡，依兵種（unitType）取用持有卡中第一張尚未綁定的實例（依 uid 字典序，結果穩定）；
 * 同一張實例只綁一次；找不到同兵種的持有卡就不綁（instanceUid 保持 undefined，星級視為 1★、無戰後經驗）。
 *
 * Unity 對照：像把 UI 格子綁到 Inventory 裡的 ItemInstance，按類型挑第一個還沒被用掉的實例。
 */
export function bindHeldTallyInstances(
    cards: readonly TallyCardData[],
    held: Readonly<Record<string, Pick<TigerTallyCard, 'uid' | 'troopType'> & Partial<Pick<TigerTallyCard, 'stars' | 'quality'>>>>,
): TallyCardData[] {
    const free = Object.keys(held).sort().map((key) => held[key]);
    return cards.map((card) => {
        const index = free.findIndex((instance) => instance.troopType === card.unitType);
        if (index < 0) return { ...card };
        const [instance] = free.splice(index, 1);
        // 卡面乙版（PROG-2-10131）：品階與星級以持有卡為準
        return { ...card, instanceUid: instance.uid, qualityTier: instance.quality, starLevel: instance.stars };
    });
}

/** 鄉勇常駐卡（1227-b）：先用步兵圖；攻防是步兵的 40%、生命全額 */
export function buildMilitiaHandCard(name: string): TallyCardData {
    const stats = { hp: 120, ...getMilitiaCombatStats({ attack: 35, defense: 25 }) };
    return {
        unitType: 'infantry', militia: true, unitName: name, unitSub: '',
        atk: stats.attack, def: stats.defense, hp: stats.hp, spd: 1,
        cost: getFieldDeployFoodCost('infantry', true),
        rarity: 'normal', rarityLabel: '', stars: '★', starLevel: 1, collectionState: 'ACQUIRED',
        artResource: resolveTallyCardArtResource(TroopType.Infantry),
        traits: [], abilities: [], desc: '',
    };
}
