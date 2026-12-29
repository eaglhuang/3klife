// @spec-source → docs/ui-ux/spec-hub-nurture.md（培育院據點頁）
/**
 * NurtureHubModel — 把遊戲狀態整理成培育院的段落清單（資料層，不依賴 cc）。
 * 只顯示現有資料算得出的狀態；沒有就不顯示。
 *
 * Unity 對照：Presenter 產生 ViewModel，畫面只照著畫。
 */
import { academyCalendarOf, ACADEMY_WEEKS_PER_SEASON } from '../../core/systems/nurture/AcademyCalendar';
import { NURTURE_HUB_LAYOUT as L } from '../kit/UiHubLogic';
import type { HubBadge, HubEntrance, HubSection, HubView } from '../kit/UiHubTypes';
import type { UiText } from '../kit/UiKitTypes';

export type NurtureHubAction = 'nurture' | 'academy' | 'shrine' | 'relationGraph' | 'supportCard';

export interface NurtureHubInput {
    /** 等著選宿命的子嗣人數 */
    unveilCount: number;
    /** 進行中的學府回合；沒在修業給 null */
    academyTurn: number | null;
    shrineReady: boolean;
    /** 鎖著時需要的官職名稱；沒鎖回空字串 */
    lockTitle: (action: NurtureHubAction) => string;
    /** 第一年新流程：學府明年春天才開 */
    academyNextYear?: boolean;
}

const text = (key: string, zhTW: string, ...args: string[]): UiText => ({ key: `ui.hub.nurture.${key}`, zhTW, args });

/** 與開獎・培育畫面的「待選宿命」同一條件 */
export function countPendingFate(roster: readonly { status?: string; fate?: { choice?: unknown } }[]): number {
    return roster.filter((g) => (g.status ?? '').toLowerCase() !== 'dead' && !!g.fate && !g.fate.choice).length;
}

interface SectionSpec {
    action: NurtureHubAction | 'coming';
    title: UiText;
    portrait: string;
    landscape: string;
    people: readonly string[];
    line: UiText;
    /** 段內道具圖（resources 路徑）；沒有就不畫 */
    props?: readonly string[];
}

/** 段落順序＝直拿由上到下、橫拿由左到右，也是「速往」清單的順序 */
const SECTIONS: readonly SectionSpec[] = [
    { action: 'nurture', title: text('unveil', '開獎・培育'), portrait: 'mkt_match', landscape: 'mkt_match', people: ['da-qiao'], line: text('unveil_line', '籤筒備好了，抽一支？'), props: ['life/hub-link/hub_prop_lottery'] },
    { action: 'academy', title: text('academy', '學府'), portrait: 'edu_academy', landscape: 'edu_academy', people: ['zhuge-liang', 'zhao-yun'], line: text('academy_line', '今天講兵法！') },
    { action: 'shrine', title: text('shrine', '祠堂'), portrait: 'gov_dais', landscape: 'gov_dais', people: ['liu-bei'], line: text('shrine_line', '先祖在上……') },
    { action: 'relationGraph', title: text('relation', '關係圖鑑'), portrait: 'gov_library', landscape: 'gov_library', people: ['cai-yan', 'zhou-yu'], line: text('relation_line', '來看看誰和誰有緣') },
    { action: 'supportCard', title: text('support', '支援卡'), portrait: 'mil_armory', landscape: 'mil_armory', people: ['guan-yu'], line: text('support_line', '帶上好幫手吧') },
    { action: 'coming', title: text('coming', '敬請期待'), portrait: 'craft_workshop', landscape: 'craft_workshop', people: ['pang-tong'], line: text('coming_line', '還在蓋，別催～') },
];

interface SectionState { status?: HubEntrance['status']; badge?: HubBadge; pips?: HubEntrance['pips'] }

function stateOf(action: SectionSpec['action'], input: NurtureHubInput): SectionState {
    if (action === 'nurture' && input.unveilCount > 0) {
        return { status: { text: text('unveil_ready', '可開獎 {0} 次', String(input.unveilCount)), tone: 'ready' }, badge: { kind: 'count', value: input.unveilCount } };
    }
    if (action === 'academy' && input.academyTurn !== null) {
        const week = academyCalendarOf(input.academyTurn).currentWeek;
        return {
            status: { text: text('academy_busy', '修業中 {0}／{1}', String(week), String(ACADEMY_WEEKS_PER_SEASON)), tone: 'busy' },
            badge: { kind: 'dot' }, pips: { now: week, total: ACADEMY_WEEKS_PER_SEASON },
        };
    }
    if (action === 'shrine' && input.shrineReady) {
        return { status: { text: text('shrine_ready', '今天可領供奉'), tone: 'ready' }, badge: { kind: 'dot' } };
    }
    if (action === 'coming') return { status: { text: text('coming_status', '雲霧施工中'), tone: 'busy' } };
    return {};
}

function sectionOf(spec: SectionSpec, input: NurtureHubInput, bottomBar: number): HubSection {
    // 每段一律 312；頂部留白與尾端地面由整條長度（edge）處理
    const tall = L.sectionHeight;
    const wide = { portrait: L.portraitWidth / tall, landscape: L.landscapeAspect };
    const y = (at: number): { portrait: number; landscape: number } => ({ portrait: at / tall, landscape: at / tall });
    const sign = y(L.signY);
    // 橫拿整條高＝螢幕高，腳位要放在底欄上緣之上（底欄高＋留白，css px，自下往上算）
    const feet = { portrait: L.feetY / tall, landscape: (L.landscapeCross - bottomBar - L.landscapeFeetGap) / L.landscapeCross };
    const rank = spec.action === 'coming' ? '' : input.lockTitle(spec.action);
    const later = spec.action === 'academy' && !!input.academyNextYear;
    const locked = later || !!rank;
    const spots = spec.people.length > 1 ? L.duo : L.solo;
    // 同一時間只顯示一句：段上有狀態條或鎖定說明，就不帶 NPC 氣泡（兩者同處頭頂，會互疊）
    const state = locked ? {} : stateOf(spec.action, input);
    const strip = locked || !!state.status;
    return {
        id: spec.action,
        title: spec.title,
        art: { portrait: { id: spec.portrait, aspect: wide.portrait }, landscape: { id: spec.landscape, aspect: wide.landscape } },
        gate: locked ? { kind: 'locked', condition: later ? text('academy_next_year', '明年春天開放') : text('locked', '官至「{0}」開放', rank) } : undefined,
        entrances: [{
            id: `hub.nurture.${spec.action}`,
            title: spec.title,
            hit: { portrait: L.hit, landscape: L.hit },
            sign: { portrait: { x: 0.5, y: sign.portrait }, landscape: { x: 0.5, y: sign.landscape } },
            inert: spec.action === 'coming' || undefined,
            ...(locked ? {} : state),
        }],
        props: (spec.props ?? []).map((path) => ({
            id: path,
            path,
            height: L.propHeight / tall,
            at: { portrait: { x: 0.8, y: feet.portrait }, landscape: { x: 0.8, y: feet.landscape } },
        })),
        people: spec.people.map((generalId, i) => ({
            id: generalId,
            generalId,
            height: L.personHeight / tall,
            at: { portrait: { x: spots[i], y: feet.portrait }, landscape: { x: spots[i], y: feet.landscape } },
            facing: i > 0 ? 'left' : 'right',
            bubble: i > 0 || strip ? undefined : spec.line,
        })),
    };
}

export function buildNurtureHubView(input: NurtureHubInput, bottomBar: number): HubView {
    return {
        key: 'hub.nurture', title: text('title', '培育院'), bottomBar,
        edge: { lead: L.pad, tail: L.pad },
        topClear: L.topClear,
        sections: SECTIONS.map((spec) => sectionOf(spec, input, bottomBar)),
    };
}

/** 段 id → 要執行的功能；敬請期待沒有 */
export function nurtureHubActionOf(sectionId: string): NurtureHubAction | null {
    const action = SECTIONS.find((spec) => spec.action === sectionId)?.action;
    return action && action !== 'coming' ? action : null;
}

/** 第一屏看得到前兩段；再下面有紅點的段要提示。沒有就回 null */
export function nurtureHubNews(view: HubView, current: number): { target: string; titles: UiText[] } | null {
    const below = view.sections.slice(Math.max(1, current) + 1).filter((s) => s.entrances.some((e) => !!e.badge));
    return below.length > 0 ? { target: below[0].id, titles: below.map((s) => s.title) } : null;
}
