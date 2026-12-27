// @spec-source → Issue #2139（奧義漫畫分鏡 cut-in）；PROG-2-2250、PROG-2-9352（暫代圖）
/**
 * UltCutinDirector — 戰場奧義 cut-in 的調度：決定播專屬分鏡還是暫代圖、播完整版還是重播、載入設定與分鏡圖、暫停與恢復戰場。
 *
 * 一場戰鬥一個實例（由 BattleUIBridge 持有），所以「同一武將第二次施放走縮短重播」自然以單場為界。
 * 規則：
 *   - 武將有專屬分鏡（data/ult-cutin/index.json 有列名、設定與分鏡圖可載入）→ 播專屬分鏡。
 *   - 沒列名、設定缺檔、分鏡圖都沒匯入 → 改播暫代演出（PROG-2-9352）：用該武將既有半身像斜切入場，
 *     半身像沒有就試全身立繪，都沒有才退成剪影底板（PROG-2-10880）；玩家畫面不顯示「待替換」字樣，開發用的登記清單與 log 照舊。
 *   - 連續多個奧義依序播，不重疊。
 *   - 載入拖太久（逾時）就當沒有專屬分鏡；整段演出另有真實時間硬上限，到點強制收掉疊層、恢復戰場，不讓回合流程卡住。
 *
 * Unity 對照：像 CutsceneDirector：先查有沒有這段過場，載好資源，Time.timeScale 凍結戰場，播完還原；沒有就播 Placeholder 過場。
 */
import { SpriteFrame, Texture2D, type Node } from 'cc';
import type { CutinConfig } from '../../shared/cutin/cutinCore';
import { avatarPlaceholderPath, bustCandidates, generalArtCandidates, isFemaleGender, portraitCandidates } from '../../core/systems/GeneralArtPaths';
import { generalGenderOf } from '../../ui/core/GeneralAvatarLoader';
import {
  CUTIN_HARD_TIMEOUT_MS, CUTIN_INDEX_PATH, CUTIN_LOAD_TIMEOUT_MS, CutinReplayTracker, PLACEHOLDER_CUTIN_ENABLED,
  PLACEHOLDER_CUTIN_IMAGE_KEY, PLACEHOLDER_CUTIN_TEXT, buildPlaceholderCutinConfig, cutinConfigPath, cutinFileKey, cutinImagePath, cutinIndexHas,
  placeholderCutinRegistry, resolveCutinSfxClip,
  type CutinIndex,
} from '../../shared/cutin/cutinSupport';
import { abortAllUltCutins, playUltCutin, type CutinCuePlayer, type UltCutinOutcome, type UltCutinPlayArgs } from '../../ui/core/UltCutinOverlay';
import { setBattlePaused } from '../../core/systems/BattleTimeScale';
import { services } from '../../core/managers/ServiceLoader';
import { BATTLE_ART_TAG } from '../../core/systems/GeneralArtPaths';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { awaitWithTimeout } from '../../core/utils/AwaitGuard';
import { getBattleUiFeedback } from '../shared/BattleUiFeedback';
import { capCutinConfigForCombo } from '../shared/ComboCutinCap';
import { ensureUltSfxConfig, playUltCutinCue, resolveUltSfxTable, withUltCutinSfx, type UltSfxConfig } from '../shared/UltSfx';

/** 播放時的額外資訊：暫代圖要用的武將名與奧義名（專屬 cut-in 用自己的設定檔，不看這個）；ultId 用來套奧義音效覆蓋（PROG-2-11069） */
export interface UltCutinPlayOptions {
  playCue?: CutinCuePlayer;
  generalName?: string;
  skillName?: string;
  ultId?: string | null;
  /** 組合奧義：全屏演出壓在 1.4 秒內（PROG-2-11957）；點擊跳過本來就有 */
  combo?: boolean;
}

/** 可替換的外部依賴；正式環境全用預設，單元測試注入假的 */
export interface UltCutinDirectorDeps {
  loadJson?: <T>(path: string) => Promise<T>;
  loadSpriteFrame?: (path: string) => Promise<SpriteFrame>;
  play?: (args: UltCutinPlayArgs) => Promise<UltCutinOutcome>;
  setPaused?: (paused: boolean) => void;
  /** 逾時保底要強制收掉疊層時呼叫 */
  abort?: () => void;
  /** 產生暫代圖的底圖（預設：執行期產生的純色貼圖，不佔任何 resources 檔案） */
  makePlaceholderFrame?: () => SpriteFrame | null;
  /** 武將是不是女性（缺圖退路用）；預設查名冊性別 */
  isFemale?: (generalId: string) => Promise<boolean>;
  loadTimeoutMs?: number;
  hardTimeoutMs?: number;
  warn?: (message: string) => void;
}

/** 暫代圖底色：深紫灰，與戰場區隔、不會被誤認成正式美術 */
const PLACEHOLDER_RGBA: readonly [number, number, number, number] = [58, 36, 92, 255];

/** 剪影的既有 fallback 資源（全遊戲共用的人形剪影佔位圖）：沒有半身像時先用它 */
export const SILHOUETTE_FALLBACK_PATH = 'sprites/battle/portrait_player_placeholder';

const SIL_W = 48;
const SIL_H = 64;
const SIL_FIGURE: readonly [number, number, number, number] = [20, 12, 36, 255];
const SIL_RIM: readonly [number, number, number, number] = [150, 120, 200, 255];

/** 程式繪製的人形剪影（頭＋頸＋肩背）的內部判定 */
function silhouetteInside(x: number, y: number): boolean {
  const dx = x - SIL_W / 2;
  if (dx * dx + (y - 21) * (y - 21) <= 11 * 11) return true; // 頭
  if (y >= 30 && y < 36) return Math.abs(dx) <= 5; // 頸
  if (y >= 36 && y < SIL_H) return Math.abs(dx) <= 17 - (y - 36) * 0.2; // 肩背
  return false;
}

/** 剪影底板（PROG-2-10880）：既有剪影資源也載不到時的最後退路；3:4 直式，版面與半身像相同，輪廓有淡紫描邊 */
function makeSilhouetteFrame(): SpriteFrame | null {
  try {
    const texture = new Texture2D();
    texture.reset({ width: SIL_W, height: SIL_H, format: Texture2D.PixelFormat.RGBA8888 });
    const data = new Uint8Array(SIL_W * SIL_H * 4);
    for (let y = 0; y < SIL_H; y++) {
      for (let x = 0; x < SIL_W; x++) {
        const inside = silhouetteInside(x, y);
        const edge = inside && !(silhouetteInside(x - 1, y) && silhouetteInside(x + 1, y) && silhouetteInside(x, y - 1) && silhouetteInside(x, y + 1));
        data.set(edge ? SIL_RIM : inside ? SIL_FIGURE : PLACEHOLDER_RGBA, (y * SIL_W + x) * 4);
      }
    }
    texture.uploadData(data);
    const frame = new SpriteFrame();
    frame.texture = texture;
    return frame;
  } catch {
    return null;
  }
}

/** 暫代圖的人物圖來源：半身像優先，沒有再用全身立繪 */
type BustPick = { frame: SpriteFrame; source: 'bust' | 'portrait' | 'chibi' };

export class UltCutinDirector {
  private index: CutinIndex | null | undefined;
  private indexLoading: Promise<CutinIndex | null> | null = null;
  private readonly configs = new Map<string, Promise<CutinConfig | null>>();
  /** imageKey → 已載入的圖；null 代表試過、沒有這張（不再重試） */
  private readonly frames = new Map<string, SpriteFrame | null>();
  private readonly frameLoads = new Map<string, Promise<void>>();
  /** 武將 id → 人物圖（半身像，沒有則全身立繪，都沒有則 null）；暫代演出用，試過一次就記住 */
  private readonly busts = new Map<string, Promise<BustPick | null>>();
  private readonly tracker = new CutinReplayTracker();
  private chain: Promise<unknown> = Promise.resolve();
  private placeholderFrame: SpriteFrame | null | undefined;
  /** 既有剪影 fallback 資源的載入結果（只試一次，之後共用） */
  private silhouette: Promise<SpriteFrame | null> | null = null;

  constructor(private readonly deps: UltCutinDirectorDeps = {}) {}

  /** 新的一場戰鬥：清掉「本場已看過」 */
  public resetBattle(): void {
    this.tracker.reset();
  }

  /** 開場先把設定與分鏡圖載好，第一次施放時才不會卡一下；失敗不丟例外 */
  public prefetch(generalId: string | null | undefined): void {
    if (!generalId) {
      void this.loadIndex();
      return;
    }
    void this.ensureLoaded(generalId);
  }

  /**
   * 這位武將施放奧義時要不要走 cut-in 路徑：暫代圖開著時每位武將都要播；
   * 關掉暫代圖時只有清單已載入且有列名的武將才播（維持舊的同步時序）。
   */
  public mayPlay(generalId: string | null | undefined): boolean {
    if (!generalId) return false;
    return PLACEHOLDER_CUTIN_ENABLED || cutinIndexHas(this.index, generalId);
  }

  /**
   * 播放該武將的奧義 cut-in：有專屬分鏡圖播專屬的，沒有就播暫代圖。
   * 戰場在播放期間被暫停，結束（含跳過、逾時保底）後恢復。永遠會在有限時間內解決，不丟例外。
   */
  public play(generalId: string | null | undefined, parent: Node | null | undefined, options?: CutinCuePlayer | UltCutinPlayOptions): Promise<UltCutinOutcome> {
    if (!generalId || !parent) return Promise.resolve('unplayable');
    const opts: UltCutinPlayOptions = typeof options === 'function' ? { playCue: options } : (options ?? {});
    const run = (): Promise<UltCutinOutcome> => this.playGuarded(generalId, parent, opts);
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => undefined);
    return next.catch(() => 'unplayable' as UltCutinOutcome);
  }

  /** 真實時間硬上限：到點就強制收掉疊層（恢復戰場），並讓還在載入的那一路作廢 */
  private playGuarded(generalId: string, parent: Node, opts: UltCutinPlayOptions): Promise<UltCutinOutcome> {
    const token = { cancelled: false };
    const hardMs = this.deps.hardTimeoutMs ?? CUTIN_HARD_TIMEOUT_MS;
    return new Promise<UltCutinOutcome>((resolve) => {
      const timer = setTimeout(() => {
        token.cancelled = true;
        this.warn(`[UltCutin] 演出超過 ${hardMs}ms，強制結束：${generalId}`);
        try { (this.deps.abort ?? abortAllUltCutins)(); } catch { /* 保底路徑不可再丟例外 */ }
        // 戰場暫停時 director 的 dt 幾乎為 0，scheduleOnce 形同凍結（回合安全解鎖計時也會停）；保底路徑一定要恢復（PROG-2-9404）
        try { (this.deps.setPaused ?? setBattlePaused)(false); } catch { /* 同上 */ }
        resolve('skipped');
      }, hardMs);
      this.playNow(generalId, parent, opts, token).then(
        (outcome) => { clearTimeout(timer); resolve(outcome); },
        () => {
          clearTimeout(timer);
          try { (this.deps.setPaused ?? setBattlePaused)(false); } catch { /* 播放丟錯也要恢復戰場 */ }
          resolve('unplayable');
        },
      );
    });
  }

  private async playNow(generalId: string, parent: Node, opts: UltCutinPlayOptions, token: { cancelled: boolean }): Promise<UltCutinOutcome> {
    const config = await awaitWithTimeout<CutinConfig | null>(this.ensureLoaded(generalId), this.deps.loadTimeoutMs ?? CUTIN_LOAD_TIMEOUT_MS, null,
      { label: `ult-cutin:load:${generalId}`, warn: (m) => this.warn(m) });
    if (token.cancelled || !parent.isValid) return 'unplayable';
    await ensureUltSfxConfig(); // PROG-2-11008：斜切／名牌／收尾音效表（失敗用預設）
    const mode = this.tracker.consume(generalId);
    const play = this.deps.play ?? playUltCutin;
    const setPaused = this.deps.setPaused ?? setBattlePaused;
    const sfxTable = resolveUltSfxTable(opts.ultId); // PROG-2-11069：通用表＋本奧義覆蓋
    const playCue = opts.playCue ?? makeDefaultCuePlayer(sfxTable);
    const capIfCombo = (c: CutinConfig): CutinConfig => (opts.combo ? capCutinConfigForCombo(c) : c);

    if (config) {
      const outcome = await play({
        parent, config: capIfCombo(withUltCutinSfx(config, sfxTable)), mode,
        frames: (key) => this.frames.get(key) ?? null,
        playCue,
        onPauseRequest: () => setPaused(true),
        onResumeRequest: () => setPaused(false),
      });
      // 有設定檔但分鏡圖都沒匯入：outcome 是 'unplayable'，往下改播暫代圖
      if (outcome !== 'unplayable') return outcome;
    }
    if (!PLACEHOLDER_CUTIN_ENABLED || token.cancelled || !parent.isValid) return 'unplayable';

    // 半身像優先（PROG-2-10880）：沒有就試全身立繪，再沒有退成剪影底板；載入同樣有時限，逾時當沒有
    const bust = await awaitWithTimeout<BustPick | null>(this.ensureBust(generalId), this.deps.loadTimeoutMs ?? CUTIN_LOAD_TIMEOUT_MS, null,
      { label: `ult-cutin:bust:${generalId}`, warn: (m) => this.warn(m) });
    if (token.cancelled || !parent.isValid) return 'unplayable';
    const silhouette = bust ? null : await this.ensureSilhouette(await this.isFemale(generalId));
    if (token.cancelled || !parent.isValid) return 'unplayable';
    const frame = bust?.frame ?? silhouette ?? this.getPlaceholderFrame();
    const artLabel = bust ? (bust.source === 'bust' ? '半身像' : bust.source === 'chibi' ? 'Q 版' : '立繪') : '剪影';
    if (!frame) return 'unplayable';
    const name = opts.generalName?.trim() || generalId;
    if (placeholderCutinRegistry.note(generalId, name)) {
      // 開發用警告（玩家看不到）：提醒補專屬分鏡圖
      this.warn(`[UltCutin] 暫代演出：${name}（${generalId}）還沒有專屬奧義分鏡圖（${PLACEHOLDER_CUTIN_TEXT}），請補圖＋設定並加進 data/ult-cutin/index.json；暫代圖用：${artLabel}`);
    }
    return play({
      parent,
      config: capIfCombo(withUltCutinSfx(buildPlaceholderCutinConfig(generalId, name, opts.skillName), sfxTable)),
      mode,
      frames: (key) => (key === PLACEHOLDER_CUTIN_IMAGE_KEY ? frame : null),
      // PROG-2-9731：暫代分鏡以前傳 () => undefined，整段 1.6 秒無聲（9435 補的 whoosh／roar 設定從沒被播出來）。
      // 改走與專屬分鏡相同的播放器：切入風聲＋命中吼聲（缺檔由 AudioSystem 記一行 log，畫面照播）
      playCue,
      onPauseRequest: () => setPaused(true),
      onResumeRequest: () => setPaused(false),
      placeholder: true,
      placeholderStyle: getBattleUiFeedback().ultPlaceholder,
    });
  }

  /**
   * 人物圖：先依序試半身像候選（bustCandidates）；全部載不到再依序試全身立繪（portraitCandidates，
   * 例：張苞沒有半身圖但有 sprites/generals/zhang_bao_portrait）；都沒有回 null，呼叫端改走剪影。不丟例外。
   */
  private ensureBust(generalId: string): Promise<BustPick | null> {
    const key = cutinFileKey(generalId);
    const cached = this.busts.get(key);
    if (cached) return cached;
    const loadFrame = this.deps.loadSpriteFrame ?? ((path: string) => services().resource.loadSpriteFrame(path, { tags: [BATTLE_ART_TAG] }));
    const loading = (async (): Promise<BustPick | null> => {
      const sources: Array<{ source: BustPick['source']; paths: string[] }> = [
        { source: 'bust', paths: bustCandidates(generalId) },
        { source: 'portrait', paths: portraitCandidates(generalId) },
      ];
      if (await this.isFemale(generalId)) sources.push({ source: 'chibi', paths: generalArtCandidates(generalId, 'chibi') });
      for (const { source, paths } of sources) {
        for (const path of paths) {
          try {
            const frame = await loadFrame(path);
            if (frame) return { frame, source };
          } catch {
            // 這個候選不存在或載入失敗：試下一個
          }
        }
      }
      return null;
    })();
    this.busts.set(key, loading);
    return loading;
  }

  /** 沒有半身像時的剪影：先用既有 fallback 資源；載不到回 null（呼叫端改用程式繪製的剪影） */
  private ensureSilhouette(female: boolean): Promise<SpriteFrame | null> {
    if (female) {
      const load = this.deps.loadSpriteFrame ?? ((path: string) => services().resource.loadSpriteFrame(path));
      return load(avatarPlaceholderPath('女')).then((frame) => frame ?? null, () => null);
    }
    if (!this.silhouette) {
      const loadFrame = this.deps.loadSpriteFrame ?? ((path: string) => services().resource.loadSpriteFrame(path));
      this.silhouette = loadFrame(SILHOUETTE_FALLBACK_PATH).then(
        (frame) => frame ?? null,
        () => null,
      );
    }
    return this.silhouette;
  }

  private async isFemale(generalId: string): Promise<boolean> {
    try {
      return this.deps.isFemale ? await this.deps.isFemale(generalId) : isFemaleGender(await generalGenderOf(generalId));
    } catch {
      return false;
    }
  }

  private getPlaceholderFrame(): SpriteFrame | null {
    if (this.placeholderFrame === undefined) {
      this.placeholderFrame = (this.deps.makePlaceholderFrame ?? makeSilhouetteFrame)();
    }
    return this.placeholderFrame;
  }

  private warn(message: string): void {
    if (this.deps.warn) this.deps.warn(message);
    else UCUFLogger.warn(LogCategory.BATTLE, message);
  }

  /** 設定與分鏡圖都載好才回傳設定；沒有 cut-in 的武將回傳 null */
  private async ensureLoaded(generalId: string): Promise<CutinConfig | null> {
    const index = await this.loadIndex();
    if (!cutinIndexHas(index, generalId)) return null;
    let pending = this.configs.get(generalId);
    if (!pending) {
      pending = this.loadConfig(generalId);
      this.configs.set(generalId, pending);
    }
    return pending;
  }

  private loadJson<T>(path: string): Promise<T> {
    return this.deps.loadJson ? this.deps.loadJson<T>(path) : services().resource.loadJson<T>(path);
  }

  private loadIndex(): Promise<CutinIndex | null> {
    if (this.index !== undefined) return Promise.resolve(this.index);
    if (!this.indexLoading) {
      this.indexLoading = this.loadJson<CutinIndex>(CUTIN_INDEX_PATH)
        .catch(() => null)
        .then((value) => { this.index = value; return value; });
    }
    return this.indexLoading;
  }

  private async loadConfig(generalId: string): Promise<CutinConfig | null> {
    let config: CutinConfig | null = null;
    try {
      config = await this.loadJson<CutinConfig>(cutinConfigPath(generalId));
    } catch {
      UCUFLogger.info(LogCategory.DATA, `[UltCutin] 找不到設定檔，略過專屬 cut-in：${generalId}`);
      return null;
    }
    if (!config || !Array.isArray(config.panels)) return null;
    await Promise.all(config.panels.map((panel) => this.loadFrame(panel.imageKey)));
    return config;
  }

  private loadFrame(imageKey: string): Promise<void> {
    let pending = this.frameLoads.get(imageKey);
    if (!pending) {
      const load = this.deps.loadSpriteFrame ?? ((path: string) => services().resource.loadSpriteFrame(path, { tags: [BATTLE_ART_TAG] }));
      pending = load(cutinImagePath(imageKey))
        .then((frame) => { this.frames.set(imageKey, frame); })
        .catch(() => { this.frames.set(imageKey, null); });
      this.frameLoads.set(imageKey, pending);
    }
    return pending;
  }
}

/** 預設音效播放：音效與語音各自一個 key，缺檔由 AudioSystem 記一行 log，畫面照播 */
const makeDefaultCuePlayer = (table: UltSfxConfig): CutinCuePlayer => (kind, key) => {
  try {
    playUltCutinCue(kind, kind === 'sfx' ? resolveCutinSfxClip(key) : key, (clip, volume) => services().audio.playSfx(clip, volume), table);
  } catch {
    // 音效系統還沒就緒（例如預覽模式）：靜音略過
  }
};
