// @spec-source → 學府訓練畫面重設計規格書.md (doc_spec_1547)；academy-ux-1205/01-academy-home 設計稿（PROG-2-11370）
/**
 * AcademyHomeView — 修業主畫面羊皮紙版新增的文字與進度條（純邏輯，不依賴 cc）
 *
 * 只產出主畫面設計稿多出來的欄位（學子面板、五維面板標題與偏向、引導官名、本季事件標籤、
 * 回合進度條、下一回合鈕字），由 sessionView 併入原本的 texts／fills。節點 id 見 academy-session-main.json。
 * 缺語系 key 時退回本檔的 zh-TW 預設。
 */
import { ACADEMY_STAT_BIAS_PCT, ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, type AcademyId, type AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import type { AcademyFlowTextLookup } from './AcademyFlowView';

export const ACADEMY_HOME_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.ux.student_title': '學子',
    'ui.academy.ux.mood_title': '心情',
    'ui.academy.ux.energy_line': '精力 {0} / {1}',
    'ui.academy.ux.five_stats': '五維能力',
    'ui.academy.ux.age_status': '{0} 歲 ・ 學府學子',
    'ui.academy.ux.bias_line': '潁川書院偏向：{0}（五維上限 500，總量上限 2000）',
    'ui.academy.ux.guide_name': '阿米',
    'ui.academy.ux.season_event_title': '本季事件',
    'ui.academy.ux.next_turn': '下一回合',
    'ui.academy.ux.stat_short.str': '力',
    'ui.academy.ux.stat_short.int': '智',
    'ui.academy.ux.stat_short.lea': '統',
    'ui.academy.ux.stat_short.pol': '政',
    'ui.academy.ux.stat_short.cha': '魅',
};

export const ACADEMY_MOOD_IDS: readonly string[] = ['EXCELLENT', 'GOOD', 'NORMAL', 'LOW'];

export interface AcademyHomeInput {
    snapshot: Readonly<AcademyStateSnapshot>;
    childName: string;
    academyId: AcademyId;
    turnShown: number;
    /** 心情四檔的在地化名稱（id → 文字），由 sessionView 用既有鍵提供 */
    moodLabels: Readonly<Record<string, string>>;
    mode: 'idle' | 'settling' | 'interrupt' | 'graduated';
}

export interface AcademyHomeView {
    texts: Record<string, string>;
    fills: Record<string, number>;
}

function uxText(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_HOME_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

export function academyHomeView(input: Readonly<AcademyHomeInput>, lookup: AcademyFlowTextLookup): AcademyHomeView {
    const s = input.snapshot;
    const energyMax = s.energyMax ?? 100;
    const bias = ACADEMY_STAT_BIAS_PCT[input.academyId];
    const biasNames = ACADEMY_STAT_KEYS.filter((k) => (bias[k] ?? 0) > 0)
        .map((k) => uxText(lookup, `ui.academy.ux.stat_short.${k}`)).join('、');
    const age = s.childAge ?? 0;
    const texts: Record<string, string> = {
        acStudentTitle: uxText(lookup, 'ui.academy.ux.student_title'),
        acStudentName: input.childName,
        acStudentAge: age > 0 ? uxText(lookup, 'ui.academy.ux.age_status', age) : '',
        acMoodTitle: uxText(lookup, 'ui.academy.ux.mood_title'),
        acSessEnergy: uxText(lookup, 'ui.academy.ux.energy_line', s.energy, energyMax),
        acStatTitle: uxText(lookup, 'ui.academy.ux.five_stats'),
        acStatBias: biasNames ? uxText(lookup, 'ui.academy.ux.bias_line', biasNames) : '',
        acGuideName: uxText(lookup, 'ui.academy.ux.guide_name'),
        acMarqueeTag: uxText(lookup, 'ui.academy.ux.season_event_title'),
    };
    for (const id of ACADEMY_MOOD_IDS) texts[`acMoodChip_${id}`] = input.moodLabels[id] ?? id;
    // 結算中這顆鈕是「下一回合」；結業時沿用原本的「確認」
    if (input.mode === 'settling') texts.acConfirmLabel = uxText(lookup, 'ui.academy.ux.next_turn');
    return { texts, fills: { acTurnFill: Math.max(0, Math.min(1, input.turnShown / ACADEMY_TOTAL_TURNS)) } };
}
