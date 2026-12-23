// @spec-source → 學府修業主畫面（巡檢-2218）；派工 12/17 傳承組；PROG-2-12624 訓練結算動畫與說明鈕
/**
 * AcademySessionPage — 學府修業主畫面的接線函式（開關預設關）。
 *
 * 開關 ACADEMY_SESSION_COREUX_ON 為 false 時回 null，舊修業畫面照走。
 * 休息／修習交給宿主執行，完成後宿主可再呼叫 page.render() 重畫；暫離會關閉本頁並通知宿主。
 * 接點由 a0ad 統一插入（見 N\大廳接點-1217.md）。
 *
 * 訓練結算動畫（PROG-2-12624）：按「修習」後，宿主狀態一改變就開始「+N」飄字。狀態由 SessionTrainFx 管，
 * 時間由 cc tween 推進，每一幀重畫一次（數字條跟著加）。連點、休息、其他按鈕、暫離都先取消舊動畫：
 * 舊的 tween 回呼看到代數不符就直接返回，飄字節點一併銷毀，不會殘留或重複觸發。
 * 右上「？」開說明面板，開著時其他按鈕不動作。
 */
import { Color, Label, Node, Tween, tween, UIOpacity, UITransform } from 'cc';
import { ACADEMY_MOBILE_UI_ON, type AcademyMobileData, type AcademyStatKey, type LessonSceneHandle, type LessonSceneInput } from './AcademyMobileTypes';
import { academyMobileEligible, academyMobileScreen, type MobileArt } from './AcademyMobileLayout';
import { MobileRainbowFx } from './AcademyMobileFx';
import { academyMobilePanelScreen } from './AcademyMobilePanels';
import { courseIconOf, sceneOf, studentHeroOf } from './AcademyMobileArt';
import { openAcademyLessonScene } from './AcademyMobileLessonScene';
import { splitLessonGain, type LessonMentorInput } from './AcademyLessonSplit';
import { academySessionScreen, type AcademySessionFxView, type SessionChipAnchor } from './AcademySessionLayout';
import { academySessionPageView, sessionText, type AcademySessionInput, type SessionTextLookup } from './AcademySessionPageModel';
import { resolveTrainResult, SessionTrainFx, type TrainResultSnapshot, type TrainVerdict } from './AcademySessionTrainFx';
import type { IAcademyTrainFx } from '../../core/systems/nurture/AcademyCoursePlacement';
import { sessionHelpModel, sessionTextLookup } from './AcademySessionHelp';
import { UxPage, type UxPageSize } from './UxPage';
import type { UxFrame } from './UxDraw';
import { UX_TEXT } from './UxStyle';
import { toggleAcademyHelp } from '../core/AcademyHelpButton';

/** 總開關：預設關 */
export const ACADEMY_SESSION_COREUX_ON = false;
/** 學府上課直屏旗標：預設開（第40版無頭驗收通過）；關閉時 LobbyScene 走原 ui-spec 畫面，行為不變 */
export const ACADEMY_SESSION_PORTRAIT_ON = true;

export interface AcademySessionPageHost {
    /** 從現有修業狀態取要顯示的內容 */
    load(): AcademySessionInput;
    /** 譯文查詢（沒有就回 undefined，用中文備援） */
    lookup: SessionTextLookup;
    /**
     * 按「休息」「修習」或頁面上其他按鈕（課程卡 course:<stat>、商店 shop／shop:<節點>、確認 confirm、
     * 事件 eventA／eventB、打斷 interrupt、清談 card:<i>／debate／skip／decline、祈禱 prayerOk）：
     * 宿主執行並更新狀態，之後頁面會重畫（PROG-2-12520）
     */
    onAct(action: string): void;
    /** 最近一次訓練的真實結果（宿主由 sessionReadout.lastTrainFx 讀）；沒有接就不顯示判語 */
    lastTrain?: () => IAcademyTrainFx | null;
    /** 按「暫離（進度保留）」：關閉本頁 */
    onLeave(): void;
    onClosed?: () => void;
    bringToFront?: (node: Node) => void;
}

/** 飄字節點：每個增加的維度一個；動畫期間重用，動畫結束、取消或離頁時銷毀 */
interface TrainGhost { node: Node; opacity: UIOpacity; label: Label; index: number; stat: string }

/** 「+N」的數字：宿主的增量文字是 "+3" 這種格式（見 AcademySessionExtra 的 deltasOf） */
function amountOfDelta(text: string): number {
    const n = Number(text.replace(/^\+/, ''));
    return Number.isFinite(n) ? n : 0;
}

/** 手機版圖路徑：正式用 AcademyMobileArt */
const MOBILE_ART: MobileArt = { sceneOf, courseIconOf, studentHeroOf };

/** 按下訓練當下的快照：結算後陪練名單會變，演出要用訓練前的人與數字 */
interface MobileTrainPre {
    mobile: AcademyMobileData;
    stat: AcademyStatKey;
    name: string;
    before: number;
    base: number;
    mentors: LessonMentorInput[];
    /** 訓練前的心情（結算後的心情由 input.extra.mood 取得） */
    mood: { id: string; label: string } | null;
}

/** 訓練前快照：從目前選中的課取預估；沒選課、沒手機版資料回 null */
function captureTrainPre(input: AcademySessionInput): MobileTrainPre | null {
    const m = input.extra?.mobile;
    const sel = input.extra?.courses.find((c) => c.selected);
    if (!m || !sel) return null;
    const c = m.courses.find((x) => x.stat === sel.stat);
    if (!c) return null;
    return {
        mobile: m, stat: c.stat, name: c.name,
        before: m.stats.find((x) => x.stat === c.stat)?.value ?? 0,
        // 不含陪練的基礎量：預估已含加成，倒推只用來分配畫面數字，實際總量用引擎結果
        base: Math.round((c.gain * 100) / (100 + Math.max(0, c.bonusPct))),
        mentors: c.mentors.map((x) => ({ id: x.id, name: x.name, burst: x.burst, bonusPct: x.bonusPct })),
        mood: input.extra?.mood ? { id: input.extra.mood.id, label: input.extra.mood.label } : null,
    };
}

export function openAcademySessionPage(parent: Node, host: AcademySessionPageHost, enabled: boolean = ACADEMY_SESSION_COREUX_ON): UxPage | null {
    if (!enabled) return null;

    const fx = new SessionTrainFx();
    let helpOpen = false;
    /** 按下修習時的宿主狀態快照；狀態一改變，表示這次訓練結果已到，才開始動畫 */
    let pendingTrain: string | null = null;
    let ghosts: TrainGhost[] = [];
    /** 進行中的 tween 目標（停止時用它找回） */
    let clock: { ms: number } | null = null;
    /** 按下修習當下的結果（用來分辨新舊：同一回合的殘留不採用） */
    let pendingBefore: TrainResultSnapshot | null = null;
    /** 本次訓練的判語；任何動作都會清掉，讀檔重進頁面一開始就是 null */
    let verdict: TrainVerdict = null;

    /** 手機版狀態：選單展開、這一刻是否走手機版、按下訓練時的快照、上課演出 */
    let menuOpen = false;
    let mobileNow = false;
    /** 手機版覆蓋面板（商店、選單、清談手牌、外出結果、說明）這一刻是否走手機版 */
    let overlayNow = false;
    let inDraw = false;
    let trainPre: MobileTrainPre | null = null;
    /** 演出播放中顯示的訓練前資料（播完才換成新數字與後續彈窗） */
    let frozen: AcademyMobileData | null = null;
    let lesson: LessonSceneHandle | null = null;
    let lessonActive = false;
    let rainbowFx: MobileRainbowFx | null = null;

    const flowLookup = (key: string): string => host.lookup(key) ?? key;
    const text = sessionTextLookup(flowLookup);

    const clearGhosts = (): void => {
        for (const g of ghosts) if (g.node.isValid) g.node.destroy();
        ghosts = [];
    };

    const stopClock = (): void => {
        if (clock) Tween.stopAllByTarget(clock);
        clock = null;
    };

    /** 收掉上課演出（離頁、切橫式、返回、頁面銷毀）；不再觸發 onDone */
    const disposeLesson = (): void => {
        lessonActive = false;
        frozen = null;
        const h = lesson;
        lesson = null;
        if (h) { try { h.dispose(); } catch (err) { console.warn('[AcademySessionPage] 上課演出 dispose 失敗', err); } }
    };
    const disposeMobileFx = (): void => {
        const fxLayer = rainbowFx;
        rainbowFx = null;
        if (fxLayer) { try { fxLayer.destroy(); } catch (err) { console.warn('[AcademySessionPage] 蓄勢爆發動態收掉失敗', err); } }
    };

    /** 演出播完或跳過：顯示新數值與後續彈窗 */
    const finishLesson = (): void => {
        lessonActive = false;
        frozen = null;
        const h = lesson;
        lesson = null;
        if (h) { try { h.dispose(); } catch (err) { console.warn('[AcademySessionPage] 上課演出 dispose 失敗', err); } }
        if (!inDraw) page.render();
    };

    /** 引擎已結算：用訓練前快照與引擎結果開演出；演出丟例外就當作播完 */
    const startLesson = (input: AcademySessionInput, pre: MobileTrainPre, failed: boolean, deltas: { stat: string; amount: number }[]): void => {
        const post = input.extra?.mobile ?? pre.mobile;
        const total = failed ? 0 : (deltas.find((d) => d.stat === pre.stat)?.amount ?? 0);
        const T = (key: string, fallback: string): string => sessionText(host.lookup, `ui.academy.mobile.${key}`, fallback);
        const after = post.stats.find((x) => x.stat === pre.stat)?.value ?? pre.before + total;
        const lessonInput: LessonSceneInput = {
            studentId: post.studentId,
            studentName: post.studentName,
            stat: pre.stat,
            title: pre.name,
            failed,
            split: splitLessonGain(pre.stat, total, pre.base, pre.mentors),
            extraGains: deltas.filter((d) => d.stat !== pre.stat && d.amount > 0).map((d) => ({ stat: d.stat as AcademyStatKey, amount: d.amount })),
            before: pre.before,
            after,
            cap: post.statCap,
            texts: { skip: T('skip', '跳過'), speed: T('speed', '加速'), failed: T('missed', '這次沒練成'), burst: T('burst', '蓄勢爆發'), statName: pre.name },
            // 心情：訓練前快照與結算後的心情都有才填入；缺一邊就不畫
            ...(pre.mood && input.extra?.mood ? { mood: { before: pre.mood, after: { id: input.extra.mood.id, label: input.extra.mood.label } } } : {}),
        };
        frozen = pre.mobile;
        lessonActive = true;
        let finishedEarly = false;
        try {
            const handle = openAcademyLessonScene(page.node, lessonInput, () => { finishedEarly = true; finishLesson(); });
            if (finishedEarly) { try { handle.dispose(); } catch { /* 已播完 */ } } else lesson = handle;
        } catch (err) {
            console.warn('[AcademySessionPage] 上課演出失敗，直接當作播完', err);
            finishLesson();
        }
    };

    /** 取消進行中的結算動畫：作廢代數、停 tween、清飄字；之後舊回呼都不再動畫面 */
    const cancelFx = (): void => {
        disposeLesson();
        trainPre = null;
        fx.cancel();
        pendingTrain = null;
        pendingBefore = null;
        verdict = null;
        stopClock();
        clearGhosts();
    };

    /** 依目前的錨點排飄字（與 UxPainter._place 同一套座標換算），並套用這一刻的上升量與透明度 */
    const syncGhosts = (root: Node, frame: UxFrame, anchors: SessionChipAnchor[]): void => {
        if (!fx.running) { clearGhosts(); return; }
        if (ghosts.length === 0) {
            fx.deltas.forEach((d, index) => {
                if (!anchors.some((a) => a.stat === d.stat)) return;
                const node = new Node('TrainDeltaFx');
                node.layer = root.layer;
                node.addComponent(UITransform);
                const label = node.addComponent(Label);
                label.isBold = true;
                label.color = new Color().fromHEX(UX_TEXT.red);
                label.horizontalAlign = Label.HorizontalAlign.LEFT;
                label.verticalAlign = Label.VerticalAlign.CENTER;
                const opacity = node.addComponent(UIOpacity);
                root.addChild(node);
                ghosts.push({ node, opacity, label, index, stat: d.stat });
            });
        }
        for (const g of ghosts) {
            const a = anchors.find((x) => x.stat === g.stat);
            const st = fx.chipState(g.index);
            if (!a || !st) { g.node.active = false; continue; }
            const baseX = a.x + a.w / 2 - frame.w / 2;
            const baseY = frame.h / 2 - (a.y + a.h / 2);
            g.node.getComponent(UITransform)!.setContentSize(a.w, a.h);
            g.label.string = `+${fx.deltas[g.index].amount}`;
            g.label.fontSize = a.size;
            g.label.lineHeight = Math.round(a.size * 1.25);
            g.node.active = true;
            g.node.setPosition(baseX, baseY + st.rise, 0);
            g.opacity.opacity = Math.round(255 * st.alpha);
        }
    };

    /** 開始 tween 推進時間；每一步交給 onTrainTick，舊代數的回呼直接忽略 */
    const startClock = (): void => {
        stopClock();
        const gen = fx.generation;
        const clk = { ms: 0 };
        clock = clk;
        const totalMs = fx.totalMs;
        tween(clk)
            .to(totalMs / 1000, { ms: totalMs }, { onUpdate: () => onTrainTick(gen, clk.ms) })
            .start();
    };

    const onTrainTick = (gen: number, ms: number): void => {
        if (gen !== fx.generation) return;
        fx.tick(ms);
        if (!fx.running) stopClock();
        page.render();
    };

    /** 讀宿主給的最近結果，轉成比對用的最小形狀 */
    const readLast = (): TrainResultSnapshot | null => {
        const last = host.lastTrain?.() ?? null;
        return last ? { turn: last.turn, failed: last.failed } : null;
    };

    /** 宿主狀態已改變且有待處理的修習：只採用本次的真實結果（失敗／已達上限），再依增量開始動畫 */
    const syncTrainResult = (input: AcademySessionInput): void => {
        if (pendingTrain === null) return;
        if (JSON.stringify(input) === pendingTrain) return;
        const before = pendingBefore;
        pendingTrain = null;
        pendingBefore = null;
        const deltas = (input.extra?.trainDeltas ?? []).map((d) => ({ stat: d.stat, amount: amountOfDelta(d.text) }));
        const res = resolveTrainResult(before, readLast(), deltas.length);
        verdict = res.verdict;
        const pre = trainPre;
        trainPre = null;
        if (pre && mobileNow) {
            // 手機版：演出取代舊的「+N」飄字
            startLesson(input, pre, res.failed, deltas);
            return;
        }
        fx.start(deltas, res.failed);
        if (fx.running) startClock();
    };

    const drawPage = (width: number, height: number, insets: UxPageSize['insets'], input: AcademySessionInput): { frame: UxFrame; items: UxItem[] } => {
        syncTrainResult(input);
        if (overlayNow && input.extra?.mobile) {
            // 手機版覆蓋面板：沿用舊面板的動作與資料；畫不出來（沒有覆蓋）才退回舊版面
            const help = sessionHelpModel(flowLookup, helpOpen);
            const panelScreen = academyMobilePanelScreen(width, height, insets, academySessionPageView(input, host.lookup), input.extra, input.extra.mobile, {
                art: MOBILE_ART, lookup: host.lookup, helpOpen, helpTitle: help.title, helpBody: help.body, helpClose: text('ui.academy.session.help_close'),
            });
            if (panelScreen) {
                if (lessonActive || lesson) disposeLesson();
                disposeMobileFx();
                menuOpen = false;
                return panelScreen;
            }
        }
        if (!mobileNow) {
            // 橫式、旗標關、或這一刻只有舊版面畫得出的面板：停掉上課演出與動態，畫面與原本完全相同
            if (lessonActive || lesson) disposeLesson();
            disposeMobileFx();
            menuOpen = false;
        }
        if (mobileNow && input.extra?.mobile) {
            const ex = input.extra;
            const shown = lessonActive && frozen ? frozen : ex.mobile!;
            const screen = academyMobileScreen(width, height, academySessionPageView(input, host.lookup), ex, shown, insets, {
                art: MOBILE_ART, lookup: host.lookup, menuOpen, hidePanel: lessonActive,
            });
            // 蓄勢爆發的淡七彩氣流：只在動畫節點上動，不重畫整頁；失敗不影響主畫面
            try {
                rainbowFx ??= new MobileRainbowFx(page.node);
                rainbowFx.sync(screen.frame, screen.fx);
            } catch (err) { console.warn('[AcademySessionPage] 蓄勢爆發動態失敗', err); disposeMobileFx(); }
            return screen;
        }
        const helpModel = sessionHelpModel(flowLookup, helpOpen);
        const fxView: AcademySessionFxView = {
            valueOf: (stat, after) => fx.valueOf(stat, after),
            failed: fx.failed,
            failText: text('ui.academy.session.train_failed'),
            capped: verdict === 'capped',
            capText: text('ui.academy.session.capped'),
            help: { open: helpOpen, title: helpModel.title, body: helpModel.body, closeLabel: text('ui.academy.session.help_close') },
        };
        const screen = academySessionScreen(width, height, academySessionPageView(input, host.lookup), insets, fxView);
        syncGhosts(page.node.getChildByName('UxPainter') ?? page.node, screen.frame, screen.chips);
        return screen;
    };

    const page: UxPage = new UxPage(parent, 'AcademySessionPage', ({ width, height, insets, portrait }: UxPageSize) => {
        const input = host.load();
        mobileNow = academyMobileEligible(portrait, input.extra, helpOpen, ACADEMY_MOBILE_UI_ON);
        const ex = input.extra;
        overlayNow = !mobileNow && portrait && ACADEMY_MOBILE_UI_ON && !!ex?.mobile && !!ex && (helpOpen || !!ex.shop || !!ex.menu || !!ex.outingResult || (ex.panel?.cards?.length ?? 0) > 0);
        inDraw = true;
        try { return drawPage(width, height, insets, input); } finally { inDraw = false; }
    }, (action) => {
        // 手機版的空操作（面板底下的擋點擊層）
        if (action === 'noop') return;
        // 外出結果小視窗開著：只有「？」與關閉有反應，其他按鈕（含季事件面板）等關閉後才輪到
        if (host.load().extra?.outingResult) {
            if (action === 'outinghelp' || action === 'outingresult') { host.onAct(action); page.render(); }
            return;
        }
        if (action === 'help') {
            helpOpen = toggleAcademyHelp(helpOpen ? 'session' : null, 'session') === 'session';
            page.render();
            return;
        }
        // 說明面板開著時，其他按鈕不動作（畫面上也有遮罩）
        if (helpOpen) return;
        // 上課演出播放中：只有返回有反應（演出自己有跳過鈕）
        if (lessonActive && action !== 'leave') return;
        if (action === 'menu') { menuOpen = !menuOpen; page.render(); return; }
        menuOpen = false;
        if (action === 'leave') {
            disposeMobileFx();
            cancelFx();
            page.hide();
            page.node.destroy();
            host.onLeave();
            host.onClosed?.();
            return;
        }
        if (action === 'rest' || action === 'train') {
            const view = academySessionPageView(host.load(), host.lookup);
            const enabledNow = action === 'rest' ? view.rest.enabled : view.train.enabled;
            if (!enabledNow) return;
        }
        // 任何會改狀態的動作都先取消進行中的結算動畫（連點、休息、換頁）
        cancelFx();
        if (action === 'train') {
            pendingTrain = JSON.stringify(host.load());
            pendingBefore = readLast();
            trainPre = mobileNow ? captureTrainPre(host.load()) : null;
        }
        host.onAct(action);
        page.render();
    });
    // 頁面被銷毀（暫離、結業、流程關頁）時收掉演出與動態
    page.node.on(Node.EventType.NODE_DESTROYED, () => { disposeLesson(); disposeMobileFx(); });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
