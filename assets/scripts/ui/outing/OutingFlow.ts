// @spec-source → 出巡卡局（混合版定案 1220）；大廳入口開啟，旗標由呼叫端決定
/**
 * OutingFlow — 出巡卡局的畫面流程（任務板 → 選人 → 每段事件卡 → 結果）。
 *
 * 資料：卡池與盲盒表從 resources 讀；武將名冊由呼叫端傳入；存檔種子由呼叫端傳入。
 * 這一版只畫文字、不寫回州郡與存檔（寫回由後續接線卡決定），先讓大廳點得到、能玩一輪。
 * 文字一律走 tr(鍵, 預設中文)；新鍵申請在 i18n-requests/outing-stages-1224.json。
 */
import { openingStoryFlagged } from '../../core/systems/OpeningStory';
import { JsonAsset, Node, UITransform, resources } from 'cc';
import { OutingCardPool } from '../../core/outing/OutingCardPool';
import { MysteryBoxTable, parseMysteryBoxTable, restrictBoxTable } from '../../core/outing/MysteryBox';
import { OUTING_BOX_ALREADY_CLAIMED, OutingBoxGate, PendingBoxStore, PendingOutingBox, clearPendingBox, savePendingBox } from '../../core/outing/OutingBoxGate';
import { startRun } from '../../core/outing/OutingStageFlow';
import { OutingRevealGate } from '../../core/outing/OutingRevealGate';
import { BoardTask, BoardGeneral, generateBoard, recommendLineup } from '../../core/outing/OutingBoard';
import { OutingResult, OutingSession, actorFromGeneral } from '../../core/outing/OutingSession';
import { regionOutcomeOf, type RegionOutcomeView } from '../../core/outing/OutingRegionEvents';
import { buildOutingStory, harvestOf, type OutingStoryView } from '../../core/outing/OutingStory';
import type { OutingRewardPlan } from '../../core/outing/OutingRewardPlan';
import { OUTING_PLACE_KEY, outingPlaceAt } from '../../core/outing/OutingPlaces';
import { LANE_CHOICES } from '../../core/outing/OutingFork';
import { tr } from '../world/anim/WorldMapI18n';
import { OUTING_ATTR_ICON, OUTING_ATTR_TEXT, OUTING_FAMILY_ART, powerAttrOf, routePoints, topAttrOf, type OutingAttrStats } from '../../core/outing/OutingPresentation';
import { services } from '../../core/managers/ServiceLoader';
import { OutingPanel, outingColorsOf, type OutingPanelButton } from './OutingPanel';
import { parsePaletteFile } from '../core/UIPalette';
import type { MissionIcon } from '../mission/MissionIconModel';
import { AmbientWeatherLayer } from '../components/AmbientWeatherLayer';
import { skyStateOfSession, skyWeather, type SkyWeather } from '../life/LifeSkyWeather';
import { WEATHER_LABEL } from '../../shared/BattleEntryParams';
import { Weather } from '../../shared/CommonEnums';

/** 進行中快照（強制關遊戲＝自動撤退）：每過一段存、結束清；呼叫端決定存到哪 */
export interface OutingInflightIo {
    save(p: { runId: string; wins: number; stages: number; rewardMult: number; eventMorale?: number }): void;
    clear(): void;
}

export interface OutingRosterEntry {
    id?: string;
    name: string;
    personality?: { type?: string };
    str?: number; lea?: number; int?: number; cha?: number;
    /** 政治（百分制，經 StatLayers.percentStatOf 取得）；缺值顯示 0 */
    pol?: number;
}

/** 出巡可得獎勵的圖示（統一領獎同款圖集）：民心、糧草、滿分盲盒；對應 RewardScreen 的 morale→fame、blindbox→chestMedium */
const OUTING_REWARD_ICONS: readonly MissionIcon[] = ['fame', 'grain', 'chestMedium'];

/** 取翻譯並填入 {0}、{1}…（只做佔位替換，不拼句子） */
function t(key: string, fallback: string, ...args: Array<string | number>): string {
    let s = tr(key, fallback);
    args.forEach((a, i) => { s = s.split(`{${i}}`).join(String(a)); });
    return s;
}

function placeName(place: string): string {
    return tr(OUTING_PLACE_KEY[place] ?? '', place);
}

function familyName(f: 'H' | 'M'): string {
    return f === 'H' ? t('ui.outing.family.H', '豪勇遠征') : t('ui.outing.family.M', '商路奇遇');
}

function distanceName(d: 'near' | 'mid' | 'far'): string {
    if (d === 'near') return t('ui.outing.distance.near', '近');
    if (d === 'mid') return t('ui.outing.distance.mid', '中');
    return t('ui.outing.distance.far', '遠');
}

function loadJson(path: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
        resources.load(path, JsonAsset, (err, asset) => (err || !asset ? reject(err ?? new Error(path)) : resolve(asset.json)));
    });
}

/** 五屬性（武統智政魅）；政治缺值當 0 */
function attrsOf(r: OutingRosterEntry): OutingAttrStats {
    return { str: r.str ?? 50, lea: r.lea ?? 50, int: r.int ?? 50, cha: r.cha ?? 50, pol: r.pol ?? 0 };
}

function toBoardGeneral(r: OutingRosterEntry): BoardGeneral {
    const a = actorFromGeneral(r);
    return { name: a.name, personality: a.personality, ...a.stats };
}

export class OutingFlow {
    private readonly _panel: OutingPanel;
    private _pool: OutingCardPool | null = null;
    private _box: MysteryBoxTable | null = null;
    private _finishedReported = false;
    /** 目前畫面的重畫函式（切語言時重畫，文字才會跟著變） */
    private _last: (() => void) | null = null;
    private _task: BoardTask | null = null;
    private _who: OutingRosterEntry | null = null;
    /** 上一段地區事件的結果（方向＋原因），下一張卡顯示一次；只在記憶體 */
    private _outcome: RegionOutcomeView | null = null;
    /** 滿分盲盒待領：離開結果面板的任何路徑都會先領一次（只發一次） */
    private readonly _boxGate = new OutingBoxGate();
    /** 待領盒子的本機快照（記下待領、領後清）；沒給就只存在記憶體（舊行為） */
    private _boxStore: PendingBoxStore | null = null;
    public setBoxStore(store: PendingBoxStore): void { this._boxStore = store; }
    /** 開獎面板的點穿時間閘：開獎後 600ms 內的關閉類點擊忽略 */
    private readonly _revealGate = new OutingRevealGate();
    /** 開獎類面板（盒子結果／開獎）：武裝時間閘＋遮罩，關閉鈕在忽略窗內不生效 */
    private _showRevealPanel(title: string, body: string, buttons: readonly OutingPanelButton[]): void {
        this._revealGate.arm(Date.now());
        const gated = buttons.map((b): OutingPanelButton => ({ ...b, onClick: () => { if (this._revealGate.allow(Date.now())) b.onClick(); } }));
        this._panel.show(title, body, gated, { blockInput: true });
    }
    /** 上次待領（重開遊戲後補發）：領獎走同一條路，只發一次 */
    public resumePendingBox(p: PendingOutingBox): void {
        this._boxGate.arm(p);
        void this._settleBox(() => this._closeNow());
    }
    private _unsubLocale: (() => void) | null = null;
    /** 天氣視覺（只畫氣氛，螢幕層；不影響判定與獎勵）：季節序號由呼叫端給 */
    private _ambient: Node | null = null;
    /** 總結頁按下「看獎勵」時呼叫：大廳顯示統一領獎畫面（如有），回傳這趟實得的領獎呈現 */
    private _onStoryDone: (() => OutingRewardPlan | null | Promise<OutingRewardPlan | null>) | null = null;
    /** 結算完成的訊號（成功或失敗都會 resolve）；按看獎勵前要等它 */
    private _settled: Promise<void> = Promise.resolve();

    constructor(host: Node, private readonly _roster: readonly OutingRosterEntry[], private readonly _saveSeed: string,
        private readonly _seasonSeed: string, private readonly _onClose: () => void,
        /** 出巡結束時回報（寫回州郡由接線端決定；沒給就只顯示）。回 false（或拋錯）代表發放失敗：快照保留待下次結算 */
        private readonly _onFinished?: (r: OutingResult) => void | boolean | Promise<void | boolean>,
        /** 開盲盒入帳（走 reward.claim；冪等鍵由呼叫端用 seed 組）。回實際入帳量，失敗回 null。沒給就維持只顯示（舊行為），獎池不裁減 */
        private readonly _claimBox?: (box: { type: string; amount: number }, seed: string, actorId: string) => Promise<number | null>,
        /** 進行中快照；沒給就不存（舊行為） */
        private readonly _inflight?: OutingInflightIo) {
        this._host = host;
        this._panel = new OutingPanel(host);
    }

    private readonly _host: Node;

    /** 總結頁按鈕的接線：大廳傳入，按下後才顯示統一領獎畫面 */
    public setStoryDone(cb: () => OutingRewardPlan | null | Promise<OutingRewardPlan | null>): void { this._onStoryDone = cb; }

    private _boxClaimed: (seed: string) => boolean = () => false;

    private _hasOwnGenerals = false;
    /** 名冊有人但這趟一個都派不出去時，換一句說法 */
    public setHasOwnGenerals(value: boolean): void { this._hasOwnGenerals = value; }

    private _waitingForAdults = false;
    /** 第一年新流程、名冊只有少年：空板改說何時能出巡 */
    public setWaitingForAdults(value: boolean): void { this._waitingForAdults = value; }

    /** 這趟任務的盲盒本季是否已領（大廳查主存檔的發放紀錄）；沒給就不標示 */
    public setBoxClaimed(check: (seed: string) => boolean): void { this._boxClaimed = check; }

    private _taskBoxClaimed(task: BoardTask): boolean {
        return this._boxClaimed(startRun(task.id, this._saveSeed, task.family, task.distance).seed);
    }

    /** 依出巡天氣切換螢幕天氣視覺；沒有層就建一個（放在面板下面） */
    private _syncAmbient(): void {
        if (!this._ambient) {
            this._ambient = new Node('outingAmbient');
            this._ambient.layer = this._host.layer;
            this._ambient.parent = this._host;
            const size = this._host.getComponent(UITransform)?.contentSize;
            this._ambient.addComponent(UITransform).setContentSize(size?.width ?? 640, size?.height ?? 900);
            this._ambient.addComponent(AmbientWeatherLayer);
        }
        const plan = this._sky();
        const size = this._ambient.getComponent(UITransform)?.contentSize;
        this._ambient.getComponent(AmbientWeatherLayer)?.show(plan.effects, size?.width ?? 640, size?.height ?? 900);
    }

    /** 與大廳、大街同一份天氣；只影響氣氛文字與畫面，不影響成功率與獎勵 */
    private _sky(): SkyWeather {
        return skyWeather(skyStateOfSession(services().session), new Date(), typeof location === 'undefined' ? null : location.search);
    }

    public async open(): Promise<void> {
        // 色票：生活模擬風（D 套）；讀不到就用中性色，不擋出巡
        try {
            const file = parsePaletteFile(await loadJson('ui-spec/ui-palette'));
            this._panel.setColors(outingColorsOf(file?.styles.D ?? null));
        } catch { /* 沒有色票就用中性色 */ }
        try {
            this._unsubLocale?.();
            this._unsubLocale = services().i18n?.onLocaleChanged(() => this._last?.()) ?? null;
        } catch { this._unsubLocale = null; }
        try {
            if (!this._pool) this._pool = OutingCardPool.fromJson(await loadJson('data/outing-cards') as never);
            if (!this._box) {
                const table = parseMysteryBoxTable(await loadJson('data/mystery-box'));
                // 有接入帳才開盲盒：只留接得到帳的獎項，畫面寫的就是真正入帳的
                this._box = this._claimBox ? restrictBoxTable(table) : table;
            }
        } catch (err) {
            console.warn('[OutingFlow] 資料載入失敗', err);
            this._panel.show(t('ui.outing.title', '出巡'), t('ui.outing.load_fail', '出巡資料暫時讀不到，稍後再試。'),
                [{ label: t('ui.outing.close', '關閉'), corner: true, onClick: () => this.close() }]);
            return;
        }
        this._showBoard();
    }

    /** 關閉：盒子還沒領就先領（畫面列出開到的內容），領完才真的關 */
    public close(): void {
        if (this._boxGate.pending) { void this._settleBox(() => this._closeNow()); return; }
        this._closeNow();
    }

    /** 銷毀／切場景：盒子還沒領就靜默領一次（不再秀畫面），然後直接收掉 */
    public dispose(): void {
        if (this._boxGate.pending && this._claimBox) {
            const claim = this._claimBox;
            void this._boxGate.claimOnce(async (p) => {
                const n = await claim(p.box, p.seed, p.actorId);
                if (n !== null && this._boxStore) clearPendingBox(this._boxStore);
                return n;
            }).catch(() => undefined);
        }
        this._closeNow();
    }

    private _closeNow(): void {
        this._unsubLocale?.();
        this._unsubLocale = null;
        this._panel.hide();
        this._ambient?.destroy();
        this._ambient = null;
        this._onClose();
    }

    private _showBoard(): void {
        this._last = () => this._showBoard();
        this._syncAmbient();
        if (this._roster.length === 0) {
            this._panel.show(t('ui.outing.title', '出巡'), this._waitingForAdults
                    ? (openingStoryFlagged()
                        ? t('ui.opening.outing_wait', '少年們還小，派不出去。打退城郊黃巾、有大人來投靠後，就能出巡。')
                        : t('ui.outing.board.none_free_first_year', '少年們還小，派不出去。秋天打退城郊黃巾、有大人來投靠後，就能出巡。'))
                    : this._hasOwnGenerals
                        ? t('ui.outing.board.none_free', '現在沒有能派的武將')
                        : t('ui.outing.board.empty', '麾下還沒有武將可以派出去。'),
                [{ label: t('ui.outing.close', '關閉'), corner: true, onClick: () => this.close() }]);
            return;
        }
        const board = generateBoard(this._roster.map(toBoardGeneral), this._seasonSeed, this._saveSeed);
        const body = t('ui.outing.board.body_weather', '本季出巡任務：挑一個，再選派誰去。\n帶 ★ 的是武將自薦。\n天氣：{0}', this._weatherName());
        this._panel.show(t('ui.outing.board.title', '出巡任務板'), body, board.slice(0, 6).map((task, i): OutingPanelButton => ({
            label: t('ui.outing.board.task', '{0}{1}・{2}途',
                (task.easy ? t('ui.outing.board.easy', '【輕鬆】') : '')
                    + (this._taskBoxClaimed(task) ? t('ui.outing.board.box_claimed', '【盲盒已領】') : ''),
                familyName(task.family),
                distanceName(task.distance),
                // 翻譯有第 4 個佔位（自薦）；自薦名單已寫在第二行，這裡給空字串
                ''),
            sub: t('ui.outing.board.route', '路程 {0} 點', routePoints(task.distance))
                + (task.volunteers.length ? '　' + t('ui.outing.board.volunteers', '★ {0}', task.volunteers.join('、')) : ''),
            thumb: OUTING_FAMILY_ART[task.family],
            rewards: OUTING_REWARD_ICONS,
            onClick: () => this._showPick(task, outingPlaceAt(i, this._seasonSeed)),
        })).concat([{ label: t('ui.outing.close', '關閉'), corner: true, onClick: () => this.close() }]));
    }

    private _weatherName(): string {
        const { weather } = this._sky();
        const key = weather === Weather.Clear ? 'clear' : weather === Weather.Rain ? 'rain' : weather.toLowerCase();
        return tr(`battle.weather.${key}`, WEATHER_LABEL[weather]);
    }

    private _showPick(task: BoardTask, place: string): void {
        this._last = () => this._showPick(task, place);
        const bg = this._roster.map(toBoardGeneral);
        const rec = recommendLineup(bg, task.family, 1)[0];
        const names = this._roster.map(r => r.name);
        const ordered = [rec, ...names.filter(n => n !== rec)].slice(0, 4);
        const recEntry = this._roster.find(r => r.name === rec);
        const reason = recEntry ? (() => {
            const top = topAttrOf(attrsOf(recEntry));
            return t('ui.outing.pick.reason', '{0}最高（{1}）', t(OUTING_ATTR_TEXT[top.key].key, OUTING_ATTR_TEXT[top.key].zh), top.value);
        })() : '';
        this._panel.show(t('ui.outing.pick.title', '{0}・派誰去？', familyName(task.family)),
            t('ui.outing.pick.body', '目的地：{0}\n小米推薦：{1}（只是建議，派誰你決定）', placeName(place), rec) + (reason ? `\n${t('ui.outing.pick.reason_line', '推薦理由：{0}', reason)}` : '')
                + (this._taskBoxClaimed(task) ? `\n${t('ui.outing.pick.box_claimed', '本季這趟任務的盲盒已經領過，這次出發不會再拿到。')}` : ''),
            ordered.map((n): OutingPanelButton => {
                const r = this._roster.find(x => x.name === n);
                const a = r ? attrsOf(r) : null;
                const attrs = a ? t('ui.outing.pick.attrs', '武 {0}　統 {1}　智 {2}　政 {3}　魅 {4}', a.str, a.lea, a.int, a.pol ?? 0, a.cha) : '';
                return {
                    label: n === rec ? t('ui.outing.pick.recommended', '{0}（推薦）', n) : n,
                    sub: attrs,
                    generalId: r?.id ?? null,
                    highlight: n === rec,
                    onClick: () => this._start(task, place, this._roster.find(x => x.name === n)!),
                };
            }).concat([{ label: t('ui.outing.back', '返回'), highlight: false, onClick: () => this._showBoard() }]));
    }

    private _start(task: BoardTask, place: string, who: OutingRosterEntry): void {
        this._finishedReported = false;
        this._task = task;
        this._who = who;
        const session = new OutingSession(this._pool!, this._box!, task, actorFromGeneral(who), place, this._saveSeed, 'NORMAL',
            services().session.isAdultHousehold() && services().session.isAdultGeneral(who.id ?? ''));
        this._outcome = null;
        this._showCard(session, place);
    }

    private _showCard(session: OutingSession, place: string): void {
        this._last = () => this._showCard(session, place);
        this._syncAmbient();
        if (session.finished) { this._showResult(session.result()); return; }
        const prog = session.progress();
        if (prog) this._inflight?.save(prog);
        // 段與段之間先問岔路，選完才抽下一張卡
        if (session.laneOpen) { this._showLane(session, place); return; }
        const c = session.card();
        if (!c) { this._showResult(session.result()); return; }
        const opts = session.options();
        const stage = t('ui.outing.stage', '第 {0}／共 {1} 段', session.stageIndex + 1, session.totalStages);
        const desc = c.descKey ? t(c.descKey, c.desc) : c.desc;
        const text = session.isKey() ? `${desc}\n${t('ui.outing.card.key', '（關鍵時刻）')}` : desc;
        // 揭曉卡：一句話說明成功率為什麼變高／變低（shift 與選項 rate 同一來源，見 OutingSession.options）
        const shift = opts.length > 0 ? opts[0].revealShift : 0;
        const body = shift > 0
            ? t('ui.outing.card.body_reveal_up', '{0}\n天氣：{1}\n我方兵種克制敵方，揭曉成功率提高。', text, this._weatherName())
            : shift < 0
                ? t('ui.outing.card.body_reveal_down', '{0}\n天氣：{1}\n我方兵種被敵方克制，揭曉成功率降低。', text, this._weatherName())
                : t('ui.outing.card.body_weather', '{0}\n天氣：{1}', text, this._weatherName());
        // 選項右側圖示：本段判定用的屬性（與成功率同一條規則，見 OutingPresentation.powerAttrOf）
        const power = this._task && this._who ? powerAttrOf(this._task.family, toBoardGeneral(this._who)) : null;
        const team = this._who?.id ? [{ id: this._who.id, name: this._who.name }] : undefined;
        const buttons: OutingPanelButton[] = opts.map(o => ({
            label: o.labelKey ? t(o.labelKey, o.label) : o.label,
            sub: t('ui.outing.card.rate', '成功 {0}%', Math.round(o.rate * 100)) + (o.boosted ? t('ui.outing.card.boosted', '　★伏筆') : ''),
            icon: power ? OUTING_ATTR_ICON[power] : undefined,
            highlight: o.boosted,
            onClick: () => { session.choose(o.key); this._outcome = this._outcomeOf(session); this._showCard(session, place); },
        }));
        // 關鍵卡不給自動鈕：關鍵卡一定要玩家自己選（點了原地不動是這裡的 bug）
        if (!session.isKey()) {
            buttons.push({ label: t('ui.outing.card.auto', '交給武將自己決定'), highlight: false, onClick: () => { this._outcome = null; session.autoStep(); this._showCard(session, place); } });
        }
        // 段末撤退：走過至少一段才有（session.retreat 會回 null 擋住第一段）；按了要確認
        if (session.stageIndex > 0) {
            buttons.push({ label: t('ui.outing.retreat.btn', '撤退（保留七成獎勵）'), highlight: false, onClick: () => this._confirmRetreat(session, place) });
        }
        const view = {
            image: c.scene ?? (this._task ? OUTING_FAMILY_ART[this._task.family] : undefined),
            team,
        };
        const title = c.titleKey ? t(c.titleKey, c.title) : c.title;
        const shown = this._outcome
            // 上一段的結果要跟本段內容分開，標明「上一段」
            ? `${t('ui.outing.region.prev_result', '上一段結果：{0}・{1}', t(this._outcome.dirKey, this._outcome.dir), t(this._outcome.reasonKey, this._outcome.reason))}\n──────────\n${body}`
            : body;
        this._panel.show(t('ui.outing.card.title', '{0}・{1}', placeName(place), `${stage}・${title}`), shown, buttons, view);
    }

    /** 最近一段的地區結果（一般卡回 null） */
    private _outcomeOf(session: OutingSession): RegionOutcomeView | null {
        const last = session.lastStage();
        if (!last) return null;
        return regionOutcomeOf(last.cardId, last.optionKey, last.success) ?? null;
    }

    private _showLane(session: OutingSession, place: string): void {
        this._last = () => this._showLane(session, place);
        const body = t('ui.outing.lane.body', '第 {0}／共 {1} 段結束，下一段會遇上哪一類事件？只影響下一段。', session.stageIndex, session.totalStages);
        this._panel.show(t('ui.outing.lane.title', '{0}・岔路', placeName(place)), body, LANE_CHOICES.map(l => ({
            label: l === 'steady'
                ? t('ui.outing.lane.steady', '穩行：日常事件')
                : t('ui.outing.lane.wild', '險行：伏筆事件'),
            highlight: false,
            onClick: () => { session.chooseLane(l); this._showCard(session, place); },
        })));
    }

    private _confirmRetreat(session: OutingSession, place: string): void {
        this._panel.show(t('ui.outing.retreat.confirm_title', '確定撤退？'),
            t('ui.outing.retreat.confirm_body', '撤退會保留目前已得獎勵的七成，不給盲盒，這趟到此結束。'),
            [
                { label: t('ui.outing.retreat.confirm', '確定撤退'), highlight: true, onClick: () => this._showResult(session.retreat()) },
                { label: t('ui.outing.retreat.cancel', '繼續出巡'), highlight: false, onClick: () => this._showCard(session, place) },
            ]);
    }

    private _showResult(r: OutingResult | null): void {
        this._last = r ? () => this._showResult(r) : () => this._showBoard();
        // 沒有可結算的（第一段就撤退）：清掉快照
        if (!r) { this._inflight?.clear(); this._showBoard(); return; }
        // 結算成功才清快照（發放失敗則保留，大廳下次會再結算）
        // 盲盒也在此記為待領：總結頁就重整／關閉時，重開靠這筆補發
        if (!this._finishedReported) { this._finishedReported = true; this._armBox(r); this._settled = this._settle(r); }
        const story = buildOutingStory(r.route, harvestOf(r, this._boxNameOf(r)), r.retreated, (key, zh) => (key ? tr(key, zh) : zh));
        if (!story) { void this._afterStory(r); return; }
        this._showStory(r, story);
    }

    /** 有盲盒且接得到帳：記為待領（記憶體＋本機快照）；入帳以 grantKey 擋重複 */
    private _armBox(r: OutingResult): void {
        if (!r.box || !this._claimBox) return;
        const pending = { boxName: this._boxNameOf(r)!, box: r.box, seed: r.seed, actorId: r.actorId };
        this._boxGate.arm(pending);
        if (this._boxStore) savePendingBox(this._boxStore, pending);
    }

    private _boxNameOf(r: OutingResult): string | null {
        if (!r.box) return null;
        return this._box?.kinds[r.box.kind]?.name ?? r.box.kind;
    }

    /** 路上事件演出（不入帳）：大事件一段特別演出、小事件一句好笑的話 */
    private _eventPerformLines(r: OutingResult): string {
        const h = r.eventHighlight;
        if (!h) return '';
        let out = '';
        if (h.big) out += `\n\n${t('ui.outing.story.event_big', '路上遇到大事：全隊停下來看了一場好戲，大家記了很久。')}`;
        if (h.small) out += `\n\n${t('ui.outing.story.event_small', '路上遇到小事：有人差點把帽子丟進水溝，大家笑了一路。')}`;
        return out;
    }

    /** 這趟的故事（總結頁）：路線圖＋每段一句＋最大收穫；按「看獎勵」才接統一領獎畫面與原本的結果面板 */
    private _showStory(r: OutingResult, story: OutingStoryView): void {
        this._last = () => this._showStory(r, story);
        const title = r.retreated ? t('ui.outing.story.title_retreat', '這趟的故事（撤退）') : t('ui.outing.story.title', '這趟的故事');
        const perform = this._eventPerformLines(r);
        const body = `${story.lines.join('\n')}${perform}\n\n${story.harvest}`;
        const team = this._who?.id ? [{ id: this._who.id, name: this._who.name }] : undefined;
        this._panel.show(title, body, [
            { label: t('ui.outing.story.next', '看獎勵'), highlight: true, onClick: () => { void this._afterStory(r); } },
        ], {
            image: this._task ? OUTING_FAMILY_ART[this._task.family] : undefined,
            team,
            route: story.nodes,
        });
    }

    /** 總結頁之後：等結算完，大廳顯示領獎（如有）；有領獎或有盲盒才進結果面板，否則顯示「平安回來了」 */
    private async _afterStory(r: OutingResult): Promise<void> {
        await this._settled;
        const plan = (await this._onStoryDone?.()) ?? null;
        const drop = plan?.moraleDrop ?? 0;
        const ev = plan?.eventMorale ?? 0;
        if ((plan?.hasReward ?? false) || r.box) { this._showResultPanel(r, drop, ev); return; }
        this._showFarewell(r, drop);
    }

    /** 民心被扣的小字（只在總結之後的面板出現，不進領獎畫面） */
    private _moraleDropLine(drop: number): string {
        return drop < 0 ? `\n${t('ui.outing.result.morale_drop', '民心 {0}（撤退的代價）', drop)}` : '';
    }

    private _showFarewell(r: OutingResult, drop: number): void {
        this._last = () => this._showFarewell(r, drop);
        const lines = r.diary.map(p => `${p.index + 1}. ${p.text}`).join('\n');
        this._panel.show(t('ui.outing.farewell.title', '平安回來了'), `${lines}\n\n${r.bubble}${this._moraleDropLine(drop)}`, [
            { label: t('ui.outing.result.again_board', '再看任務板'), onClick: () => this._showBoard() },
            { label: t('ui.outing.close', '關閉'), corner: true, onClick: () => this.close() },
        ]);
    }

    /** 路上遇到的事：單獨一行（民心增量，入帳數字的一部分） */
    private _eventLine(ev: number): string {
        return ev > 0 ? `\n${t('ui.outing.result.event_morale', '路上遇到的事：民心 +{0}', ev)}` : '';
    }

    private _showResultPanel(r: OutingResult, drop = 0, ev = 0): void {
        this._last = () => this._showResultPanel(r, drop, ev);
        const lines = r.diary.map(p => `${p.index + 1}. ${p.text}`).join('\n');
        const title = r.retreated ? t('ui.outing.result.retreat', '出巡撤退')
            : r.perfect ? t('ui.outing.result.perfect', '出巡大成功') : t('ui.outing.result.done', '出巡結束');
        const tail = [
            { label: t('ui.outing.result.again_board', '再看任務板'), onClick: () => { void this._settleBox(() => this._showBoard()); } },
            { label: t('ui.outing.close', '關閉'), corner: true, onClick: () => this.close() },
        ];
        if (!r.box) { this._panel.show(title, `${lines}\n\n${r.bubble}${this._eventLine(ev)}${this._moraleDropLine(drop)}`, tail); return; }
        // 先告知盒種，玩家自己按「打開」才揭示獎品（使用者 12/20 裁定）；離開時若還沒開會自動領（見 _settleBox）
        const box = r.box;
        const boxName = this._box?.kinds[box.kind]?.name ?? box.kind;
        this._armBox(r);
        this._panel.show(title, `${lines}\n\n${r.bubble}${this._eventLine(ev)}${this._moraleDropLine(drop)}\n\n${t('ui.outing.result.box', '滿分！獲得一個「{0}」', boxName)}`, [
            { label: t('ui.outing.result.open', '打開「{0}」', boxName), highlight: true, onClick: () => {
                if (this._claimBox) void this._settleBox(() => undefined);
                else this._showBoxReveal(boxName, box);
            } },
            ...tail,
        ]);
    }

    private async _settle(r: OutingResult): Promise<void> {
        if (!this._onFinished) { this._inflight?.clear(); return; }
        let ok = false;
        try { ok = (await this._onFinished(r)) !== false; } catch (err) { console.warn('[OutingFlow] 出巡結算例外', err); }
        if (ok) this._inflight?.clear();
    }

    /**
     * 待領盒子只領一次：入帳成功後秀結果（列出開到的內容）再由玩家關；
     * 失敗保留待領、給「再試一次」；沒有待領（已領過）就直接走 next。入帳中再進來不重送。
     */
    private async _settleBox(next: () => void): Promise<void> {
        const claim = this._claimBox;
        const r = await this._boxGate.claimOnce(async (p) => {
            if (!claim) return null;
            try {
                const n = await claim(p.box, p.seed, p.actorId);
                // 入帳成功才清待領（先入帳再清；重送靠 grantKey 擋重複）
                if (n !== null && this._boxStore) clearPendingBox(this._boxStore);
                return n;
            } catch (err) { console.warn('[OutingFlow] 盲盒入帳例外', err); return null; }
        });
        if (r.kind === 'busy') return;
        if (r.kind === 'none') { next(); return; }
        if (r.kind === 'fail') {
            const { boxName } = r.pending;
            this._panel.show(t('ui.outing.box.title', '打開「{0}」', boxName), t('ui.outing.box.fail', '這個盒子暫時打不開，稍後再試。'), [
                { label: t('ui.outing.box.retry', '再試一次'), highlight: true, onClick: () => { void this._settleBox(next); } },
                { label: t('ui.outing.close', '關閉'), corner: true, onClick: () => this._closeNow() },
            ]);
            return;
        }
        // 入帳量以真正入帳為準（糧草滿倉會被截斷）；0 代表滿額
        this._showBoxOutcome(r.pending.boxName, r.pending.box, r.applied);
    }

    private _showBoxOutcome(boxName: string, box: { type: string; amount: number }, applied: number): void {
        if (applied === 0 || applied === OUTING_BOX_ALREADY_CLAIMED) {
            this._showRevealPanel(t('ui.outing.box.title', '打開「{0}」', boxName),
                applied === 0
                    ? t('ui.outing.box.full', '盒子裡是：{0}\n已經滿額了，這次沒有入帳。', this._boxLabel(box.type, box.amount))
                    : t('ui.outing.box.claimed', '本季這趟任務的盲盒已經領過，這次沒有再入帳。'),
                [
                    { label: t('ui.outing.result.again_board', '再看任務板'), onClick: () => this._showBoard() },
                    { label: t('ui.outing.close', '關閉'), corner: true, onClick: () => this.close() },
                ]);
            return;
        }
        this._showBoxReveal(boxName, { type: box.type, amount: applied });
    }

    private _boxLabel(type: string, amount: number): string {
        const fallback: Record<string, string> = {
            grain: '糧草', gold: '黃金', fame: '名聲', generalExp: '武將生平功業', officerExp: '官職經驗', troops: '兵力',
            generalCard: '武將卡', legacyCard: '傳承卡', bloodlineResource: '血統資源',
        };
        const name = tr(`ui.outing.item.${type}`, fallback[type] ?? type);
        return t('ui.outing.item.amount', '{0} ×{1}', name, amount);
    }

    private _showBoxReveal(boxName: string, box: { type: string; amount: number }): void {
        const what = this._boxLabel(box.type, box.amount);
        this._showRevealPanel(t('ui.outing.box.title', '打開「{0}」', boxName), t('ui.outing.box.reveal', '盒子裡是：{0}', what), [
            { label: t('ui.outing.result.again_board', '再看任務板'), onClick: () => this._showBoard() },
            { label: t('ui.outing.close', '關閉'), corner: true, onClick: () => this.close() },
        ]);
    }
}
