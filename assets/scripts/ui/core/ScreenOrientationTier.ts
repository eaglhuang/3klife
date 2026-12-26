// @spec-source → 直式大廳 B 版（總 PM 12/16 裁決）：畫面三級＋「請轉橫」遮罩
// 純邏輯、不碰 cc：資料檔 resources/data/screen-orientation-tiers.json（鍵＝Canvas 子節點名稱）。
import tiersJson from '../../../resources/data/screen-orientation-tiers.json';

/** portrait＝直拿可用；scalable＝橫式整頁縮放顯示（不擋）；landscape＝需橫式（直拿時擋住） */
export type ScreenTier = 'portrait' | 'scalable' | 'landscape';

const VALID: readonly ScreenTier[] = ['portrait', 'scalable', 'landscape'];

export function parseTierTable(raw: unknown): Record<string, ScreenTier> {
    const out: Record<string, ScreenTier> = {};
    const tiers = (raw as { tiers?: Record<string, unknown> } | null)?.tiers ?? {};
    for (const k of Object.keys(tiers)) {
        const v = tiers[k];
        if (VALID.includes(v as ScreenTier)) out[k] = v as ScreenTier;
    }
    return out;
}

export const SCREEN_TIERS: Readonly<Record<string, ScreenTier>> = parseTierTable(tiersJson);

/** 沒標級的畫面一律當可縮放：漏標最多字小，不能把流程卡住（總 PM 12/17） */
export function tierOf(hostName: string, table: Readonly<Record<string, ScreenTier>> = SCREEN_TIERS): ScreenTier {
    return table[hostName] ?? 'scalable';
}

/** 直拿時，啟用中的宿主裡第一個「需橫式」的名稱；沒有則 null。橫屏永遠 null。 */
export function findLandscapeOnlyHost(activeHostNames: readonly string[], orientation: 'portrait' | 'landscape', table: Readonly<Record<string, ScreenTier>> = SCREEN_TIERS): string | null {
    if (orientation !== 'portrait') return null;
    for (const n of activeHostNames) if (tierOf(n, table) === 'landscape') return n;
    return null;
}

/**
 * 大廳殿在最上層、沒有子畫面或彈窗時 Canvas 上會啟用的節點；其餘啟用中的宿主都代表「玩家正看著別的東西」。
 * AvatarTalkBubble＝武將閒聊泡泡，會自己消失；不列進來的話，泡泡出現時轉向，按鈕會疊著等到泡泡消失才重排。
 */
const HALL_IDLE_HOSTS: ReadonlySet<string> = new Set(['Camera', 'SubLabel', 'Background', 'TreasuryStatusWidget', 'HonorWallEntry', '__ui-backdrop', 'LobbyMainHost', 'SeasonHudHost', 'CityHubHost', 'DeckSelectHost', 'LeadSelectHost', 'LobbyHallHost', 'StreetEntryButton', 'LobbyRankingEntryButton', 'BtnMindMailbox', 'Year1GoalsHost', 'LordInteractionHost', 'ToastContainer', 'RotateToLandscapeHost', 'PortraitMenuHost', 'AvatarTalkBubble', 'TodayThreeHost', 'NetworkStatusHost']);

/** 啟用中的宿主是否全是殿內常駐節點（此時方向改變直接重載大廳不會丟東西） */
export function isHallIdle(activeHostNames: readonly string[]): boolean {
    return activeHostNames.every((n) => HALL_IDLE_HOSTS.has(n));
}

/**
 * Whether the hall may switch to the design size of `to` right now. Applying it while the hall cannot be reloaded
 * draws the old layout inside the new design size (overlapping panels), so the old design is kept instead.
 * Exception: a landscape-only screen asked the player to rotate, so rotating must take effect.
 * `rebuildsInPlace`: when the topmost open screen (names are in sibling order) re-mounts its own layout on rotation
 * (sortie setup etc.), the design size follows even if other screens are open underneath; it needs the change event
 * to fire. The hall behind reloads once they are closed.
 */
export function mayApplyHallOrientation(hallReady: boolean, activeHostNames: readonly string[], to: 'portrait' | 'landscape', table: Readonly<Record<string, ScreenTier>> = SCREEN_TIERS, rebuildsInPlace: (hostName: string) => boolean = () => false): boolean {
    const blockers = activeHostNames.filter((n) => !HALL_IDLE_HOSTS.has(n));
    const top = blockers[blockers.length - 1];
    // 看得到的是最上面那頁：它會自己換版面就放行，下面蓋住的頁面（例如還沒選完的出身頁）不擋
    if (top !== undefined && rebuildsInPlace(top)) return true;
    if (hallReady && top === undefined) return true;
    return to === 'landscape' && activeHostNames.some((n) => tierOf(n, table) === 'landscape');
}

/**
 * 開場流程中能不能換設計尺寸：只有最上面那頁自己會換版面（例如首戰前的出征編制）才放行，其餘開場步驟照舊按住。
 * 只管設計尺寸；大廳重載在開場中一律不准（由呼叫端擋），步驟不會丟。
 */
export function mayRotateDuringOpening(activeHostNames: readonly string[], rebuildsInPlace: (hostName: string) => boolean): boolean {
    const blockers = activeHostNames.filter((n) => !HALL_IDLE_HOSTS.has(n));
    const top = blockers[blockers.length - 1];
    return top !== undefined && rebuildsInPlace(top);
}

export interface HallRotationState {
    /** The hall page itself has been built and opened; background panels may still be mounting */
    readonly hallShown: boolean;
    readonly openingInProgress: boolean;
    /** A season roll-over is running or event / reward windows are queued: a reload would drop them */
    readonly flowBusy: boolean;
    readonly activeHostNames: readonly string[];
}

/** hold＝按住舊版面；switch＝大廳閒置，換版面並重載；rules＝有東西開著或開場中，照原本的分級規則 */
export type HallRotationMove = 'hold' | 'switch' | 'rules';

export function decideHallRotation(s: HallRotationState): HallRotationMove {
    if (s.openingInProgress || !isHallIdle(s.activeHostNames)) return 'rules';
    return s.hallShown && !s.flowBusy ? 'switch' : 'hold';
}

/** Whether the lobby may reload for a rotation now: mounts finished, no opening step running, nothing but the hall on screen. */
export function canReloadHall(mountsDone: boolean, openingInProgress: boolean, activeHostNames: readonly string[]): boolean {
    return mountsDone && !openingInProgress && isHallIdle(activeHostNames);
}
