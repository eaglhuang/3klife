/**
 * DuelSparLaunch — 道場「找人切磋」的入口（與大街圓形選單共用同一個 DuelSparPanel 與同一條流程）。
 * 只負責：名單（可應戰＋接受度文字）、選完對手後跑 runSparFlow、寫回（好感／輕傷）。
 * 預覽開關（PREVIEW＋?qduel=1）由呼叫端用 qDuelEnabled 判斷；這裡不重複判斷。
 */
import type { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { deriveGeneralStage } from '../../../core/systems/GeneralStage';
import { checkDuelInvite } from '../../../core/life/duel/DuelInvite';
import { sparAcceptLevel, sparAcceptRate, sparFamilyChild } from '../../../core/life/duel/DuelSpar';
import { runSparFlow, sparCandidateOf, sparWriteBack, type SparCandidate, type SparSourceGeneral } from '../../../core/life/duel/DuelSparFlow';
import { DUEL_SPAR_ZH } from './DuelSparTextZh';
import { DuelSparPanel } from './DuelSparPanel';

export type SparTranslate = (key: string, ...args: string[]) => string;

/** i18n 缺 key 時退回繁中後備字（與大街入口同一套）。 */
export function sparTranslate(key: string, ...args: string[]): string {
    const v = services().i18n.t(key, ...args);
    if (v && v !== key) return v;
    return (DUEL_SPAR_ZH[key] ?? key).replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');
}

export interface DojoSparRow {
    id: string;
    name: string;
    label: string;
}

/** 受傷中（任務服務 generalStates.injuredUntil）＝輕傷。 */
function markInjured(c: SparCandidate): SparCandidate {
    const s = services().session;
    const until = s.missionService?.getSnapshot()?.generalStates?.[c.general.id]?.injuredUntil;
    if (until !== undefined && s.currentSeasonIndex < until) c.general.injury = 'light';
    return c;
}

/** 家族登記判定（子嗣／養子女免傷）。沒有家族服務時當作非子嗣。 */
function isFamilyChild(id: string): boolean {
    const svc = services().session.familyHost?.service;
    return svc ? sparFamilyChild((x) => svc.get(x), id) : false;
}

/** 名冊武將 → 切磋候選（傷況、子女都判好）；大街與道場共用。 */
export function sparCandidateNow(src: SparSourceGeneral): SparCandidate {
    return markInjured(sparCandidateOf({ ...src, isChild: isFamilyChild(src.id) }, deriveGeneralStage));
}

/** 候選：在城（可派）的武將，每位附上 isChild 與傷況。 */
export function deployableCandidates(): SparCandidate[] {
    return services().session.getDeployableGenerals().map((g) => sparCandidateNow(g as SparSourceGeneral));
}

/**
 * 找人切磋名單的純函式：own＝在城可派武將（已標傷況、isChild）；affinityOf(a,b)＝兩人友誼。
 * 只列 checkDuelInvite 通過者；接受度＝對其他可派武將的平均（友誼/100＋修正），再分三級。
 */
export function dojoSparRowsOf(
    own: readonly SparCandidate[],
    affinityOf: (ownId: string, oppId: string) => number,
    t: SparTranslate,
): DojoSparRow[] {
    const rows: DojoSparRow[] = [];
    for (const target of own) {
        const check = checkDuelInvite(target.general, 'friendly', true);
        if (!check.ok) continue;
        const others = own.filter((c) => c.general.id !== target.general.id);
        if (others.length === 0) continue;
        const rates = others.map((c) => sparAcceptRate(affinityOf(c.general.id, target.general.id), check.acceptDelta));
        const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
        rows.push({ id: target.general.id, name: target.name, label: t(`life.qduel.dojo.accept.${sparAcceptLevel(avg)}`) });
    }
    return rows;
}

/** 名單（session 版）：在城武將經 dojoSparRowsOf。 */
export function dojoSparRows(t: SparTranslate): DojoSparRow[] {
    const s = services().session;
    return dojoSparRowsOf(deployableCandidates(), (a, b) => s.pairAffinity(a, b), t);
}

const PANELS = new WeakMap<Node, DuelSparPanel>();

/** 取得與道場頁同生命週期的切磋面板（頁面銷毀時由 disposeDojoSpar 放掉）。 */
function panelFor(parent: Node): DuelSparPanel {
    let p = PANELS.get(parent);
    if (!p) {
        p = new DuelSparPanel(parent, sparTranslate);
        PANELS.set(parent, p);
    }
    return p;
}

export function disposeDojoSpar(parent: Node): void {
    PANELS.get(parent)?.destroy();
    PANELS.delete(parent);
}

/**
 * 道場「找人切磋」：先列名單選對手，再走同一條單挑流程（atArena＝true）。
 * 任何載圖或流程例外都吞掉並回 null，不讓演出卡住。
 */
export function startDojoSpar(parent: Node): Promise<void> {
    const t = sparTranslate;
    const s = services().session;
    return Promise.resolve()
        .then(async () => {
            const panel = panelFor(parent);
            const rows = dojoSparRows(t);
            const oppId = await panel.pickOpponent(rows);
            if (!oppId) return;
            const all = deployableCandidates();
            const opp = all.find((c) => c.general.id === oppId);
            if (!opp) return;
            const own = all.filter((c) => c.general.id !== oppId);
            if (own.length === 0) return;
            let seed = 0;
            const o = await runSparFlow({
                view: panel.view(),
                runner: panel.runner,
                own,
                opp,
                quota: { consume: () => s.consumeDuelInteraction() },
                quarter: s.currentSeasonIndex,
                atArena: true,
                affinityOf: (ownId) => s.pairAffinity(ownId, oppId),
                seedFor: () => (seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0),
                t,
                onCompleted: (ownId) => s.recordCityActivity(null, 'general', 'sparring', ownId, ownId === s.leadGeneralId),
            });
            // 寫回與大街入口相同：好感走 applyFriendshipAction（每季上限），輕傷走任務服務（同 requestId 冪等）
            const wb = sparWriteBack(o);
            if (!wb.friendship && !wb.injure) return;
            if (wb.friendship) s.applyFriendshipAction('life_auto_greet', oppId);
            if (wb.injure) {
                await s.missionService?.injureGeneral({ requestId: `duel:${seed}:${s.currentSeasonIndex}`, generalId: wb.injure.generalId, seasons: wb.injure.seasons });
            }
            if (s.hasSaveService) await s.save();
        })
        .catch(() => undefined);
}
