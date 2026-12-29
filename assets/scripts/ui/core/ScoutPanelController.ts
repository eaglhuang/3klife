// @spec-source → 戰前情報偵查面板與戰法對策槽位容量規格書 (doc_spec_0347) §1~§2；WBS LVL-03；PROG-2-2076
/**
 * ScoutPanelController — 大廳出征前的戰前偵查面板（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 把目前關卡、敵將與主將戰法槽組成四區塊情資（敵首情報／核心機制／風險標籤／推薦檢核）
 *   - 情資一律經 ScoutIntel.buildScoutPanelIntel，站位、埋伏、AI 路徑不進面板（§1 防火牆）
 *   - 高風險時只在推薦檢核區寫警告，按「出征」直接出發，不再多跳確認（12/26 起；絕不鎖死出征 §2）
 *   - 可以極速決戰的關卡，這一頁同時給「極速決戰」鈕，不必先選模式
 *   - ask() 回傳 Promise：出征 resolve true，暫不出征 resolve false
 *
 * 所有 texts / actives / enabled 的 key 都等於 scout-panel-main.json 的節點 id，
 * tests/ScoutPanel.test.ts 會逐一比對。
 *
 * Unity 對照：MVP 的 Presenter。按鈕 onClick 只呼叫 Sortie / Confirm / Back / Cancel，畫面層拿 GetView() 一次刷新。
 */
import type { EncounterConfig } from '../../shared/BattleEntryParams';
import { checkRecommendedLoadout, loadoutTagsOf, type TacticCounterTagTable } from '../../core/systems/LoadoutCheck';
import { loadoutSlotGapOf, recommendedSlotCountOf, type LoadoutSlotGap } from '../../core/systems/StageLoadoutSlots';
import { stageThemeMechanicNotes } from '../../core/systems/StageThemeIntel';
import { OUTMATCHED_RATIO } from '../../core/systems/DefeatDiagnosis';
import { resolveEnemyReserve } from '../../core/systems/QuickResolveGate';
import { createSortieState, type CreateSortieInput } from '../../core/systems/SortieDeploy';
import { buildScoutPanelIntel, type ScoutEnemyLeader, type ScoutPanelIntel } from '../../core/systems/ScoutIntel';
import { buildGapOwnerGroups, GAP_OWNER_SHOWN_LIMIT, type GapOwnerGroup, type GapOwnerSource } from '../../core/systems/ScoutGapOwners';

export interface ScoutPanelView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface LobbyScout {
    intel: ScoutPanelIntel;
    /** 關卡有填必備或高建議對策；沒填時推薦檢核顯示「未指定」 */
    hasRecommendation: boolean;
    /** 本場天氣一行（PROG-2-9735，例「天氣：大霧（遠程命中 -30%、火計禁用）」）；與戰場讀到的是同一個結果 */
    weatherLine?: string;
    /** 推薦對策槽數與主將可裝槽數（關卡設計 §E，PROG-2-11212）；純提示，不影響能否出征 */
    slots?: LoadoutSlotGap;
    /** 每個缺口標籤擁有該戰法的我方武將（未傳名冊時省略） */
    gapOwners?: GapOwnerGroup[];
}

/** 文案的 zh-TW 預設；實際顯示走 i18n 的 scout.gapOwner* 鍵，查不到才用這裡 */
const GAP_OWNER_TEXTS = {
    gapOwnerLine: '{0}：{1}',
    gapOwnerEntry: '{0}（{1}・{2}）',
    gapOwnerMore: '等 {0} 人',
    gapOwnerNone: '{0}：目前無人擁有',
    gapOwnerStatusAvailable: '可出征',
    gapOwnerStatusBusy: '忙碌中',
    gapOwnerStatusUnavailable: '暫不可出征',
} as const;

/** 雙方兵力；敵軍明顯較多時出征鈕旁提醒一句，不擋出征 */
export interface ScoutTroops { player: number; enemy: number }

/** 整支出征部隊對敵方預備兵力，與極速決戰同一套算法；算不出來就不提醒 */
export function scoutTroopsOf(input: CreateSortieInput | null, encounter: Readonly<EncounterConfig>): ScoutTroops | null {
    if (!input) return null;
    try {
        return { player: createSortieState(input).poolMax, enemy: resolveEnemyReserve(encounter, 0) };
    } catch {
        return null;
    }
}

/** 敵軍兵力是我方幾倍；還不到明顯不足、或沒有兵力資料時為 null */
export function scoutTroopRatio(troops: ScoutTroops | null): number | null {
    if (!troops || troops.enemy <= 0) return null;
    const ratio = troops.enemy / Math.max(1, troops.player);
    return ratio >= OUTMATCHED_RATIO ? ratio : null;
}

/**
 * 面板文案（zh-TW 預設；實際顯示走 i18n 的 scout.* 鍵，四語系；lookup 取不到時才用本表）。
 * PROG-2-10073 起風險措辭改白話降噪（不用骷髏、不嚇新手）；12/26 起兵勢警告併進推薦檢核，不再另跳確認框。
 */
export const SCOUT_PANEL_TEXTS = {
    title: '戰前偵查',
    enemyHeading: '敵首情報',
    mechanicHeading: '核心機制',
    riskHeading: '風險標籤',
    loadoutHeading: '推薦檢核',
    noIntel: '尚未偵查：目前沒有可用情報，未列出不代表沒有風險。',
    loadoutReady: '✔ 已具備對策',
    loadoutMissing: '⚠ 可再加強：{gaps}',
    loadoutRisk: '⚠ 建議先換上：{gaps}；不換也能打，只是會比較吃力',
    loadoutNone: '本關未指定推薦對策',
    slotInfo: '建議對策槽 {0}・主將可裝 {1}',
    slotGap: '建議對策槽 {0}・主將可裝 {1}（還差 {2}）',
    loadoutHelpDefault: '對策比對的是目前主將已裝備的戰法，不是整個背包；仍可自行決定是否出征。',
    loadoutHelp: '怎麼換：回大廳→武將→主將→「技」，裝上有【{gaps}】標記的戰法（背包有但沒裝備不算）。還沒有也沒關係，可以直接出征。',
    sortie: '出征',
    cancel: '暫不出征',
    autofillBtn: '幫我換上',
    autofillUndo: '復原',
    autofillPreview: '將換上：{0}',
    autofillDone: '已換上：{0}',
    autofillSwap: '【{0}】取代【{1}】',
    autofillFill: '【{0}】補空槽',
    autofillNone: '尚未持有可補缺口的戰法，先照常出征',
    autofillBlocked: '戰法槽都排著本關用得到的戰法，先照常出征',
    autofillFailed: '換上失敗，戰法槽沒有變動，可再試一次或先照常出征',
} as const;

/** 極速決戰鈕與兵力提醒的文案（鍵 scout.*）；免費次數用完時寫明會耗軍令狀 */
const QUICK_TEXT = { quick: '極速決戰', quickWrit: '極速決戰（軍令狀 ×{0}）', troopsShort: '⚠ 敵軍兵力約是我方 {0} 倍，仍可出征' } as const;

/** 這一關能不能極速決戰；沒給就不顯示按鈕 */
export interface ScoutQuickOffer { allowed: boolean; usesWrit: boolean; writCost: number }

/** 對策標籤的白話說明（新手看不懂「破城」「反隱」）；鍵＝i18n scout.tag.<code>，值＝zh-TW 預設 */
const TAG_PLAIN: Readonly<Record<string, { code: string; hint: string }>> = {
    破城: { code: 'siege', hint: '攻城門用' },
    反隱: { code: 'anti_stealth', hint: '識破伏兵' },
    突破: { code: 'breakthrough', hint: '衝破敵陣' },
    避水陣: { code: 'anti_water', hint: '防水攻' },
    夜戰: { code: 'night', hint: '夜間作戰' },
    水攻: { code: 'water', hint: '水淹敵軍' },
    火攻: { code: 'fire', hint: '火燒敵軍' },
    遠攻: { code: 'ranged', hint: '遠程攻擊' },
    守城: { code: 'defend', hint: '固守城池' },
    鼓舞: { code: 'rally', hint: '提振士氣' },
    抗混亂: { code: 'anti_chaos', hint: '抵抗混亂' },
    牽制: { code: 'pin', hint: '拖住敵人' },
    直取敵首: { code: 'snipe', hint: '直攻敵將' },
};

/** i18n 查詢函式（services().i18n.t 的形狀）；回傳等於 key 視為沒有翻譯 */
export type ScoutTextLookup = (key: string, ...args: string[]) => string;

/** 關卡沒填主題時，以戰場類型補核心機制（暫定） */
const BATTLE_KIND_MECHANIC: Readonly<Record<string, string>> = { siege: '攻城戰' };

/** 「幫我換上」預覽：每一筆是換上哪招、換下哪招（補空槽為 null）；名稱由呼叫端轉好 */
export interface AutofillPreview {
    changes: { inName: string; outName: string | null }[];
    /** 有缺口但背包沒有可補的戰法 */
    nothingOwned: boolean;
    /** 有可補的戰法，但槽位全被本關用得到的戰法佔滿 */
    slotsBlocked: boolean;
}

/** apply／undo 的結果：scout 一律是從最新資料重算的情資；ok 只在寫入成功且重讀驗證通過時為 true（PROG-2-10164） */
export interface AutofillOutcome {
    scout: LobbyScout;
    ok: boolean;
}

/** 「幫我換上」的三個動作（PROG-2-10135）：預覽不動資料；apply 寫入並回報是否成功；undo 還原並回報是否成功 */
export interface ScoutAutofillHooks {
    preview(): AutofillPreview;
    apply(): AutofillOutcome;
    undo(): AutofillOutcome;
}

/** 大廳出征前的四區塊情資；主將戰法槽轉對策標籤後比對關卡的必備與高建議（與戰場端 loadLoadoutCheck 同一套規則） */
export function buildLobbyScout(
    encounter: Readonly<EncounterConfig>,
    enemy: ScoutEnemyLeader | null,
    tacticIds: readonly string[],
    tagTable: TacticCounterTagTable,
    weatherLine?: string,
    leadIntelligence?: number,
    owners?: { sources: readonly GapOwnerSource[]; nameOf: (tacticId: string) => string },
): LobbyScout {
    const required = encounter.requiredLoadout ?? [];
    const recommended = encounter.highlyRecommendedLoadout ?? [];
    const check = checkRecommendedLoadout(loadoutTagsOf(tacticIds, tagTable), required, recommended);
    const mechanic = encounter.theme ?? (encounter.battleKind ? BATTLE_KIND_MECHANIC[encounter.battleKind] : undefined);
    // 整個關卡設定都交給防火牆，由 buildScoutPanelIntel 只挑四區塊需要的欄位
    const intel = buildScoutPanelIntel(
        { ...encounter, enemyLeader: enemy, coreMechanics: [...(mechanic ? [mechanic] : []), ...stageThemeMechanicNotes(encounter.stageThemeId)], riskTags: encounter.riskTags ?? [] },
        { state: check.state, gaps: check.gaps },
    );
    // 關卡沒明寫槽數也沒有必備對策、或沒有主將資料時不顯示
    const hasSlotRule = encounter.recommendedSlotCount !== undefined || required.length > 0;
    const slots = hasSlotRule && leadIntelligence !== undefined
        ? loadoutSlotGapOf(leadIntelligence, recommendedSlotCountOf(encounter.recommendedSlotCount, required))
        : undefined;
    const gapOwners = owners ? buildGapOwnerGroups(check.gaps, owners.sources, tagTable, owners.nameOf) : undefined;
    return { intel, hasRecommendation: required.length + recommended.length > 0, ...(weatherLine ? { weatherLine } : {}), ...(slots ? { slots } : {}), ...(gapOwners ? { gapOwners } : {}) };
}

function enemyText(leader: ScoutEnemyLeader | null): string {
    if (!leader) return SCOUT_PANEL_TEXTS.noIntel;
    return [leader.name, leader.title, leader.powerGrade, leader.troopType].filter((part) => !!part).join('・');
}

export class ScoutPanelController {
    private _scout: LobbyScout | null = null;
    private _quick: ScoutQuickOffer | null = null;
    private _choseQuick = false;
    private _troops: ScoutTroops | null = null;
    private _resolve: ((sortie: boolean) => void) | null = null;
    private _hooks: ScoutAutofillHooks | null = null;
    /** 已按過「幫我換上」：保存當時列出的換上清單，按鈕改成「復原」 */
    private _applied: AutofillPreview | null = null;
    /** 最近一次換上／復原沒寫成功：提示列改顯示失敗訊息，直到下次操作 */
    private _autofillFailed = false;

    constructor(private readonly _lookup?: ScoutTextLookup) {}

    /** 文案取 i18n scout.<key>；沒接 lookup 或查不到就用 zh-TW 預設，{gaps} 以 {0} 傳入 */
    private _text(key: keyof typeof SCOUT_PANEL_TEXTS, gaps?: string): string {
        const fallback = SCOUT_PANEL_TEXTS[key];
        const i18nKey = `scout.${key}`;
        const found = this._lookup ? this._lookup(i18nKey, gaps ?? '') : i18nKey;
        const text = found && found !== i18nKey ? found : fallback;
        return gaps === undefined ? text : text.replace('{gaps}', gaps).replace('{0}', gaps);
    }

    /** 推薦檢核標題後的槽位提示；沒有資料回空字串 */
    private _slotLine(slots: LoadoutSlotGap | undefined): string {
        if (!slots) return '';
        const key = slots.gap > 0 ? 'slotGap' : 'slotInfo';
        const args = [slots.recommended, slots.capacity, slots.gap].map(String);
        const found = this._lookup ? this._lookup(`scout.${key}`, ...args) : '';
        const text = found && found !== `scout.${key}` ? found : SCOUT_PANEL_TEXTS[key];
        return args.reduce((line, value, index) => line.replace(`{${index}}`, value), text);
    }

    /** 推薦檢核說明：有缺口時接上每個缺口的擁有者（最多列 3 人，其餘「等 N 人」） */
    private _loadoutHelpText(intel: ScoutPanelIntel | null, scout: LobbyScout | null): string {
        if (!intel || intel.loadoutGaps.length === 0) return this._text('loadoutHelpDefault');
        const base = this._text('loadoutHelp', intel.loadoutGaps.join('、'));
        const owners = (scout?.gapOwners ?? []).map((group) => this._gapOwnerLine(group));
        return [base, ...owners].join('\n');
    }

    private _gapOwnerLine(group: GapOwnerGroup): string {
        const label = this._gapLabel(group.tag);
        if (group.owners.length === 0) return this._format('gapOwnerNone', GAP_OWNER_TEXTS.gapOwnerNone, label);
        const shown = group.owners.slice(0, GAP_OWNER_SHOWN_LIMIT).map((owner) => {
            const status = this._format(
                owner.status === 'available' ? 'gapOwnerStatusAvailable' : owner.status === 'busy' ? 'gapOwnerStatusBusy' : 'gapOwnerStatusUnavailable',
                owner.status === 'available' ? GAP_OWNER_TEXTS.gapOwnerStatusAvailable : owner.status === 'busy' ? GAP_OWNER_TEXTS.gapOwnerStatusBusy : GAP_OWNER_TEXTS.gapOwnerStatusUnavailable,
            );
            return this._format('gapOwnerEntry', GAP_OWNER_TEXTS.gapOwnerEntry, owner.name, owner.tacticNames.join('、'), status);
        });
        const more = group.owners.length > GAP_OWNER_SHOWN_LIMIT
            ? '、' + this._format('gapOwnerMore', GAP_OWNER_TEXTS.gapOwnerMore, String(group.owners.length))
            : '';
        return this._format('gapOwnerLine', GAP_OWNER_TEXTS.gapOwnerLine, label, shown.join('、') + more);
    }

    /** 以 i18n scout.<key> 取字串並代入 {0}{1}…；查不到就用 fallback 模板 */
    private _format(key: keyof typeof GAP_OWNER_TEXTS, fallback: string, ...args: string[]): string {
        const i18nKey = `scout.${key}`;
        const found = this._lookup ? this._lookup(i18nKey, ...args) : i18nKey;
        if (found && found !== i18nKey) return found;
        return args.reduce((text, arg, index) => text.replace(`{${index}}`, arg), fallback);
    }

    /** 缺口標籤改白話：「破城（攻城門用）」；查不到白話就只顯示標籤本身 */
    private _gapLabel(tag: string): string {
        const plain = TAG_PLAIN[tag];
        if (!plain) return tag;
        const key = `scout.tag.${plain.code}`;
        const hint = this._lookup ? this._lookup(key) : key;
        return `${tag}（${hint && hint !== key ? hint : plain.hint}）`;
    }

    /** 開啟面板；前一輪還沒結束時，前一輪視為暫不出征 */
    ask(scout: LobbyScout, hooks?: ScoutAutofillHooks, quick: ScoutQuickOffer | null = null, troops: ScoutTroops | null = null): Promise<boolean> {
        this.cancel();
        this._scout = scout;
        this._hooks = hooks ?? null;
        this._applied = null;
        this._autofillFailed = false;
        this._quick = quick;
        this._troops = troops;
        this._choseQuick = false;
        return new Promise((resolve) => { this._resolve = resolve; });
    }

    isOpen(): boolean {
        return this._resolve !== null;
    }

    /** 按「出征」：直接出發；兵勢警告已寫在推薦檢核 */
    sortie(): void {
        if (this.isOpen()) this._finish(true);
    }

    /** 按「極速決戰」：關面板並記下玩家選的是極速決戰；這關不能用時不動作（回傳 false） */
    quickSortie(): boolean {
        if (!this.isOpen() || !this._quick?.allowed) return false;
        this._choseQuick = true;
        this._finish(true);
        return true;
    }

    /** 最近一次出征選的是極速決戰 */
    get choseQuick(): boolean { return this._choseQuick; }

    /** 「幫我換上」／「復原」：換上一律由玩家按下才執行，預覽與結果都列出換上與換下的戰法（PROG-2-10135） */
    autofill(): void {
        if (!this.isOpen() || !this._hooks) return;
        if (this._applied) {
            const undone = this._hooks.undo();
            this._scout = undone.scout;
            this._autofillFailed = !undone.ok;
            if (undone.ok) this._applied = null;
            return;
        }
        const preview = this._hooks.preview();
        if (preview.changes.length === 0) return;
        // 必須寫入成功且重讀驗證通過才進「已換上」；失敗不改狀態，只提示
        const applied = this._hooks.apply();
        this._scout = applied.scout;
        this._autofillFailed = !applied.ok;
        if (applied.ok) this._applied = preview;
    }

    isAutofillApplied(): boolean {
        return this._applied !== null;
    }

    private _autofillLines(preview: AutofillPreview): string {
        return preview.changes
            .map((c) => (c.outName === null ? this._text('autofillFill', c.inName) : this._text('autofillSwap', c.inName).replace('{1}', c.outName)))
            .join('、');
    }

    /** 換上區的提示列與按鈕狀態；沒有掛鉤、沒有缺口時整列隱藏 */
    private _autofillView(): { note: string; btn: string; show: boolean } {
        const hidden = { note: '', btn: '', show: false };
        if (!this._hooks || !this._scout) return hidden;
        if (this._applied) {
            if (this._autofillFailed) return { note: this._text('autofillFailed'), btn: this._text('autofillUndo'), show: true };
            return { note: this._text('autofillDone', this._autofillLines(this._applied)), btn: this._text('autofillUndo'), show: true };
        }
        if (this._scout.intel.loadoutGaps.length === 0) return hidden;
        const preview = this._hooks.preview();
        if (preview.changes.length > 0) {
            if (this._autofillFailed) return { note: this._text('autofillFailed'), btn: this._text('autofillBtn'), show: true };
            return { note: this._text('autofillPreview', this._autofillLines(preview)), btn: this._text('autofillBtn'), show: true };
        }
        if (preview.slotsBlocked) return { note: this._text('autofillBlocked'), btn: '', show: false };
        return { note: this._text('autofillNone'), btn: '', show: false };
    }

    /** 「暫不出征」或畫面中止 */
    cancel(): void {
        if (this.isOpen()) this._finish(false);
    }

    getView(): ScoutPanelView {
        const scout = this._scout;
        const intel = scout?.intel ?? null;
        const gaps = (intel?.loadoutGaps ?? []).map((tag) => this._gapLabel(tag)).join('、');
        const state = scout?.hasRecommendation ? intel?.loadoutState ?? null : null;
        const tx = (key: keyof typeof SCOUT_PANEL_TEXTS): string => this._text(key);
        const autofill = this._autofillView();
        // 沒推薦對策就不列槽位提示（與「未指定」行一起收起）
        const slotLine = scout?.hasRecommendation ? this._slotLine(scout.slots) : '';
        const ratio = scoutTroopRatio(this._troops);
        // 核心機制與風險都沒資料（沒情報）：兩欄收起，「尚未偵查」只說一次（接在敵首後）
        const noColumns = (intel?.coreMechanics.length ?? 0) === 0 && (intel?.riskTags.length ?? 0) === 0;
        const noIntelLine = noColumns ? '' : tx('noIntel');
        return {
            texts: {
                scoutTitle: tx('title'),
                scoutEnemyHeading: tx('enemyHeading'),
                // 沒情報時「尚未偵查」由中段置中區一次說完，敵首欄只留敵將名
                scoutEnemyBody: intel?.enemyLeader
                    ? enemyText(intel.enemyLeader)
                    : (noColumns ? '' : tx('noIntel')),
                // 本場天氣接在標題後同一行（沿用既有欄位，不動版面；機制內文已經很長，放內文會被縮到看不清）
                scoutMechanicHeading: scout?.weatherLine ? `${tx('mechanicHeading')}　${scout.weatherLine}` : tx('mechanicHeading'),
                scoutMechanicBody: intel && intel.coreMechanics.length > 0 ? intel.coreMechanics.join('、') : noIntelLine,
                scoutRiskHeading: tx('riskHeading'),
                scoutRiskBody: intel && intel.riskTags.length > 0 ? intel.riskTags.map((tag) => `【${tag}】`).join(' ') : noIntelLine,
                // 槽位提示接在標題後同一行（沿用既有欄位，不動版面）
                scoutLoadoutHeading: slotLine ? `${tx('loadoutHeading')}　${slotLine}` : tx('loadoutHeading'),
                scoutNoIntelBody: noColumns ? tx('noIntel') : '',
                scoutLoadoutHelp: this._loadoutHelpText(intel, scout),
                scoutLoadoutReady: tx('loadoutReady'),
                scoutLoadoutMissing: this._text('loadoutMissing', gaps),
                scoutLoadoutRisk: this._text('loadoutRisk', gaps),
                scoutLoadoutNone: tx('loadoutNone'),
                scoutTroopWarn: ratio === null ? '' : this._quickText('troopsShort', ratio >= 10 ? '10' : ratio.toFixed(1)),
                scoutSortieLabel: tx('sortie'),
                scoutCancelLabel: tx('cancel'),
                scoutQuickLabel: this._quickLabel(),
                scoutAutofillNote: autofill.note,
                scoutAutofillLabel: autofill.btn,
            },
            actives: {
                scoutLoadoutReady: state === 'ready',
                scoutLoadoutMissing: state === 'missing',
                scoutLoadoutRisk: state === 'high-risk',
                // 本關未指定推薦對策：收起這一行（不是玩家能處理的資訊）
                scoutLoadoutNone: false,
                scoutTroopWarn: ratio !== null,
                scoutNoIntelBlock: noColumns,
                // 沒情報時底部補一塊，填掉推薦說明到按鈕之間的空段（有情報不出現）
                scoutNoIntelFoot: noColumns,
                scoutMechanicBlock: !noColumns,
                scoutRiskBlock: !noColumns,
                btnScoutQuick: this._quick?.allowed === true,
                btnScoutAutofill: autofill.show,
            },
            // 出征按鈕任何一態都可按（§2 不鎖死）
            enabled: { btnScoutSortie: true, btnScoutCancel: true },
        };
    }

    private _quickLabel(): string {
        const key = this._quick?.usesWrit ? 'quickWrit' : 'quick';
        return this._quickText(key, String(this._quick?.writCost ?? 0)).replace(/\s*([（(])/, '\n$1');
    }

    private _quickText(key: keyof typeof QUICK_TEXT, value: string): string {
        const found = this._lookup ? this._lookup(`scout.${key}`, value) : '';
        return (found && found !== `scout.${key}` ? found : QUICK_TEXT[key]).replace('{0}', value);
    }

    private _finish(sortie: boolean): void {
        const resolve = this._resolve;
        this._resolve = null;
        this._hooks = null;
        this._applied = null;
        this._autofillFailed = false;
        resolve?.(sortie);
    }
}

/** 僅提供裝備路徑，不虛構玩家持有的戰法或敵軍站位（預設 zh-TW；畫面走 ScoutPanelController 的 i18n 版） */
export function scoutLoadoutHelp(gaps: readonly string[]): string {
    if (gaps.length === 0) return '';
    return SCOUT_PANEL_TEXTS.loadoutHelp.replace('{gaps}', gaps.join('、'));
}
