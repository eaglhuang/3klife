// @spec-source → PROG-2-10379（缺私有 Spine 素材時退回可見替代模型）
/**
 * 缺素材後備（純邏輯，不依賴 cc，可直接單元測試）。
 * 背景：assets/resources/spine/generals、spine/soldiers 是私有美術，不進公開倉庫，由 tools_node/sync-mount-spine.js 同步；
 * 乾淨工作樹建置出的公開版因此沒有任何 Spine 檔。單位不可因此隱形：
 *   小兵 → 既有 3D 兵陣（呈現不到再留方塊棋子）；板上主將 → 立繪站牌 → 方塊棋子；
 *   場邊主將 → 3D 主將模型 → 這裡定義的「陣營色＋兵種剪影」。
 */

/** 剪影的外觀規格：陣營色與兵種符號（符號走全遊戲一致的單色圖形，見 feedback_troop_glyph_consistency）。 */
export interface SilhouetteSpec {
  /** 主色（陣營色）：我方藍、敵方紅 */
  fill: { r: number; g: number; b: number; a: number };
  /** 外框與符號的深色 */
  outline: { r: number; g: number; b: number; a: number };
  /** 手持符號：長槍、盾、弓、劍；武將另加頭盔紅纓 */
  weapon: 'spear' | 'shield' | 'bow' | 'sword';
  /** 是否畫成武將（較高大、帶頭盔紅纓） */
  isGeneral: boolean;
}

const PLAYER_FILL = { r: 70, g: 130, b: 235, a: 255 } as const;
const ENEMY_FILL = { r: 215, g: 75, b: 70, a: 255 } as const;
const OUTLINE = { r: 24, g: 22, b: 30, a: 255 } as const;

/** 兵種字串（TroopType 的值；null＝武將）換成剪影手持符號。 */
export function silhouetteWeaponFor(troop: string | null | undefined): SilhouetteSpec['weapon'] {
  switch (troop) {
    case 'archer': return 'bow';
    case 'shield': case 'elite_shield': return 'shield';
    case 'pikeman': case 'cavalry': return 'spear';
    default: return 'sword';
  }
}

export function silhouetteSpecFor(isEnemy: boolean, troop: string | null | undefined, isGeneral: boolean): SilhouetteSpec {
  return { fill: { ...(isEnemy ? ENEMY_FILL : PLAYER_FILL) }, outline: { ...OUTLINE }, weapon: isGeneral ? 'sword' : silhouetteWeaponFor(troop), isGeneral };
}

/** 警告句：含骨架路徑與單位 id，方便從日誌對回是哪個單位缺哪份素材。 */
export function formatMissingSpineWarning(path: string, unitId: string, reason: string): string {
  return `[SpineMissing] 骨架缺素材，改用替代模型：path=${path} unit=${unitId} reason=${reason}`;
}

/**
 * 缺素材警告器：同一骨架路徑只警告一次（整場數十個單位共用同一骨架，不洗版）。
 * sink 預設 console.warn；測試可注入。
 */
export class MissingArtWarner {
  private readonly seen = new Set<string>();
  constructor(private readonly sink: (message: string) => void = (m) => console.warn(m)) {}

  /** 回傳 true＝這次真的印出（第一次看到該骨架）。 */
  public warn(path: string, unitId: string, reason: string): boolean {
    if (this.seen.has(path)) return false;
    this.seen.add(path);
    this.sink(formatMissingSpineWarning(path, unitId, reason));
    return true;
  }

  public count(): number { return this.seen.size; }
}

/** 進程共用：疊層可能在多場戰鬥重建，但同一份缺檔只需整個遊戲階段警告一次。 */
export const sharedMissingArtWarner = new MissingArtWarner();
