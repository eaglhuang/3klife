// @spec-source → 生活技能最小練習小遊戲細則（包 5）；PROG-2-10555 練習面板原型
/**
 * LifeSkillPracticePanel — 生活技能 30 秒練習面板（鍛造、釣魚）的 Cocos 畫面端
 *
 * 狀態與時間推進全在 ui/life/LifeSkillPracticePanelModel.ts（純邏輯）；判定走 core/life 的
 * LifeSkillPracticeEngine，經驗寫回走 GameSession.applyLifeSkillPractice。這裡只負責：
 *  - 三個頁面：選項（pick）、練習中（playing）、結算（result）；節點一次建好，切頁只改 active；
 *  - 版面以父節點比例（0～1）定位，不寫死像素，保留日後直式／橫式覆寫的空間；
 *  - 文字全走 i18n key（t 由外部注入）。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import practiceJson from '../../../../resources/data/life-skill-practice-mini.json';
import { parseLifeSkillPracticeConfig, resolvePractice } from '../../../core/life/LifeSkillPracticeEngine';
import type { LifeSkillPracticeConfig, PracticeGameId } from '../../../core/life/LifeSkillPracticeEngine';
import type { ApplyPracticeOutcome } from '../../../core/life/LifeSkillPracticeSave';
import { services } from '../../../core/managers/ServiceLoader';
import {
    FISH_DRAW_PROGRESS_MIN, FISH_SNAP_TENSION, FISH_TENSION_UP_PER_SEC, FISH_TENSION_WARN_AT,
    fishingNoteOf, heatAt, isHot, newPracticeRound, practicePerformanceOf, remainingSec, setPracticeHolding,
    SMITH_HOT_MAX, SMITH_HOT_MIN, SMITH_STRIKES, settlementProgress, startPracticeRound, tapPracticeRound, tickPracticeRound,
} from '../LifeSkillPracticePanelModel';
import type { FishingNote, PracticeRoundState } from '../LifeSkillPracticePanelModel';
import { PRACTICE_QUOTA_CFG } from '../../../core/life/LifeSkillPracticeQuota';
import { DEFAULT_LIFE_SKILLS } from '../../../core/life/LifeSkills';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_ACT = new Color(214, 160, 60, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
// 軌道與紅熱區對比（WCAG 約 5.6:1）：非紅熱狀態下紅區要一眼看得清楚
const C_TRACK = new Color(24, 28, 40, 255);
const C_HOT = new Color(255, 96, 48, 255);
const C_MARK = new Color(255, 240, 190, 255);
const C_FILL = new Color(90, 190, 230, 255);
const C_TENSION = new Color(230, 110, 90, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

const PRACTICE_CFG: LifeSkillPracticeConfig = parseLifeSkillPracticeConfig(practiceJson as unknown);

type Page = 'pick' | 'playing' | 'result';

/** 開啟面板的參數：武將必填；game 有值則略過選項頁直接開始（場景熱區入口）。 */
export interface PracticeOpenOptions {
    readonly generalId: string;
    readonly game?: PracticeGameId;
}

const { ccclass } = _decorator;

@ccclass('LifeSkillPracticePanel')
export class LifeSkillPracticePanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    /** 練習的武將（場景裡點到的那位，PROG-2-10555）；結算與次數都記在他身上 */
    private generalId = '';
    private quotaLb!: Label;
    private state: PracticeRoundState = newPracticeRound();
    private settled = false;
    private page: Page = 'pick';
    private readonly pages: Partial<Record<Page, Node>> = {};

    private titleLb!: Label;
    private timerLb!: Label;
    private hintLb!: Label;
    private heatTrack!: Node;
    private heatMark!: Node;
    private strikeBtn!: Node;
    private strikeLb!: Label;
    private holdBtn!: Node;
    private holdLb!: Label;
    private progressBox!: Node;
    private progressFill!: Node;
    private progressLb!: Label;
    private tensionBox!: Node;
    private tensionFill!: Node;
    private tensionLegendLb!: Label;
    private resultTitle!: Label;
    private resultExp!: Label;
    private resultLevel!: Label;
    private resultNote!: Label;
    private resultProgressLb!: Label;
    private resultBarBox!: Node;
    private resultBarFill!: Node;
    private resultToNextLb!: Label;
    private pickSmithLb!: Label;
    private pickFishLb!: Label;
    /** 「關閉」鈕的文字（選項頁與結算頁各一個） */
    private readonly closeLbs: Label[] = [];

    /**
     * 開啟練習面板：掛在 parent 底下、覆蓋整個 parent；關閉即銷毀根節點。
     * opts.game 有值＝從場景熱區進來，直接開始該項練習；無值＝停在選項頁。
     */
    public static open(parent: Node, t: Translate, onClose: () => void, opts: PracticeOpenOptions): LifeSkillPracticePanel {
        const root = newUiNode('LifeSkillPractice', parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        // 根節點錨點為左下角；父節點錨點若在中心（場景慣例），需位移到覆蓋父節點，否則面板會錯位
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const panel = root.addComponent(LifeSkillPracticePanel);
        panel.init(t, () => { if (root.isValid) root.destroy(); onClose(); }, opts);
        return panel;
    }

    public init(t: Translate, onClose: () => void, opts: PracticeOpenOptions): void {
        this.t = t;
        this.onClose = onClose;
        this.generalId = opts.generalId;
        this.build();
        this.showPage('pick');
        if (opts.game) this.start(opts.game);
    }

    /** 以父節點尺寸的比例定位：fx/fy 為左下角、fw/fh 為寬高（0～1）。 */
    private place(n: Node, fx: number, fy: number, fw: number, fh: number): void {
        const pw = n.parent!.getComponent(UITransform)!;
        placeBox(n, fx * pw.width, fy * pw.height, fw * pw.width, fh * pw.height);
    }

    /**
     * 取 i18n 文字；key 尚未在語系檔登錄時改用 fallback（繁中白話），並代入 {0}{1}… 參數。
     * 新增的釣魚文字 key 待四語系檔補上後，fallback 即不再使用。
     */
    private tx(key: string, fallback: string, ...args: string[]): string {
        const s = this.t(key, ...args);
        const out = s === key ? fallback : s;
        return out.replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');
    }

    private text(parent: Node, name: string, fx: number, fy: number, fw: number, fh: number, size: number, color: Color): Label {
        const box = newUiNode(name, parent);
        this.place(box, fx, fy, fw, fh);
        const lb = makeLabel(box, 'Text', size, color, 'center');
        const ui = box.getComponent(UITransform)!;
        fitLabel(lb, ui.width, ui.height);
        return lb;
    }

    private button(parent: Node, name: string, fx: number, fy: number, fw: number, fh: number, color: Color, onTap: () => void): Node {
        const box = makeBox(parent, name, color);
        this.place(box, fx, fy, fw, fh);
        const lb = makeLabel(box, 'Text', 28, C_TEXT);
        const ui = box.getComponent(UITransform)!;
        fitLabel(lb, ui.width, ui.height);
        box.on(Node.EventType.TOUCH_END, onTap);
        return box;
    }

    private makePage(panel: Node, p: Page): Node {
        const n = newUiNode(p, panel);
        this.place(n, 0, 0, 1, 1);
        this.pages[p] = n;
        return n;
    }

    private build(): void {
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        this.place(scrim, 0, 0, 1, 1);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        const panel = makeBox(this.node, 'Panel', C_PANEL);
        this.place(panel, 0.2, 0.18, 0.6, 0.64);

        this.titleLb = this.text(panel, 'Title', 0.03, 0.86, 0.66, 0.1, 34, C_GOLD);
        this.timerLb = this.text(panel, 'Timer', 0.72, 0.9, 0.24, 0.06, 26, C_SUB);

        const pick = this.makePage(panel, 'pick');
        this.pickSmithLb = this.button(pick, 'PickSmithing', 0.1, 0.5, 0.8, 0.14, C_BTN, () => this.start('smithing')).getChildByName('Text')!.getComponent(Label)!;
        this.pickFishLb = this.button(pick, 'PickFishing', 0.1, 0.3, 0.8, 0.14, C_BTN, () => this.start('fishing')).getChildByName('Text')!.getComponent(Label)!;
        this.quotaLb = this.text(pick, 'Quota', 0.1, 0.19, 0.8, 0.07, 24, C_SUB);
        this.closeLbs.push(this.button(pick, 'CloseA', 0.3, 0.06, 0.4, 0.12, C_CLOSE, () => this.onClose()).getChildByName('Text')!.getComponent(Label)!);

        const play = this.makePage(panel, 'playing');
        this.hintLb = this.text(play, 'Hint', 0.05, 0.76, 0.9, 0.08, 24, C_SUB);
        this.heatTrack = makeBox(play, 'HeatTrack', C_TRACK);
        this.place(this.heatTrack, 0.1, 0.5, 0.8, 0.07);
        const hot = makeBox(this.heatTrack, 'HeatHot', C_HOT);
        this.place(hot, SMITH_HOT_MIN, 0, SMITH_HOT_MAX - SMITH_HOT_MIN, 1);
        this.heatMark = makeBox(this.heatTrack, 'HeatMark', C_MARK);
        this.strikeBtn = this.button(play, 'Strike', 0.1, 0.22, 0.8, 0.18, C_BTN_ACT, () => this.tap());
        this.strikeLb = this.strikeBtn.getChildByName('Text')!.getComponent(Label)!;

        this.holdBtn = this.button(play, 'Hold', 0.1, 0.22, 0.8, 0.18, C_BTN_ACT, () => undefined);
        this.holdLb = this.holdBtn.getChildByName('Text')!.getComponent(Label)!;
        this.holdBtn.on(Node.EventType.TOUCH_START, () => this.setHolding(true));
        this.holdBtn.on(Node.EventType.TOUCH_END, () => this.setHolding(false));
        this.holdBtn.on(Node.EventType.TOUCH_CANCEL, () => this.setHolding(false));
        this.tensionLegendLb = this.text(play, 'TensionLegend', 0.1, 0.7, 0.8, 0.05, 22, C_SUB);
        this.tensionBox = makeBox(play, 'TensionTrack', C_TRACK);
        this.place(this.tensionBox, 0.1, 0.63, 0.8, 0.05);
        // 預警區（琥珀色）：張力進入此區即快斷線，畫在填色條下面
        const warn = makeBox(this.tensionBox, 'TensionWarn', new Color(255, 170, 60, 255));
        this.place(warn, FISH_TENSION_WARN_AT, 0, 1 - FISH_TENSION_WARN_AT, 1);
        this.tensionFill = makeBox(this.tensionBox, 'TensionFill', C_TENSION);
        this.progressBox = makeBox(play, 'ProgressTrack', C_TRACK);
        this.place(this.progressBox, 0.1, 0.52, 0.8, 0.06);
        this.progressFill = makeBox(this.progressBox, 'ProgressFill', C_FILL);
        // 平手刻度線：進度過此線（超時）即判平手
        const drawMark = makeBox(this.progressBox, 'DrawMark', C_MARK);
        this.place(drawMark, FISH_DRAW_PROGRESS_MIN / 100 - 0.003, 0, 0.006, 1);
        this.progressLb = this.text(play, 'ProgressText', 0.1, 0.46, 0.8, 0.05, 22, C_SUB);

        const result = this.makePage(panel, 'result');
        this.resultTitle = this.text(result, 'ResultTitle', 0.05, 0.8, 0.9, 0.12, 44, C_TEXT);
        this.resultExp = this.text(result, 'ResultExp', 0.05, 0.69, 0.9, 0.09, 30, C_GOLD);
        this.resultLevel = this.text(result, 'ResultLevel', 0.05, 0.6, 0.9, 0.07, 28, C_TEXT);
        this.resultProgressLb = this.text(result, 'ResultProgress', 0.05, 0.52, 0.9, 0.06, 24, C_SUB);
        this.resultBarBox = makeBox(result, 'ResultBarTrack', C_TRACK);
        this.place(this.resultBarBox, 0.1, 0.45, 0.8, 0.05);
        this.resultBarFill = makeBox(this.resultBarBox, 'ResultBarFill', C_FILL);
        this.resultToNextLb = this.text(result, 'ResultToNext', 0.05, 0.36, 0.9, 0.06, 24, C_SUB);
        this.resultNote = this.text(result, 'ResultNote', 0.05, 0.25, 0.9, 0.07, 24, C_GOLD);
        this.closeLbs.push(this.button(result, 'CloseB', 0.3, 0.05, 0.4, 0.12, C_CLOSE, () => this.onClose()).getChildByName('Text')!.getComponent(Label)!);
    }

    private showPage(p: Page): void {
        this.page = p;
        for (const k of ['pick', 'playing', 'result'] as Page[]) {
            const n = this.pages[k];
            if (n) n.active = k === p;
        }
        if (p !== 'playing') this.timerLb.string = '';
        if (p === 'pick') {
            this.titleLb.string = this.t('life.practice.title');
            this.pickSmithLb.string = this.t('life.practice.smithing.name');
            this.pickFishLb.string = this.t('life.practice.fishing.name');
            this.refreshQuota();
        }
        for (const lb of this.closeLbs) lb.string = this.t('life.practice.close');
    }

    /** 本季剩餘次數顯示（換季即自動歸零，見 LifeSkillPracticeQuota） */
    private refreshQuota(): void {
        const session = services().session;
        const left = session.practiceRemaining(this.generalId);
        this.quotaLb.string = left > 0
            ? this.t('life.practice.quota.left', String(left), String(PRACTICE_QUOTA_CFG.perGeneralPerSeason))
            : this.t('life.practice.quota.exhausted');
    }

    private start(game: PracticeGameId): void {
        if (game !== 'smithing' && game !== 'fishing') return;
        if (services().session.practiceRemaining(this.generalId) <= 0) {
            this.showPage('pick');
            this.refreshQuota();
            return;
        }
        this.state = startPracticeRound(newPracticeRound(), game);
        this.settled = false;
        this.titleLb.string = this.t(`life.practice.${game}.name`);
        this.hintLb.string = this.t(`life.practice.${game}.hint`);
        this.strikeLb.string = this.t('life.practice.smithing.strike');
        this.holdLb.string = this.t('life.practice.fishing.hold');
        const isSmith = game === 'smithing';
        this.heatTrack.active = isSmith;
        this.strikeBtn.active = isSmith;
        this.holdBtn.active = !isSmith;
        this.progressBox.active = !isSmith;
        this.progressLb.node.active = !isSmith;
        this.tensionBox.active = !isSmith;
        this.tensionLegendLb.node.active = !isSmith;
        this.tensionLegendLb.string = this.tx('life.practice.fishing.tensionLegend', '張力條：琥珀色區快斷線，超過就放開');
        this.showPage('playing');
        this.refresh();
    }

    private tap(): void {
        this.state = tapPracticeRound(this.state);
        this.refresh();
        // 第 5 下敲完會直接進入 result，update() 只處理 playing，這裡要自行結算（否則卡在 5/5 無法離開）
        if (this.state.phase === 'result' && !this.settled) this.settle();
    }

    private setHolding(on: boolean): void {
        this.state = setPracticeHolding(this.state, on);
    }

    public update(dt: number): void {
        if (this.page !== 'playing' || this.state.phase !== 'playing') return;
        this.state = tickPracticeRound(this.state, dt);
        this.refresh();
        if (this.state.phase === 'result' && !this.settled) this.settle();
    }

    private refresh(): void {
        const s = this.state;
        this.timerLb.string = `${Math.ceil(remainingSec(s))}s`;
        if (s.game === 'smithing') {
            this.strikeLb.string = `${this.t('life.practice.smithing.strike')} ${s.strikes}/${SMITH_STRIKES}`;
            this.place(this.heatMark, Math.min(0.98, heatAt(s.elapsedSec)), 0, 0.02, 1);
            setBoxColor(this.heatTrack, isHot(s.elapsedSec) ? C_HOT : C_TRACK);
        } else if (s.game === 'fishing') {
            this.progressLb.string = s.readyLeftSec > 0
                ? this.tx('life.practice.fishing.ready', '準備中，{0} 秒後開始收線', String(Math.ceil(s.readyLeftSec)))
                : `${Math.floor(s.progress)}%`;
            this.place(this.progressFill, 0, 0, s.progress / 100, 1);
            this.place(this.tensionFill, 0, 0, s.tension, 1);
        }
    }

    /** 練習結束：判定、寫回存檔、切到結算頁（只做一次）。 */
    private settle(): void {
        this.settled = true;
        const perf = practicePerformanceOf(this.state);
        if (!perf) return;
        const result = resolvePractice(PRACTICE_CFG, perf, Math.random);
        const session = services().session;
        const out = session.applyLifeSkillPractice(this.generalId, result.game, result);
        this.showResult(result.outcome, out, fishingNoteOf(this.state), this.state.progress);
    }

    /** 釣魚結算的原因說明（白話）；key 未登錄時用 fallback。 */
    private fishReason(note: FishingNote, progress: number): string {
        switch (note) {
            case 'complete':
                return this.tx('life.practice.fishing.note.complete', '魚集滿了，收線成功！');
            case 'snapped':
                return this.tx('life.practice.fishing.note.snapped',
                    `線斷了：張力滿格。連續按住超過約 ${Math.round(FISH_SNAP_TENSION / FISH_TENSION_UP_PER_SEC)} 秒就會斷，按一下放一下`,
                    String(Math.round(FISH_SNAP_TENSION / FISH_TENSION_UP_PER_SEC)));
            case 'neverHeld':
                return this.tx('life.practice.fishing.note.neverHeld', '魚沒上鉤：整場都沒按住收線，按住按鈕才會推進度');
            case 'short':
                return this.tx('life.practice.fishing.note.short', '收線不夠：進度只到 {0}%，要過 {1}% 才算勉強過關',
                    String(Math.floor(progress)), String(FISH_DRAW_PROGRESS_MIN));
            case 'draw':
                return this.tx('life.practice.fishing.note.draw', '時間到：進度已過半，算勉強過關');
        }
    }

    /**
     * 結算頁：一定顯示「本次獲得熟練度」與目前進度（條＋數字＋距下一級還差多少）；
     * 只有真的升級才改用「等級 A → B」並以金字強調，未升級不顯示 A → A。
     */
    private showResult(outcome: string, out: ApplyPracticeOutcome, note: FishingNote | null, progress: number): void {
        this.showPage('result');
        this.resultTitle.string = this.t(`life.practice.result.${outcome}`);
        if (!out.ok) {
            this.resultExp.string = '';
            this.resultLevel.string = '';
            this.resultProgressLb.string = '';
            this.resultToNextLb.string = '';
            this.resultBarFill.active = false;
            this.resultNote.string = this.t(out.reason === 'quotaExhausted' ? 'life.practice.quota.exhausted' : 'life.practice.result.noSave');
            return;
        }
        const p = settlementProgress(DEFAULT_LIFE_SKILLS, out.expAfter);
        this.resultExp.string = this.t('life.practice.result.exp', String(out.gained));
        if (out.leveledUp) {
            this.resultLevel.string = this.t('life.practice.result.level', String(out.levelBefore), String(out.levelAfter));
            this.resultLevel.color = C_GOLD;
        } else {
            this.resultLevel.string = this.t('life.practice.result.current', String(p.level));
            this.resultLevel.color = C_TEXT;
        }
        this.resultBarFill.active = true;
        this.place(this.resultBarFill, 0, 0, p.fraction, 1);
        this.resultProgressLb.string = p.maxed
            ? this.t('life.practice.result.maxedProgress')
            : this.t('life.practice.result.progress', String(p.totalExp), String(p.nextExp));
        this.resultToNextLb.string = p.maxed
            ? this.t('life.practice.result.capped')
            : this.t('life.practice.result.toNext', String(p.toNext), String(p.level + 1));
        // 釣魚先說明成敗原因，再接升級／上限訊息
        const reason = note ? this.fishReason(note, progress) : '';
        const levelNote = out.leveledUp
            ? this.t('life.practice.result.levelUp')
            : (out.capped ? this.t('life.practice.result.capped') : '');
        this.resultNote.string = [reason, levelNote].filter((x) => x !== '').join('　');
    }
}
