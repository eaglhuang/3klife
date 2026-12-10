// @spec-source → PROG-2-9712（第一年連敗：戰敗結算加軍師敗因診斷與「下一步建議」）
/**
 * DefeatDiagnosis — 戰敗後的軍師敗因診斷（純邏輯，不依賴 cc）
 *
 * 依整場統計挑出最主要的 1～2 條敗因，用口語講給玩家聽，並附一個「下一步建議」：
 *   - replay：打法問題（主將沒出陣、兵派太少、奧義沒放……），照建議再戰一次；
 *   - prepare：實力差距（敵軍明顯較強）或主動撤退，回大廳並直接打開出陣編成。
 * 敗因順序依 PROG-2-9712 模擬結論：主將出陣（全軍攻擊加倍）影響最大，其次是部署額度、奧義。
 *
 * 文字走 tr 參數（PROG-2-11121）：呼叫端傳 battleTr 即走 i18n 四語；未傳則回傳繁中預設字串。
 *
 * Unity 對照：戰後 Analytics 規則表，輸入一場的統計，輸出排序後的提示清單。
 */

import { AMI_TUTOR_CONFIG, counterOfTroop, counterPressure, type AmiDeployRecord } from './AmiDefeatTutor';

/** 翻譯函式簽章與 battleTr 相同：鍵缺譯時回傳 fallback，{0}{1}… 由函式代入 */
export type DefeatTr = (key: string, fallback: string, ...args: (string | number)[]) => string;

const defaultTr: DefeatTr = (_key, fallback, ...args) =>
    fallback.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));

export interface DefeatStats {
    /** 我方經過的回合數 */
    playerTurns: number;
    /** 我方部署的部隊數（不含主將） */
    playerDeploys: number;
    /** 每回合可部署幾隊 */
    deployLimitPerTurn: number;
    /** 主將有沒有出陣過 */
    generalSortied: boolean;
    /** 結束原因（BattleVictoryResolver 的 BattleEndCause）：general＝主將倒下、time-up＝時限到 */
    cause?: string;
    /** 放過幾次奧義 */
    ultimatesUsed: number;
    /** 奧義怒氣滿了卻沒放的回合數 */
    spFullIdleTurns: number;
    /** 敵方部署的部隊數 */
    enemyDeploys: number;
    /** 雙方主將三圍總和（武力＋智力＋統率） */
    playerGeneralStats: number;
    enemyGeneralStats: number;
}

export type DefeatAdvice = 'replay' | 'prepare';

export interface DefeatReason {
    id: 'no-sortie' | 'general-fell' | 'under-deploy' | 'idle-ultimate' | 'outmatched' | 'time-up' | 'close-fight' | 'retreat';
    /** 越大越主要 */
    score: number;
    /** 口語敗因 */
    text: string;
    advice: DefeatAdvice;
    /** 照建議再戰時，開場給玩家的提醒 */
    tip: string;
}

/** 部署額度用不到這個比例就算「兵派太少」 */
const UNDER_DEPLOY_RATE = 0.6;
/** 奧義滿了閒置幾回合以上才算敗因 */
const IDLE_ULTIMATE_TURNS = 2;
/** 敵方兵力或主將三圍是我方幾倍以上算「實力差距」 */
const OUTMATCHED_RATIO = 1.3;

/** 列出所有成立的敗因，依主要程度排序 */
export function listDefeatReasons(s: DefeatStats, tr: DefeatTr = defaultTr): DefeatReason[] {
    const reasons: DefeatReason[] = [];
    if (!s.generalSortied) {
        reasons.push({
            id: 'no-sortie', score: 90, advice: 'replay',
            text: tr('battle.defeat.reason.no_sortie', '主將一直待在後方沒出陣——主將上場全軍攻擊加倍，少了這招很吃虧。'),
            tip: tr('battle.defeat.tip.no_sortie', '軍師提醒：記得讓主將出陣，全軍攻擊會加倍！'),
        });
    } else if (s.cause === 'general') {
        reasons.push({
            id: 'general-fell', score: 85, advice: 'replay',
            text: tr('battle.defeat.reason.general_fell', '主將衝太前面被打倒，全軍跟著潰散。血量剩一半以下就先退到後面。'),
            tip: tr('battle.defeat.tip.general_fell', '軍師提醒：主將血量剩一半以下就別硬衝，先讓部隊頂著。'),
        });
    }
    const turns = Math.max(1, s.playerTurns);
    const capacity = turns * Math.max(1, s.deployLimitPerTurn);
    const deployRate = s.playerDeploys / capacity;
    if (deployRate < UNDER_DEPLOY_RATE) {
        const avg = (s.playerDeploys / turns).toFixed(1).replace(/\.0$/, '');
        reasons.push({
            id: 'under-deploy', score: Math.round(50 + 40 * (1 - deployRate)), advice: 'replay',
            text: tr('battle.defeat.reason.under_deploy', '兵派太少：每回合能派 {0} 隊，平均只派了 {1} 隊，路上被敵軍以多打少。', s.deployLimitPerTurn, avg),
            tip: tr('battle.defeat.tip.under_deploy', '軍師提醒：每回合能派 {0} 隊，盡量派滿，別讓空路被打穿。', s.deployLimitPerTurn),
        });
    }
    if (s.spFullIdleTurns >= IDLE_ULTIMATE_TURNS) {
        reasons.push({
            id: 'idle-ultimate', score: 55 + Math.min(15, s.spFullIdleTurns * 3), advice: 'replay',
            text: tr('battle.defeat.reason.idle_ultimate', '奧義怒氣滿了 {0} 回合都沒放，等於白白浪費一張王牌。', s.spFullIdleTurns),
            tip: tr('battle.defeat.tip.idle_ultimate', '軍師提醒：怒氣滿了就放奧義，留著不會變多。'),
        });
    }
    const troopRatio = s.enemyDeploys / Math.max(1, s.playerDeploys);
    const statRatio = s.enemyGeneralStats / Math.max(1, s.playerGeneralStats);
    if (statRatio >= OUTMATCHED_RATIO || (troopRatio >= OUTMATCHED_RATIO && deployRate >= UNDER_DEPLOY_RATE)) {
        const ratio = Math.max(statRatio, troopRatio);
        reasons.push({
            id: 'outmatched', score: Math.round(50 + Math.min(40, (ratio - 1) * 50)), advice: 'prepare',
            text: statRatio >= OUTMATCHED_RATIO
                ? tr('battle.defeat.reason.outmatched_general', '敵將實力約是我方主將的 {0} 倍，硬拚吃虧，先回去培養武將再來。', statRatio.toFixed(1))
                : tr('battle.defeat.reason.outmatched_troops', '敵軍兵力約是我方的 {0} 倍，先回去補兵、整備編成再來。', troopRatio.toFixed(1)),
            tip: '',
        });
    }
    if (s.cause === 'time-up') {
        reasons.push({
            id: 'time-up', score: 55, advice: 'replay',
            text: tr('battle.defeat.reason.time_up', '打得太保守，時限到了還沒攻破敵陣。兵派滿、主將上場才能在時限內打穿。'),
            tip: tr('battle.defeat.tip.time_up', '軍師提醒：這關有回合時限，要主動進攻。'),
        });
    }
    if (reasons.length === 0) {
        reasons.push({
            id: 'close-fight', score: 10, advice: 'replay',
            text: tr('battle.defeat.reason.close_fight', '雙方差距不大，換一條主攻路線、集中兵力再試一次。'),
            tip: tr('battle.defeat.tip.close_fight', '軍師提醒：試著換一條主攻路線。'),
        });
    }
    return reasons.sort((a, b) => b.score - a.score);
}

/** 結算畫面要顯示的敗因：最多 2 條 */
export function diagnoseDefeat(s: DefeatStats, tr: DefeatTr = defaultTr): DefeatReason[] {
    return listDefeatReasons(s, tr).slice(0, 2);
}

export interface RetreatStats {
    playerDeploys: readonly AmiDeployRecord[];
    enemyDeploys: readonly AmiDeployRecord[];
    /** 雙方主將三圍總和（武力＋智力＋統率） */
    playerGeneralStats: number;
    enemyGeneralStats: number;
}

const COUNTER_FALLBACK_NAME: Readonly<Record<string, string>> = {
    cavalry: '騎兵', infantry: '步兵', shield: '盾兵', archer: '弓兵', pikeman: '槍兵',
};

/**
 * 主動撤退的一句建議（PROG-2-11134）：依序看戰力（敵我主將三圍）、兵種相剋、派兵數量，都不明顯就請玩家調整陣容。
 * 一律導向整備（advice='prepare'）。troopName 由呼叫端把兵種代號翻成顯示名稱。
 */
export function retreatAdvice(
    s: RetreatStats,
    tr: DefeatTr = defaultTr,
    troopName: (type: string) => string = (type) => COUNTER_FALLBACK_NAME[type] ?? type,
): DefeatReason {
    const reason = (text: string): DefeatReason => ({ id: 'retreat', score: 50, advice: 'prepare', text, tip: '' });
    const statRatio = s.enemyGeneralStats / Math.max(1, s.playerGeneralStats);
    if (statRatio >= OUTMATCHED_RATIO) {
        return reason(tr('battle.defeat.retreat.power', '敵將實力約是我方主將的 {0} 倍，換一位更強的主將再出陣。', statRatio.toFixed(1)));
    }
    const t = AMI_TUTOR_CONFIG.thresholds;
    const pressure = s.playerDeploys.length >= t.counterMinDeploys
        ? counterPressure({ ...s, playerRank: 0, enemyRank: 0, enemyGeneralName: '' })
        : null;
    if (pressure && pressure.share >= t.counterNetShare) {
        const answer = counterOfTroop(pressure.theirs);
        if (answer) {
            return reason(tr('battle.defeat.retreat.counter', '你的{0}被敵軍{1}剋住了，下次改派{2}。', troopName(pressure.ours), troopName(pressure.theirs), troopName(answer)));
        }
    }
    const troopRatio = s.enemyDeploys.length / Math.max(1, s.playerDeploys.length);
    if (troopRatio >= OUTMATCHED_RATIO) {
        return reason(tr('battle.defeat.retreat.troops', '敵軍派兵約是我方的 {0} 倍，整備好陣容，下次把兵派滿。', troopRatio.toFixed(1)));
    }
    return reason(tr('battle.defeat.retreat.steady', '雙方差距不大，調整一下出陣陣容，換條主攻路線再戰。'));
}

/** 敗因寫進結算明細的行（「軍師診斷：……」歸到戰況區；行首字與 ResultDetailSections 的戰況行首共用鍵） */
export function defeatDiagnosisLines(reasons: readonly DefeatReason[], tr: DefeatTr = defaultTr): string[] {
    const head = tr('battle.defeat.diagnosis_head', '軍師診斷');
    return reasons.map((reason) => `${head}：${reason.text}`);
}

/** 「下一步建議」按鈕文字 */
export function defeatAdviceLabel(advice: DefeatAdvice, tr: DefeatTr = defaultTr): string {
    return advice === 'prepare'
        ? tr('battle.defeat.advice.prepare', '回去整備')
        : tr('battle.defeat.advice.replay', '照建議再戰');
}

/** 按了「回去整備」：回到大廳後要直接打開出陣編成（大廳取用一次即清空，PROG-2-11134） */
let pendingLobbyPrepare = false;

export function queueLobbyPrepare(): void {
    pendingLobbyPrepare = true;
}

export function consumeLobbyPrepare(): boolean {
    const pending = pendingLobbyPrepare;
    pendingLobbyPrepare = false;
    return pending;
}

/** 照建議再戰時，下一場開場要顯示的提醒（重打流程取用一次即清空） */
let pendingBattleTip: string | null = null;

export function queueBattleTip(tip: string): void {
    pendingBattleTip = tip.trim().length > 0 ? tip : null;
}

export function consumeBattleTip(): string | null {
    const tip = pendingBattleTip;
    pendingBattleTip = null;
    return tip;
}
