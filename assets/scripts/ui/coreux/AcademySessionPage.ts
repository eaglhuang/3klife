// @spec-source → 學府修業主畫面（巡檢-2218）；派工 12/17 傳承組；PROG-2-12624 訓練結算動畫與說明鈕
/**
 * AcademySessionPage — 學府修業主畫面的接線函式。
 *
 * enabled 為 false 時回 null，不開頁。訓練音效也由本頁播（AcademySessionSfx）。
 * 休息／修習交給宿主執行，完成後宿主可再呼叫 page.render() 重畫；暫離會關閉本頁並通知宿主。
 * 接點由 a0ad 統一插入（見 N\大廳接點-1217.md）。
 *
 * 訓練結算動畫（PROG-2-12624）：按「修習」後，宿主狀態一改變就開始「+N」飄字。狀態由 SessionTrainFx 管，
 * 時間由 cc tween 推進，每一幀重畫一次（數字條跟著加）。連點、休息、其他按鈕、暫離都先取消舊動畫：
 * 舊的 tween 回呼看到代數不符就直接返回，飄字節點一併銷毀，不會殘留或重複觸發。
 * 右上「？」開說明面板，開著時其他按鈕不動作。
 */
import { startTapTooSoon } from './AcademyTrainDock';
import { Color, Label, Node, Tween, tween, UIOpacity, UITransform } from 'cc';
import { ACADEMY_MOBILE_UI_ON, academyLessonPrefs, type AcademyMobileData, type AcademyStatKey, type LessonSceneInput } from './AcademyMobileTypes';
import { academyMobileEligible, academyMobileScreen, academyMobileToastTopRatio, lessonPlaque, type MobileArt } from './AcademyMobileLayout';
import { academyClinicScreen } from './AcademyClinicLayout';
import { MobileRainbowFx } from './AcademyMobileFx';
import { academyMobilePanelScreen } from './AcademyMobilePanels';
import { headOf, courseIconOf, sceneOf, studentHeadOf, studentHeroOf, studentShadowOf } from './AcademyMobileArt';
import { academyMentorGainOf } from '../../core/systems/nurture/AcademyTrainingEngine';
import { services } from '../../core/managers/ServiceLoader';
import { openAcademyLessonScene } from './AcademyMobileLessonScene';
import { splitLessonGain, type LessonMentorInput } from './AcademyLessonSplit';
import { academySessionScreen, type AcademySessionFxView, type SessionChipAnchor } from './AcademySessionLayout';
import { academyWideOverlayScreen, type AcademyShopSpend } from './AcademyWideOverlayLayout';
import { academyWideSessionScreen } from './AcademyWideSessionLayout';
import { academySessionPageView, sessionText, type AcademySessionInput, type SessionTextLookup } from './AcademySessionPageModel';
import { SessionTrainFx, type TrainResultSnapshot, type TrainVerdict } from './AcademySessionTrainFx';
import { AcademyTrainFlow, trainPressOf, type TrainDelta } from './AcademyTrainFlow';
import type { IAcademyTrainFx } from '../../core/systems/nurture/AcademyCoursePlacement';
import { sessionHelpModel, sessionTextLookup } from './AcademySessionHelp';
import { UxPage, type UxPageSize } from './UxPage';
import type { UxFrame, UxItem } from './UxDraw';
import { UX_TEXT } from './UxStyle';
import { AcademySessionSfx, type AcademyAudioPort } from './AcademySessionSfx';
import { toggleAcademyHelp } from '../core/AcademyHelpButton';
import { markWidePage } from '../core/SelfRedrawingScreens';
import { setAcademyMobileToastOn, setAcademyMobileToastTopRatio } from '../../core/systems/ToastPlacement';

/** openAcademySessionPage 的 enabled 預設值；大廳固定傳 true */
export const ACADEMY_SESSION_COREUX_ON = false;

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
    /** 音效出口；沒給就靜音 */
    audio?: AcademyAudioPort;
    /** 按「暫離（進度保留）」：關閉本頁 */
    onLeave(): void;
    onClosed?: () => void;
    /** 提示條（點了不能選的課，寫出原因） */
    toast?: (message: string) => void;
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
const MOBILE_ART: MobileArt = { sceneOf, courseIconOf, studentHeroOf, studentShadowOf, studentHeadOf,
    mentorHeadOf: (id) => headOf(id).filter((p) => p.indexOf('unknown_avatar') < 0),
};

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

/** 連點保護時間（毫秒） */
const TRAIN_REPEAT_MS = 1500;

/** 訓練前快照：從目前選中的課取預估；沒選課、沒手機版資料回 null */
function captureTrainPre(input: AcademySessionInput, stat?: string): MobileTrainPre | null {
    const m = input.extra?.mobile;
    const picked = stat ?? input.extra?.courses.find((c) => c.selected)?.stat;
    if (!m || !picked) return null;
    const c = m.courses.find((x) => x.stat === picked);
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

export function openAcademySessionPage(
    parent: Node, host: AcademySessionPageHost, enabled: boolean = ACADEMY_SESSION_COREUX_ON,
    /** 只有測試會換（cc 替身畫不出 UxPage） */
    createPage: (...args: ConstructorParameters<typeof UxPage>) => UxPage = (...args) => new UxPage(...args),
): UxPage | null {
    if (!enabled) return null;

    const fx = new SessionTrainFx();
    const sfx = host.audio ? new AcademySessionSfx(host.audio, host.lastTrain?.() ?? null) : null;
    let helpOpen = false;
    /** 按下修習時的宿主狀態快照；狀態一改變，表示這次訓練結果已到，才開始動畫 */
    let ghosts: TrainGhost[] = [];
    /** 進行中的 tween 目標（停止時用它找回） */
    let clock: { ms: number } | null = null;
    /** 本次訓練的判語；任何動作都會清掉，讀檔重進頁面一開始就是 null */
    let verdict: TrainVerdict = null;

    /** 手機版狀態：選單展開、這一刻是否走手機版、按下訓練時的快照、上課演出 */
    let menuOpen = false;
    /** 上一次送出 train 的時間（連點只送一次） */
    let trainSentAt = 0;
    /** 最近一次換課的時間（開始上課防連點） */
    let pickedAt = 0;
    /** 橫拿商店的扣點跳動：按學習時記下點數，重畫時點數變少才開始跳 */
    let buyFrom: number | null = null;
    let spend: AcademyShopSpend | undefined;
    let spendClock: { t: number } | null = null;
    const stopSpend = (): void => {
        if (spendClock) Tween.stopAllByTarget(spendClock);
        spendClock = null;
        spend = undefined;
        buyFrom = null;
    };
    const syncSpend = (knowledge: number): void => {
        if (buyFrom === null || knowledge >= buyFrom) return;
        const current: AcademyShopSpend = { amount: buyFrom - knowledge, t: 0 };
        buyFrom = null;
        spend = current;
        const clk = spendClock = { t: 0 };
        tween(clk).to(0.9, { t: 1 }, { onUpdate: () => {
            if (spendClock !== clk) return;
            current.t = clk.t;
            if (clk.t >= 1) stopSpend();
            page.render();
        } }).start();
    };
    let mobileNow = false;
    /** 手機版覆蓋面板（商店、選單、清談手牌、外出結果、說明）這一刻是否走手機版 */
    let overlayNow = false;
    /** 這次重畫是不是直拿；上課演出照開演當下的方向排版，轉向就收掉 */
    let portraitNow = true;
    let lessonPortrait = true;
    let inDraw = false;
    /** 待處理的修習、上課演出（演出中顯示訓練前資料，播完才換新值）；狀態與順序見 AcademyTrainFlow */
    const flow = new AcademyTrainFlow<MobileTrainPre, AcademyMobileData>((msg, err) => console.warn(msg, err));
    let rainbowFx: MobileRainbowFx | null = null;
    /** 上課前的五圍（結算卡算增加量） */
    let settleFrom: MobileTrainPre['mobile']['stats'] | undefined;
    /** 剛結算那堂課裡陪練帶來的增加量（結算細條用） */
    let settleBonus = 0;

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

    /** 上課與爆發演出期間快訊先扣著，演完依序補播 */
    let quiet = false;
    const quietToasts = (on: boolean): void => {
        if (on === quiet) return;
        quiet = on;
        try { services().event.emit('TOAST_SUPPRESS', { on }); } catch { /* 服務未啟動 */ }
    };

    /** 收掉上課演出（離頁、切橫式、返回、頁面銷毀）；不再觸發 onDone */
    const disposeLesson = (): void => { flow.dispose(); quietToasts(false); };
    const disposeMobileFx = (): void => {
        const fxLayer = rainbowFx;
        rainbowFx = null;
        if (fxLayer) { try { fxLayer.destroy(); } catch (err) { console.warn('[AcademySessionPage] 蓄勢爆發動態收掉失敗', err); } }
    };

    /** 引擎已結算：用訓練前快照與引擎結果開演出；演出丟例外就當作播完（由 AcademyTrainFlow 處理） */
    const startLesson = (input: AcademySessionInput, pre: MobileTrainPre, failed: boolean, deltas: TrainDelta[]): void => {
        const post = input.extra?.mobile ?? pre.mobile;
        settleFrom = pre.mobile.stats;
        const total = failed ? 0 : (deltas.find((d) => d.stat === pre.stat)?.amount ?? 0);
        const after = post.stats.find((x) => x.stat === pre.stat)?.value ?? pre.before + total;
        const split = splitLessonGain(pre.stat, total, pre.base, pre.mentors);
        const fxNow = host.lastTrain?.() ?? null;
        const mentorGain = fxNow && fxNow.stat === pre.stat && fxNow.gain === total ? academyMentorGainOf(fxNow) : null;
        settleBonus = Math.max(0, split.total - split.base);
        const lessonInput: LessonSceneInput = {
            studentId: post.studentId,
            studentArtId: post.studentArtId,
            studentName: post.studentName,
            studentGender: post.studentGender,
            studentAge: post.studentAge,
            stat: pre.stat,
            title: pre.name,
            plaque: lessonPlaque(host.lookup, pre.stat, pre.name, pre.mobile.facilityLevel ?? 0),
            failed,
            ...(mentorGain !== null ? { mentorGain } : {}),
            split,
            extraGains: deltas.filter((d) => d.stat !== pre.stat && d.amount > 0).map((d) => ({ stat: d.stat as AcademyStatKey, amount: d.amount })),
            before: pre.before,
            after,
            cap: post.statCap,
            tr: (key, fallback, ...args) => sessionText(host.lookup, key, fallback, ...args),
            // 心情：訓練前快照與結算後的心情都有才填入；缺一邊就不畫
            ...(pre.mood && input.extra?.mood ? { mood: { before: pre.mood, after: { id: input.extra.mood.id, label: input.extra.mood.label } } } : {}),
        };
        lessonPortrait = portraitNow;
        quietToasts(true);
        flow.playLesson(lessonInput, pre.mobile, (i, done) => openAcademyLessonScene(page.node, i, done, { fast: academyLessonPrefs.fast, brief: academyLessonPrefs.brief }), () => { quietToasts(false); if (!inDraw) page.render(); });
    };

    /** 取消進行中的結算動畫：作廢代數、停 tween、清飄字；之後舊回呼都不再動畫面 */
    const cancelFx = (): void => {
        flow.cancel();
        quietToasts(false);
        fx.cancel();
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
        if (!flow.pending) return;
        const deltas: TrainDelta[] = (input.extra?.trainDeltas ?? []).map((d) => ({ stat: d.stat, amount: amountOfDelta(d.text) }));
        // 手機版：送出中（忙碌、台詞清空）畫面字串也會變，結果還沒到不能結算，否則演出全是 0、沒有陪練
        if (mobileNow && deltas.length === 0 && !input.extra?.panel?.buttons.some((b) => b.action === 'confirm')) return;
        const st = flow.settle(JSON.stringify(input), readLast(), deltas);
        if (!st) return;
        verdict = st.verdict;
        if (st.pre && mobileNow) {
            // 手機版：演出取代舊的「+N」飄字
            startLesson(input, st.pre, st.failed, deltas);
            return;
        }
        fx.start(deltas, st.failed);
        if (fx.running) startClock();
    };

    const drawPage = (width: number, height: number, insets: UxPageSize['insets'], input: AcademySessionInput): { frame: UxFrame; items: UxItem[] } => {
        if (flow.lessonActive && lessonPortrait !== portraitNow) disposeLesson();
        syncTrainResult(input);
        if (overlayNow && input.extra?.mobile) {
            // 手機版覆蓋面板：沿用舊面板的動作與資料；畫不出來（沒有覆蓋）才退回舊版面
            const help = sessionHelpModel(flowLookup, helpOpen);
            const panelScreen = academyMobilePanelScreen(width, height, insets, academySessionPageView(input, host.lookup), input.extra, input.extra.mobile, {
                art: MOBILE_ART, lookup: host.lookup, helpOpen, helpTitle: help.title, helpBody: help.body, helpClose: text('ui.academy.session.help_close'),
            });
            if (panelScreen) {
                if (flow.lessonActive) disposeLesson();
                disposeMobileFx();
                menuOpen = false;
                return panelScreen;
            }
        }
        if (!portraitNow && ACADEMY_MOBILE_UI_ON && input.extra?.mobile) {
            // 橫拿的商店與清談手牌走新版整頁；沒有這兩種面板回 null
            if (input.extra.shop) syncSpend(input.extra.mobile.knowledge);
            const wide = academyWideOverlayScreen(width, height, insets, input.extra, input.extra.mobile, { art: MOBILE_ART, lookup: host.lookup, spend });
            if (wide) {
                if (flow.lessonActive) disposeLesson();
                disposeMobileFx();
                menuOpen = false;
                return wide;
            }
        }
        if (!mobileNow) {
            // 旗標關、或這一刻只有舊版面畫得出的面板：停掉上課演出與動態，畫面與原本完全相同
            if (flow.lessonActive) disposeLesson();
            disposeMobileFx();
            menuOpen = false;
        }
        if (mobileNow && input.extra?.mobile) {
            const ex = input.extra;
            if (ex.clinic && portraitNow) {
                // 扭傷看診頁：整頁換成看診版面（學生圖沿用選課的讀取器；離開時 disposeMobileFx 收掉動態）
                if (flow.lessonActive) disposeLesson();
                disposeMobileFx();
                menuOpen = false;
                return academyClinicScreen(width, height, ex.clinic, ex.mobile!, insets, MOBILE_ART, host.lookup);
            }
            const shown = flow.lessonActive && flow.frozen ? flow.frozen : ex.mobile!;
            const view = academySessionPageView(input, host.lookup);
            const common = { art: MOBILE_ART, lookup: host.lookup, menuOpen, hidePanel: flow.lessonActive, settleFrom, settleBonus };
            let screen;
            if (portraitNow) {
                screen = academyMobileScreen(width, height, view, ex, shown, insets, common);
                // 一般快訊避開心情泡泡／陪練頭像／說明卡／底部按鈕：放到角色下半身（版面算出的位置）
                setAcademyMobileToastTopRatio(academyMobileToastTopRatio(width, height, insets));
            } else {
                const help = sessionHelpModel(flowLookup, helpOpen);
                screen = academyWideSessionScreen(width, height, view, ex, shown, insets, {
                    ...common, helpOpen, helpTitle: help.title, helpBody: help.body, helpClose: text('ui.academy.session.help_close'),
                });
            }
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

    const page: UxPage = createPage(parent, 'AcademySessionPage', ({ width, height, insets, portrait }: UxPageSize) => {
        const input = host.load();
        sfx?.sync(host.lastTrain?.() ?? null);
        portraitNow = portrait;
        // 橫拿的說明面板畫在新版面裡；直拿的說明走覆蓋面板
        mobileNow = academyMobileEligible(true, input.extra, portrait && helpOpen, ACADEMY_MOBILE_UI_ON);
        setAcademyMobileToastOn(portrait && mobileNow);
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
        // 選課畫面的兩顆開關（只記在記憶體）：精簡版、快轉
        if (action === 'toggle:fast' || action === 'toggle:brief') {
            const key = action === 'toggle:fast' ? 'fast' : 'brief';
            academyLessonPrefs[key] = !academyLessonPrefs[key];
            page.render();
            return;
        }
        // 上課演出播放中：只有返回有反應（演出自己有跳過鈕）
        if (flow.lessonActive && action !== 'leave') return;
        if (action === 'menu') { menuOpen = !menuOpen; page.render(); return; }
        menuOpen = false;
        if (action === 'leave') {
            disposeMobileFx();
            // 學府的提示不帶到大廳：先清掉（含演出中扣著的），宿主離頁後要出的快訊不受影響
            try { services().event.emit('HIDE_TOAST', {}); } catch { /* 服務未啟動 */ }
            cancelFx();
            page.hide();
            page.node.destroy();
            host.onLeave();
            host.onClosed?.();
            return;
        }
        // 離開結算卡或換一個動作：上一回合的增加量作廢
        if (action === 'rest' || action === 'train' || action === 'confirm') settleFrom = undefined;
        if (action === 'rest' || action === 'train') {
            const view = academySessionPageView(host.load(), host.lookup);
            const enabledNow = action === 'rest' ? view.rest.enabled : view.train.enabled;
            if (!enabledNow) return;
        }
        // 不能選的課：只彈原因（引擎擋住的那一個），不動修業狀態
        if (action.startsWith('blocked:')) {
            const block = host.load().extra?.mobile?.courses.find((c) => c.stat === action.slice(8))?.blocked;
            if (block) host.toast?.(block === 'GRADUATED' ? sessionText(host.lookup, 'ui.academy.mobile.lock_graduated', '已結業') : sessionText(host.lookup, 'ui.academy.flow.sess.blocked', '請先完成清談或事件，才能訓練或休息'));
            return;
        }
        // 第一次入學的第一堂課點一下就練（tapCourse 直接送訓練）：這一下也要記快照，才有上課演出與爆發
        const direct = action.startsWith('course:') && host.load().extra?.tapTrains ? action.slice(7) : undefined;
        const trains = !!direct || trainPressOf(action) === 'train';
        if (action.startsWith('course:') && !direct) pickedAt = Date.now();
        else if (trains && !direct && startTapTooSoon(Date.now(), pickedAt)) return;
        // 「開始」與「修習」是同一件事：上一下還沒有結果時，連點不再送（也不打斷已排好的演出）
        if (trains) {
            const now = Date.now();
            if (flow.pending && now - trainSentAt < TRAIN_REPEAT_MS) return;
            trainSentAt = now;
        }
        // 任何會改狀態的動作都先取消進行中的結算動畫（連點、休息、換頁）
        cancelFx();
        stopSpend();
        if (action.startsWith('shopbuy:')) buyFrom = host.load().extra?.mobile?.knowledge ?? null;
        if (trains) {
            flow.arm(JSON.stringify(host.load()), readLast(), mobileNow ? captureTrainPre(host.load(), direct) : null);
        }
        host.onAct(action);
        page.render();
    });
    // 開著時轉手機，大廳要跟著換設計尺寸，本頁才換得了版面；頁面開著期間大廳不重載，進度不丟
    markWidePage(page.node);
    // 頁面被銷毀（暫離、結業、流程關頁）時收掉演出與動態
    page.node.on(Node.EventType.NODE_DESTROYED, () => { disposeLesson(); disposeMobileFx(); stopSpend(); setAcademyMobileToastOn(false); });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
