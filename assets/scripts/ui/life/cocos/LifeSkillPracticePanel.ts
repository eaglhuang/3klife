// @spec-source → 生活技能最小練習小遊戲細則（包 5）；PROG-2-10555 練習面板原型
/**
 * LifeSkillPracticePanel — 生活技能 30 秒練習面板（鍛造、釣魚）的 Cocos 畫面端
 *
 * 狀態與時間推進全在 ui/life/LifeSkillPracticePanelModel.ts（純邏輯）；判定走 core/life 的
 * LifeSkillPracticeEngine，經驗寫回走 GameSession.applyLifeSkillPractice。這裡只負責：
 *  - 三個頁面：選項（pick）、練習中（playing）、結算（result）；節點一次建好，切頁只改 active；
 *  - 版面以父節點比例（0～1）定位，不寫死像素，保留日後直式／橫式覆寫的空間；
 *  - 文字全走 i18n key（t 由外部注入）；
 *  - 武將台詞泡泡（PROG-2-11199）：開始說 start、結果好說 good、失敗或閒置說 fail_or_idle；
 *    台詞檔只在這項練習開始時載入、面板關閉時釋放（core/dialogue/LifeSkillLineService）。
 *  - 通用按時機練習（game='timing'）：沒有專屬小遊戲的生活技能共用，由 skillId 指定技能；
 *    節奏與成敗門檻由 life-skill-practice-mini.json 的 timing 區塊提供，台詞與存檔都以 skillId 為鍵。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import practiceJson from '../../../../resources/data/life-skill-practice-mini.json';
import { parseLifeSkillPracticeConfig, resolvePractice } from '../../../core/life/LifeSkillPracticeEngine';
import type { LifeSkillPracticeConfig, PracticeGameId } from '../../../core/life/LifeSkillPracticeEngine';
import type { ApplyPracticeOutcome } from '../../../core/life/LifeSkillPracticeSave';
import { services } from '../../../core/managers/ServiceLoader';
import {
    heatAt, HeatTune, isHot, isStrikeGame, newPracticeRound, practicePerformanceOf, remainingSec, setPracticeHolding,
    SMITH_HOT_MAX, SMITH_HOT_MIN, settlementProgress, startPracticeRound, tapPracticeRound, tickPracticeRound, practiceSkillIdOf,
} from '../LifeSkillPracticePanelModel';
import type { PracticeRoundState } from '../LifeSkillPracticePanelModel';
import { PRACTICE_QUOTA_CFG } from '../../../core/life/LifeSkillPracticeQuota';
import { DEFAULT_LIFE_SKILLS, findLifeSkillDef } from '../../../core/life/LifeSkills';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';
import type { Translate } from './LifePanelView';
import type { LifeSkillLineKind } from '../../../core/dialogue/LifeSkillLineService';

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
const C_BUBBLE = new Color(255, 244, 214, 255);
const C_BUBBLE_TEXT = new Color(40, 30, 24, 255);

const PRACTICE_CFG: LifeSkillPracticeConfig = parseLifeSkillPracticeConfig(practiceJson as unknown);
/** 通用按時機練習的節奏（資料檔 timing 區塊） */
const TIMING_TUNE: HeatTune = {
    taps: PRACTICE_CFG.games.timing.taps,
    periodSec: PRACTICE_CFG.games.timing.periodSec,
    hotMin: PRACTICE_CFG.games.timing.hotMin,
    hotMax: PRACTICE_CFG.games.timing.hotMax,
};

type Page = 'pick' | 'playing' | 'result';

/** 開啟面板的參數：武將必填；game 有值則略過選項頁直接開始（場景熱區入口）。 */
export interface PracticeOpenOptions {
    readonly generalId: string;
    readonly game?: PracticeGameId;
    /** 生活技能 id（存檔與台詞用）；game 為 timing（通用練習）時必填，其餘未填則以 game 為技能 id */
    readonly skillId?: string;
}

const { ccclass } = _decorator;

@ccclass('LifeSkillPracticePanel')
export class LifeSkillPracticePanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    /** 練習的武將（場景裡點到的那位，PROG-2-10555）；結算與次數都記在他身上 */
    private generalId = '';
    /** 本次練習的生活技能 id（存檔與台詞檔的鍵） */
    private skillKey = '';
    private quotaLb!: Label;
    private state: PracticeRoundState = newPracticeRound();
    private settled = false;
    private page: Page = 'pick';
    private readonly pages: Partial<Record<Page, Node>> = {};

    private titleLb!: Label;
    private timerLb!: Label;
    private hintLb!: Label;
    private heatTrack!: Node;
    private heatHot!: Node;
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
    private bubbleBox!: Node;
    private bubbleLb!: Label;
    /** 目前已載入台詞檔的技能（面板關閉時要離開）；loadSeq 用來丟掉過期的非同步載入 */
    private lineSkill: string | null = null;
    private loadSeq = 0;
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
        if (opts.game) this.start(opts.game, opts.skillId);
    }

    /** 以父節點尺寸的比例定位：fx/fy 為左下角、fw/fh 為寬高（0～1）。 */
    private place(n: Node, fx: number, fy: number, fw: number, fh: number): void {
        const pw = n.parent!.getComponent(UITransform)!;
        placeBox(n, fx * pw.width, fy * pw.height, fw * pw.width, fh * pw.height);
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

        this.bubbleBox = makeBox(panel, 'LineBubble', C_BUBBLE);
        this.bubbleLb = makeLabel(this.bubbleBox, 'Text', 24, C_BUBBLE_TEXT);
        this.bubbleBox.active = false;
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
        this.heatHot = makeBox(this.heatTrack, 'HeatHot', C_HOT);
        this.place(this.heatHot, SMITH_HOT_MIN, 0, SMITH_HOT_MAX - SMITH_HOT_MIN, 1);
        this.heatMark = makeBox(this.heatTrack, 'HeatMark', C_MARK);
        this.strikeBtn = this.button(play, 'Strike', 0.1, 0.22, 0.8, 0.18, C_BTN_ACT, () => this.tap());
        this.strikeLb = this.strikeBtn.getChildByName('Text')!.getComponent(Label)!;

        this.holdBtn = this.button(play, 'Hold', 0.1, 0.22, 0.8, 0.18, C_BTN_ACT, () => undefined);
        this.holdLb = this.holdBtn.getChildByName('Text')!.getComponent(Label)!;
        this.holdBtn.on(Node.EventType.TOUCH_START, () => this.setHolding(true));
        this.holdBtn.on(Node.EventType.TOUCH_END, () => this.setHolding(false));
        this.holdBtn.on(Node.EventType.TOUCH_CANCEL, () => this.setHolding(false));
        this.progressBox = makeBox(play, 'ProgressTrack', C_TRACK);
        this.place(this.progressBox, 0.1, 0.5, 0.8, 0.06);
        this.progressFill = makeBox(this.progressBox, 'ProgressFill', C_FILL);
        this.progressLb = this.text(play, 'ProgressText', 0.1, 0.44, 0.8, 0.05, 22, C_SUB);
        this.tensionBox = makeBox(play, 'TensionTrack', C_TRACK);
        this.place(this.tensionBox, 0.1, 0.6, 0.8, 0.05);
        this.tensionFill = makeBox(this.tensionBox, 'TensionFill', C_TENSION);

        const result = this.makePage(panel, 'result');
        this.resultTitle = this.text(result, 'ResultTitle', 0.05, 0.75, 0.9, 0.09, 44, C_TEXT);
        this.resultExp = this.text(result, 'ResultExp', 0.05, 0.67, 0.9, 0.07, 30, C_GOLD);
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
            this.bubbleBox.active = false;
            this.titleLb.string = this.t('life.practice.title');
            this.pickSmithLb.string = this.t('life.practice.smithing.name');
            this.pickFishLb.string = this.t('life.practice.fishing.name');
            this.refreshQuota();
        }
        for (const lb of this.closeLbs) lb.string = this.t('life.practice.close');
    }

    /** 台詞來源（掛在共用台詞系統底下） */
    private lineSource() {
        return services().dialogue.lifeSkillLineSource(() => services().i18n.currentLocale);
    }

    /** 開始練習：載入該技能台詞檔，載入完說 start 句（期間若換技能或面板已關，丟掉結果） */
    private enterLines(skillId: string): void {
        this.leaveLines();
        const seq = ++this.loadSeq;
        const src = this.lineSource();
        void src.enter(skillId).then(() => {
            if (seq !== this.loadSeq || !this.node.isValid) { src.leave(skillId); return; }
            this.lineSkill = skillId;
            this.sayLine('start');
        });
    }

    private leaveLines(): void {
        this.loadSeq += 1;
        if (this.lineSkill) this.lineSource().leave(this.lineSkill);
        this.lineSkill = null;
    }

    /** 說一句台詞：結算頁泡泡放在關閉鈕上方，其餘頁放在提示文字下方 */
    private sayLine(kind: LifeSkillLineKind): void {
        const game = this.lineSkill;
        if (!game) return;
        const text = this.lineSource().lineFor(this.generalId, game, kind);
        if (!text) { this.bubbleBox.active = false; return; }
        if (this.page === 'result') this.place(this.bubbleBox, 0.05, 0.175, 0.9, 0.07);
        else this.place(this.bubbleBox, 0.05, 0.66, 0.9, 0.08);
        const ui = this.bubbleBox.getComponent(UITransform)!;
        const lbUi = this.bubbleLb.node.getComponent(UITransform)!;
        placeBox(this.bubbleLb.node, 0, 0, ui.width, ui.height);
        fitLabel(this.bubbleLb, lbUi.width, lbUi.height, 12);
        this.bubbleLb.string = text;
        this.bubbleBox.active = true;
    }

    protected onDestroy(): void {
        this.leaveLines();
    }

    /** 本季剩餘次數顯示（換季即自動歸零，見 LifeSkillPracticeQuota） */
    private refreshQuota(): void {
        const session = services().session;
        const left = session.practiceRemaining(this.generalId);
        this.quotaLb.string = left > 0
            ? this.t('life.practice.quota.left', String(left), String(PRACTICE_QUOTA_CFG.perGeneralPerSeason))
            : this.t('life.practice.quota.exhausted');
    }

    /** 技能名稱：有該技能的四語系名稱就用；沒有（通用練習的缺名技能）退回通用標題。 */
    private skillTitle(skillId: string): string {
        const k = `life.skill.${skillId}`;
        const name = this.t(k);
        const missing = !name || name === k || name.includes('undefined');
        return missing ? this.t('life.practice.timing.name') : name;
    }

    private start(game: PracticeGameId, skillId?: string): void {
        if (game !== 'smithing' && game !== 'fishing' && game !== 'timing') return;
        // 解析不到技能 id（例如通用按時機沒給 skillId）就不開練習，絕不組出含 undefined 的鍵
        const key = practiceSkillIdOf(game, skillId);
        if (!key) return;
        if (services().session.practiceRemaining(this.generalId) <= 0) {
            this.showPage('pick');
            this.refreshQuota();
            return;
        }
        const tune = game === 'timing' ? TIMING_TUNE : undefined;
        this.state = startPracticeRound(newPracticeRound(), game, tune);
        this.skillKey = key;
        this.enterLines(key);
        this.settled = false;
        this.titleLb.string = game === 'timing' ? this.skillTitle(key) : this.t(`life.practice.${game}.name`);
        this.hintLb.string = this.t(`life.practice.${game}.hint`);
        this.strikeLb.string = this.t('life.practice.smithing.strike');
        this.holdLb.string = this.t('life.practice.fishing.hold');
        const isStrike = isStrikeGame(game);
        this.heatTrack.active = isStrike;
        this.strikeBtn.active = isStrike;
        this.holdBtn.active = !isStrike;
        this.progressBox.active = !isStrike;
        this.progressLb.node.active = !isStrike;
        this.tensionBox.active = !isStrike;
        if (isStrike) {
            const t = this.state.tune;
            this.place(this.heatHot, t.hotMin, 0, t.hotMax - t.hotMin, 1);
        }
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
        if (isStrikeGame(s.game)) {
            const t = s.tune;
            this.strikeLb.string = `${this.t('life.practice.smithing.strike')} ${s.strikes}/${t.taps}`;
            this.place(this.heatMark, Math.min(0.98, heatAt(s.elapsedSec, t.periodSec)), 0, 0.02, 1);
            setBoxColor(this.heatTrack, isHot(s.elapsedSec, t.hotMin, t.hotMax, t.periodSec) ? C_HOT : C_TRACK);
        } else if (s.game === 'fishing') {
            this.progressLb.string = `${Math.floor(s.progress)}%`;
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
        const out = session.applyLifeSkillPractice(this.generalId, this.skillKey, result);
        this.showResult(result.outcome, out);
        this.sayLine(out.ok && result.outcome === 'success' ? 'good' : 'fail_or_idle');
    }

    /**
     * 結算頁：一定顯示「本次獲得熟練度」與目前進度（條＋數字＋距下一級還差多少）；
     * 只有真的升級才改用「等級 A → B」並以金字強調，未升級不顯示 A → A。
     */
    private showResult(outcome: string, out: ApplyPracticeOutcome): void {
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
        // 第二批技能自帶等級門檻（levelExp），進度要用該技能自己的曲線，不可沿用全域表
        const curve = findLifeSkillDef(DEFAULT_LIFE_SKILLS, out.skillId)?.levelExp;
        const p = settlementProgress(DEFAULT_LIFE_SKILLS, out.expAfter, curve);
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
            : this.t('life.practice.result.progress', String(p.intoLevel), String(p.bandSize));
        this.resultToNextLb.string = p.maxed
            ? this.t('life.practice.result.capped')
            : this.t('life.practice.result.toNext', String(p.toNext), String(p.level + 1));
        this.resultNote.string = out.leveledUp
            ? this.t('life.practice.result.levelUp')
            : (out.capped ? this.t('life.practice.result.capped') : '');
    }
}
