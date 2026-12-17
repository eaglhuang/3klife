// @spec-source → 出征編制頁新版型（PROG-2-12459），設計圖 ux-v4 ux_c_deploy_*_v4
/** DeployFormationText — 出征編制頁的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12459.json 與這張表同值（測試會比對）。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const DEPLOY_FORMATION_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.deployForm.title': '出征編制',
    'ui.deployForm.sub': '主將：{0}',
    'ui.deployForm.enemy': '敵軍：{0}',
    'ui.deployForm.advice': '建議：{0}',
    'ui.deployForm.empty': '＋ 選武將',
    'ui.deployForm.role.commander': '主將',
    'ui.deployForm.troops': '兵力 {0}',
    'ui.deployForm.btn.go': '出征',
    'ui.deployForm.btn.best': '一鍵最佳',
    'ui.deployForm.unit.INFANTRY': '步兵',
    'ui.deployForm.unit.ARCHER': '弓兵',
    'ui.deployForm.unit.PIKE': '槍兵',
    'ui.deployForm.unit.SHIELD': '盾兵',
    'ui.deployForm.unit.CAVALRY': '騎兵',
    'ui.deployForm.unit.NAVY': '水軍',
    'ui.deployForm.unit.SIEGE': '攻城',
    'ui.deployForm.unit.MEDIC': '醫護',
} as const);

export type DeployFormationTextKey = keyof typeof DEPLOY_FORMATION_TEXT;
export type DeployFormationT = UxT<DeployFormationTextKey>;
export function deployFormationText(lookup?: UxLookup): DeployFormationT { return uxText(DEPLOY_FORMATION_TEXT, lookup); }
