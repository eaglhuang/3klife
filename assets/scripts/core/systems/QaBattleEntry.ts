// @spec-source → docs/battle-entry-unification-checklist.md（網頁 QA 直進戰場，PROG-2-9127）
/**
 * QaBattleEntry — 網頁 `?qaBattle=1` 直進戰場入口的參數解析與驗證（純邏輯，不依賴 cc）。
 *
 * 目的：驗證人員不必每次走 登入 → 開場 → 大廳 → 出征；登入場景發現網址參數後，
 * 組出與大廳正式出征相同的 IBattleEntryParams，直接交給 SceneManager.switchScene(Battle, params)。
 *
 * 網址參數（全部選填，除了 qaBattle；代號沿用既有資料表，不寫死名單）：
 *   qaBattle=1                  啟用（也接受 true；0／false 視為沒帶）
 *   qaEncounter=<遭遇代號>       encounters.json 的 id；缺省 = 新手第一場（大廳對全新存檔挑的那一關）
 *   qaPlayer=<武將代號>          我方主將，generals.json 的 id；缺省 = 該遭遇的我方主將
 *   qaEnemy=<武將代號>           敵方主將；缺省 = 該遭遇的敵方主將
 *   qaPlayerTroops=a,b,c         我方出陣兵種（戰場兵種代號 cavalry／infantry／shield／archer／pikeman…），
 *                                換算成對應虎符卡組，最多一手牌張數；缺省 = 既有預設卡組
 *   qaEnemyTroops=a,b            敵軍只出這些兵種（限 AI 會出的五種）；缺省 = 照敵將 Profile
 *   qaTutorial=0|1               是否為教學戰；缺省 = 只有「新手第一場」才是教學戰
 *   qaRoster=0|1                 1 = 把我方主將放進臨時名冊並設為出戰主將（PROG-2-9391）。
 *                                直進入口不經大廳，名冊是空的，結算就不會有單挑名聲、精力、功勳這幾列；
 *                                要驗這些列才帶。臨時名冊只存在記憶體，不進玩家存檔。缺省 = 0（名冊維持空的）
 *   qaPlayerHp=<正整數>           我方主將開場生命（超過上限當滿血）；驗被擒、被斬、敗逃用。缺省 = 滿血
 *   qaEnemyHp=<正整數>            敵方主將開場生命；規則同上
 *   qaUltimate=<奧義代號>         我方主將只帶這一招（視為已解鎖）並且開戰 SP 全滿，拍片與實點奧義用；
 *                                代號必須屬於這場的我方主將（例：qaPlayer=lu-bu&qaUltimate=ult-lu-bu-5）。只改記憶體中的主將，不寫存檔
 *   qaSlow=<倍率>／qaTime=1       慢動作與 window.__qaTime（解析見 QaTimeScale.ts，PROG-2-9405）
 *
 * 合法性：任何一項不合法都回報完整錯誤清單，不靜默忽略；也不認得的 qa* 參數（多半是打錯字）一樣報錯。
 * 不可與 previewMode 併用，否則戰場會落入 capture 模式（行為不同於正式戰場）。
 *
 * Unity 對照：像 Editor 的「Play From Scene」啟動參數，帶著測試陣容直接進場，不改任何遊戲規則。
 */
import { BattleTactic, TroopType, Weather, normalizeWeather } from '../../shared/CommonEnums';
import {
    DEFAULT_BATTLE_ENTRY_PARAMS,
    isTutorialBattle,
    type EncounterConfig,
    type IBattleEntryParams,
} from '../../shared/BattleEntryParams';
import type { GeneralUltimateSlotConfig } from '../models/GeneralUnit';
import { AI_TROOP_CODE_TO_TYPE } from './AiDeployTroopPick';
import { isStageUnlocked } from './StageChainProgress';
import { isFirstYearReworkOn, visibleStages } from './FirstYearFlow';
import { QA_TIME_QUERY } from './QaTimeScale';
import { QA_SAVE_PARAM } from '../storage/QaSaveSlot';
import { provisionalTeachingSpirit } from './TeachingSpiritProvisional';

/** 網址參數名稱（單一出處，文件與測試共用） */
export const QA_BATTLE_QUERY = {
    enable: 'qaBattle',
    // 與直進戰場並用的獨立存檔（QaSaveSlot）：?qaSave=fresh 時存檔走 qa-fresh: 前綴，不走記憶體暫存
    save: QA_SAVE_PARAM,
    encounter: 'qaEncounter',
    player: 'qaPlayer',
    enemy: 'qaEnemy',
    playerTroops: 'qaPlayerTroops',
    enemyTroops: 'qaEnemyTroops',
    tutorial: 'qaTutorial',
    roster: 'qaRoster',
    playerHp: 'qaPlayerHp',
    enemyHp: 'qaEnemyHp',
    playerFame: 'qaPlayerFame',
    ultimate: 'qaUltimate',
    // 盟軍援軍（PROG-2-12169）：qaAllyAid=<武將名>，驗證底部盟軍列與第 2 回合到場
    allyAid: 'qaAllyAid',
    // 盟軍戰後結算用：=1 時盟軍帶一組假的盟約識別（ref），讓 QA 路徑也走戰後結算（會寫入 QA 存檔）
    allyRef: 'qaAllyRef',
    // 持有虎符登記（PROG-2-10490）：由 BattleScene._qaGrantTallyCards 讀取，這裡只是不被擋下
    tally: 'qaTally',
    // qaTally=mixed 的七階輪播頁（PROG-2-11007）：由 QaTallyFixture 讀取，同樣不被擋下
    tallyPage: 'qaTallyPage',
    // 繪製次數量測（DrawCallProbe）：由 startDrawCallProbe 讀取，這裡只是不被擋下
    drawProbe: 'qaDrawProbe',
    // 以下兩項由 QaTimeScale 處理（PROG-2-9405），列在這裡只是不被「不認得的參數」擋下
    slow: QA_TIME_QUERY.slow,
    time: QA_TIME_QUERY.time,
} as const;

/** 我方卡組張數上限；與戰場手牌張數 TALLY_HAND_SIZE 相同（測試鎖定兩者一致，shared 不引用 battle） */
export const QA_MAX_PLAYER_TROOPS = 4;

const KNOWN_PARAMS: readonly string[] = Object.keys(QA_BATTLE_QUERY).map((key) => (QA_BATTLE_QUERY as Record<string, string>)[key]);

/** 驗證所需的既有資料表內容（由登入場景載入後傳入，純函式不碰資源） */
export interface QaBattleCatalog {
    /** encounters.json 全部遭遇（含極限任務關） */
    encounters: readonly EncounterConfig[];
    /** generals.json 全部武將代號 */
    generalIds: readonly string[];
    /** 戰場兵種代號 → 虎符卡片代號（目錄中該兵種的卡）；沒有卡的兵種不能指定給我方 */
    tallyCardByTroop: Readonly<Record<string, string>>;
    /** 我方卡組張數上限（手牌張數） */
    maxPlayerTroops: number;
    /** 大廳全新存檔會挑的關卡的非極限遭遇順序（缺省 = encounters 去掉 extreme） */
    lobbyEncounters?: readonly EncounterConfig[];
}

/** 組成參數時需要的執行期資訊（由呼叫端以 session 取得） */
export interface QaBattleBuildOptions {
    /** 對應 session.resolveCampaignStage(encounter.campaignStage).id；沒給就不帶 */
    resolveCampaignStageId?: (encounter: EncounterConfig) => string;
}

export type QaBattleResolution =
    | { requested: false }
    | { requested: true; ok: false; errors: string[] }
    | { requested: true; ok: true; params: IBattleEntryParams; /** 是否要把我方主將放進臨時名冊（qaRoster=1） */ tempRoster: boolean };

/** 網址是否要求直進戰場（只看 qaBattle 開關；不合法的值也算「有要求」，好讓驗證報錯而非靜默忽略） */
export function isQaBattleRequested(search: string | undefined | null): boolean {
    const value = new URLSearchParams(normalizeSearch(search)).get(QA_BATTLE_QUERY.enable);
    if (value === null) return false;
    const v = value.trim().toLowerCase();
    return !(v === '0' || v === 'false');
}

/** 以逗號分隔的清單：去空白、轉小寫、丟掉空項 */
export function splitList(raw: string): string[] {
    return raw.split(',').map((item) => item.trim().toLowerCase()).filter((item) => item.length > 0);
}

/** 解析、驗證並組出戰場入口參數；沒要求時回傳 requested:false，完全不碰其他邏輯 */
export function resolveQaBattle(
    search: string | undefined | null,
    catalog: QaBattleCatalog,
    options: QaBattleBuildOptions = {},
): QaBattleResolution {
    const query = new URLSearchParams(normalizeSearch(search));
    if (!isQaBattleRequested(search)) return { requested: false };

    const errors: string[] = [];
    const enable = (query.get(QA_BATTLE_QUERY.enable) ?? '').trim().toLowerCase();
    if (enable !== '1' && enable !== 'true') errors.push(`${QA_BATTLE_QUERY.enable}=${enable} 不合法，請用 ${QA_BATTLE_QUERY.enable}=1`);

    // 打錯字的 qa* 參數不能靜默忽略
    const keys: string[] = [];
    query.forEach((_value, key) => { keys.push(key); });
    for (const key of keys) {
        if (/^qa/i.test(key) && !KNOWN_PARAMS.includes(key)) {
            errors.push(`不認得的參數 ${key}。可用：${KNOWN_PARAMS.join('、')}`);
        }
    }

    // capture 模式會改變戰場行為，直進入口不可併用
    const previewMode = (query.get('previewMode') ?? query.get('PREVIEW_MODE') ?? '').trim().toLowerCase();
    if (previewMode === 'true' || previewMode === '1') {
        errors.push('qaBattle 不可與 previewMode 併用（previewMode 會讓戰場進入 capture 模式）。請拿掉 previewMode 參數');
    }

    // 驗收入口沒有存檔身分：第一年劇情關只跟開關走（?firstYear=1）
    const stages = visibleStages(catalog.encounters, isFirstYearReworkOn());
    const lobbyList = visibleStages(catalog.lobbyEncounters ?? stages.filter((e) => !e.extreme && e.battleKind !== 'defense'), isFirstYearReworkOn());
    const defaultEncounter = pickDefaultEncounter(lobbyList);

    // 遭遇
    const encounterRaw = optional(query, QA_BATTLE_QUERY.encounter);
    let encounter: EncounterConfig | undefined = defaultEncounter;
    if (encounterRaw !== null) {
        encounter = stages.find((e) => e.id === encounterRaw);
        if (!encounter) errors.push(`${QA_BATTLE_QUERY.encounter}=${encounterRaw} 不存在於 encounters.json。可用：${previewList(stages.map((e) => e.id))}`);
    } else if (!encounter) {
        errors.push('encounters.json 沒有任何可用遭遇，無法決定預設關卡；請用 qaEncounter 指定');
    }

    // 武將
    const playerRaw = optional(query, QA_BATTLE_QUERY.player);
    const enemyRaw = optional(query, QA_BATTLE_QUERY.enemy);
    for (const [name, raw] of [[QA_BATTLE_QUERY.player, playerRaw], [QA_BATTLE_QUERY.enemy, enemyRaw]] as const) {
        if (raw !== null && !catalog.generalIds.includes(raw)) {
            errors.push(`${name}=${raw} 不存在於 generals.json。可用：${previewList(catalog.generalIds)}`);
        }
    }

    // 兵種
    const playerTroopsRaw = optional(query, QA_BATTLE_QUERY.playerTroops);
    const enemyTroopsRaw = optional(query, QA_BATTLE_QUERY.enemyTroops);
    const allTroops = Object.values(TroopType) as string[];
    const aiTroops = Object.values(AI_TROOP_CODE_TO_TYPE) as string[];
    const playerCards: string[] = [];
    if (playerTroopsRaw !== null) {
        const list = splitList(playerTroopsRaw);
        if (list.length === 0) errors.push(`${QA_BATTLE_QUERY.playerTroops} 是空的，至少要有一個兵種`);
        if (list.length > catalog.maxPlayerTroops) errors.push(`${QA_BATTLE_QUERY.playerTroops} 最多 ${catalog.maxPlayerTroops} 個兵種，收到 ${list.length} 個`);
        for (const code of list) {
            if (!allTroops.includes(code)) { errors.push(`${QA_BATTLE_QUERY.playerTroops} 含未知兵種 ${code}。可用：${allTroops.join('、')}`); continue; }
            const cardId = catalog.tallyCardByTroop[code];
            if (!cardId) { errors.push(`${QA_BATTLE_QUERY.playerTroops} 的兵種 ${code} 沒有對應的虎符卡，無法編入我方卡組`); continue; }
            playerCards.push(cardId);
        }
    }
    const enemyTroops: TroopType[] = [];
    if (enemyTroopsRaw !== null) {
        const list = splitList(enemyTroopsRaw);
        if (list.length === 0) errors.push(`${QA_BATTLE_QUERY.enemyTroops} 是空的，至少要有一個兵種`);
        for (const code of list) {
            if (!allTroops.includes(code)) { errors.push(`${QA_BATTLE_QUERY.enemyTroops} 含未知兵種 ${code}。可用：${aiTroops.join('、')}`); continue; }
            if (!aiTroops.includes(code)) { errors.push(`${QA_BATTLE_QUERY.enemyTroops} 的兵種 ${code} 敵軍 AI 不會出。可用：${aiTroops.join('、')}`); continue; }
            if (!enemyTroops.includes(code as TroopType)) enemyTroops.push(code as TroopType);
        }
    }

    // 教學戰旗標
    const tutorialRaw = optional(query, QA_BATTLE_QUERY.tutorial);
    let tutorialOverride: boolean | null = null;
    if (tutorialRaw !== null) {
        const v = tutorialRaw.toLowerCase();
        if (v === '1' || v === 'true') tutorialOverride = true;
        else if (v === '0' || v === 'false') tutorialOverride = false;
        else errors.push(`${QA_BATTLE_QUERY.tutorial}=${tutorialRaw} 不合法，請用 0 或 1`);
    }

    // 臨時名冊旗標
    const rosterRaw = optional(query, QA_BATTLE_QUERY.roster);
    let tempRoster = false;
    if (rosterRaw !== null) {
        const v = rosterRaw.toLowerCase();
        if (v === '1' || v === 'true') tempRoster = true;
        else if (v !== '0' && v !== 'false') errors.push(`${QA_BATTLE_QUERY.roster}=${rosterRaw} 不合法，請用 0 或 1`);
    }

    // 主將開場生命
    const playerHp = parseStartHp(query, QA_BATTLE_QUERY.playerHp, errors);
    const enemyHp = parseStartHp(query, QA_BATTLE_QUERY.enemyHp, errors);
    // 我方主將進場名聲（驗證戰中升階）
    const playerFame = parseFame(query, QA_BATTLE_QUERY.playerFame, errors);

    // 指定奧義：必須是我方主將自己的招
    const ultimate = optional(query, QA_BATTLE_QUERY.ultimate);
    const ownerId = playerRaw ?? encounter?.playerGeneralId;
    if (ultimate !== null && !(ownerId && ultimate.startsWith(`ult-${ownerId}-`) && /-[1-5]$/.test(ultimate))) {
        errors.push(`${QA_BATTLE_QUERY.ultimate}=${ultimate} 不合法，請用我方主將自己的奧義代號 ult-${ownerId ?? '<武將>'}-1～5`);
    }

    if (errors.length > 0 || !encounter) return { requested: true, ok: false, errors: errors.length > 0 ? errors : ['無法決定遭遇'] };

    // 組參數：與 LobbyScene._buildBattleEntryParams 的遭遇分支同欄位、同預設（全新存檔：無通關、無指定主將）
    const tutorial = tutorialOverride ?? (encounter === defaultEncounter && isTutorialBattle([]));
    const params: IBattleEntryParams = {
        entrySource: 'qa',
        encounterId: encounter.id,
        playerGeneralId: playerRaw ?? encounter.playerGeneralId,
        enemyGeneralId: enemyRaw ?? encounter.enemyGeneralId,
        playerEquipment: [...(encounter.playerEquipment ?? [])],
        enemyEquipment: [...(encounter.enemyEquipment ?? [])],
        selectedCardIds: playerCards,
        weather: normalizeWeather(encounter.weather) ?? DEFAULT_BATTLE_ENTRY_PARAMS.weather ?? Weather.Clear,
        battleTactic: encounter.battleTactic ?? DEFAULT_BATTLE_ENTRY_PARAMS.battleTactic ?? BattleTactic.Normal,
        backgroundId: encounter.backgroundId,
        tutorial,
        teachingSpirit: tutorial ? provisionalTeachingSpirit() : null,
    };
    const campaignStageId = options.resolveCampaignStageId?.(encounter);
    if (campaignStageId) params.campaignStageId = campaignStageId;
    if (enemyTroops.length > 0) params.enemyDeployTroops = enemyTroops;
    if (playerHp !== null) params.qaPlayerGeneralHp = playerHp;
    if (enemyHp !== null) params.qaEnemyGeneralHp = enemyHp;
    if (playerFame !== null) params.qaPlayerGeneralFame = playerFame;
    if (ultimate !== null) params.qaPlayerUltimateId = ultimate;
    const allyName = optional(query, QA_BATTLE_QUERY.allyAid);
    if (allyName) {
      const withRef = optional(query, QA_BATTLE_QUERY.allyRef) === '1';
      params.allyAid = { generalName: allyName, nationName: allyName, troop: 'infantry', ...(withRef ? { ref: { battleId: 'qa-battle', nationId: 'qa-nation', generalId: allyName } } : {}) };
    }
    return { requested: true, ok: true, params, tempRoster };
}

/** 大廳對全新存檔挑的關卡：第一個已解鎖且未通關的（沒通關任何關 = 主鏈第一關），沒有就清單第一個 */
export function pickDefaultEncounter(lobbyEncounters: readonly EncounterConfig[]): EncounterConfig | undefined {
    const cleared = new Set<string>();
    return lobbyEncounters.find((e) => !cleared.has(e.id) && isStageUnlocked(e.id, lobbyEncounters, cleared)) ?? lobbyEncounters[0];
}

/** 有生命值的東西（主將）；只取這裡要用的兩個欄位，不引用戰場型別 */
export interface QaHpHolder {
    currentHp: number;
    readonly maxHp: number;
}

/**
 * 套用直進入口指定的主將開場生命（PROG-2-9391）。
 * 只有 qa 入口帶了參數才動；正式入口、預覽、再來一場一律不碰。超過上限當滿血，最低 1。
 */
export function applyQaGeneralStartHp(
    params: Pick<IBattleEntryParams, 'entrySource' | 'qaPlayerGeneralHp' | 'qaEnemyGeneralHp'>,
    player: QaHpHolder,
    enemy: QaHpHolder,
): void {
    if (params.entrySource !== 'qa') return;
    if (typeof params.qaPlayerGeneralHp === 'number') player.currentHp = clampStartHp(params.qaPlayerGeneralHp, player.maxHp);
    if (typeof params.qaEnemyGeneralHp === 'number') enemy.currentHp = clampStartHp(params.qaEnemyGeneralHp, enemy.maxHp);
}

function clampStartHp(value: number, maxHp: number): number {
    return Math.max(1, Math.min(maxHp, Math.floor(value)));
}

/** 主將身上這裡要改的欄位；不引用戰場型別 */
export interface QaUltimateHolder {
    readonly ultimateSlots: GeneralUltimateSlotConfig[];
    currentSp: number;
    readonly maxSp: number;
}

/**
 * 套用直進入口指定的奧義：只留這一招並視為已解鎖，SP 補滿。
 * 只有 qa 入口帶了參數才動；改的是本場記憶體中的主將物件，不寫存檔。
 */
export function applyQaPlayerUltimate(
    params: Pick<IBattleEntryParams, 'entrySource' | 'qaPlayerUltimateId'>,
    player: QaUltimateHolder,
): void {
    const id = params.qaPlayerUltimateId;
    if (params.entrySource !== 'qa' || !id) return;
    const found = player.ultimateSlots.find((slot) => slot.ultimateId === id);
    const slot = { ...(found ?? { slot: 1, ultimateId: id }), unlockReincarnation: 1, isUnlocked: true };
    player.ultimateSlots.splice(0, player.ultimateSlots.length, slot as GeneralUltimateSlotConfig);
    player.currentSp = player.maxSp;
}

/** 進場名聲參數：沒帶回 null；帶了必須是 0 以上的整數 */
function parseFame(query: URLSearchParams, name: string, errors: string[]): number | null {
    const raw = optional(query, name);
    if (raw === null) return null;
    if (!/^\d{1,6}$/.test(raw)) {
        errors.push(`${name}=${raw} 不合法，請用 0 以上的整數`);
        return null;
    }
    return Number(raw);
}

/** 直進入口指定的我方主將進場名聲（PROG-2-9394）；只有 qa 入口帶了參數才回數字，其餘回 null */
export function qaPlayerStartFame(params: Pick<IBattleEntryParams, 'entrySource' | 'qaPlayerGeneralFame'>): number | null {
    if (params.entrySource !== 'qa' || typeof params.qaPlayerGeneralFame !== 'number') return null;
    return Math.max(0, Math.floor(params.qaPlayerGeneralFame));
}

/** 開場生命參數：沒帶回 null；帶了必須是 1 以上的整數 */
function parseStartHp(query: URLSearchParams, name: string, errors: string[]): number | null {
    const raw = optional(query, name);
    if (raw === null) return null;
    if (!/^[1-9]\d{0,8}$/.test(raw)) {
        errors.push(`${name}=${raw} 不合法，請用 1 以上的整數（超過生命上限會當成滿血）`);
        return null;
    }
    return Number(raw);
}

/** 錯誤清單排成畫面上看得懂的文字 */
export function formatQaBattleErrors(errors: readonly string[]): string {
    return ['【直進戰場參數錯誤】', ...errors.map((line) => `・${line}`), '已回到登入畫面。'].join('\n');
}

function normalizeSearch(search: string | undefined | null): string {
    return typeof search === 'string' ? search : '';
}

/** 取得參數；沒帶回 null；帶了就去前後空白（空字串照樣交給驗證報錯，不當成沒帶） */
function optional(query: URLSearchParams, name: string): string | null {
    const value = query.get(name);
    return value === null ? null : value.trim();
}

function previewList(ids: readonly string[]): string {
    const head = ids.slice(0, 10).join('、');
    return ids.length > 10 ? `${head}…（共 ${ids.length} 個）` : head;
}
