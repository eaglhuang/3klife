// @spec-source → 俘虜處置新版型（PROG-2-12465）
/** CaptiveText — 俘虜處置頁新增文字的繁中備援；其餘沿用 PrisonerDisposalController 的 prisonerDisposal.*。申請檔 i18n-requests/PROG-2-12465.json 與此同值。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const CAPTIVE_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.captive.title': '俘虜處置',
    'ui.captive.opt.persuade': '招降',
    'ui.captive.opt.release': '放走',
    'ui.captive.opt.imprison': '關起來',
    'ui.captive.go': '確定處置',
    'ui.captive.chance': '招降機會：{0}',
    'ui.captive.chance.high': '高',
    'ui.captive.chance.mid': '中等',
    'ui.captive.chance.low': '低',
    'ui.captive.chance.none': '不肯投降',
    'ui.captive.line.0': '輸了就是輸了，要怎麼處置，你說吧。',
    'ui.captive.line.1': '下次再打，我可不會輸給你。',
    'ui.captive.line.2': '先說好，我吃得很多，關著我很花錢。',
    'ui.captive.line.3': '你的兵還真能打，我服氣。',
} as const);

export type CaptiveTextKey = keyof typeof CAPTIVE_TEXT;
export type CaptiveT = UxT<CaptiveTextKey>;
export const captiveText = (lookup?: UxLookup): CaptiveT => uxText(CAPTIVE_TEXT, lookup);
