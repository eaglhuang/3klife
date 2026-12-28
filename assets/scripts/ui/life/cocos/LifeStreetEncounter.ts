// @spec-source → 出城逛逛 UX「奇遇」橫式-6～9（PROG-2-12396）
/**
 * LifeStreetEncounter — 大街上的奇遇：「！」記號＋左下提示條 → 說話頁（接或不接）→ 玩一局 → 謝禮
 *
 * 街上只放「！」與稱呼；說話頁立繪讀 life/street/encounter_npcs/<sprite>，缺圖時不顯示（不用剪影頂）。謝禮只列真的會入帳的（銀兩；熟練度由練習面板自己結算）。
 * 抽選規則在 core/life/StreetEncounterRoller；這裡只做畫面與把結果寫回存檔。
 */
import { Color, Node } from 'cc';
import { encounterBarRect } from '../LifeMailEnvelopeLayout';
import { cssUnit } from '../LifeSlotSkip';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { isPortrait, uiUnitH } from '../LifePortraitLayout';
import { MaterialPlate } from '../../components/MaterialPlate';
import { LifeTalkPage } from './LifeTalkPage';
import type { TalkPageButton } from './LifeTalkPage';
import { LifeSkillPracticePanel } from './LifeSkillPracticePanel';
import type { HintStorage } from '../LifeFirstVisitHint';
import type { PracticeGameId, PracticeResult } from '../../../core/life/LifeSkillPracticeEngine';
import { declineEncounter, dismissMinor } from '../../../core/life/StreetEncounterRoller';
import type { StreetEncounterData, StreetEncounterDef, StreetEncounterState } from '../../../core/life/StreetEncounterRoller';
import { earnEncounterSilver } from '../../../core/life/StreetEncounterReward';
import { enterStreetEncounter } from '../../../core/life/StreetEncounterPlay';
import { createLifeRngFor } from '../../../core/life/LifeClock';
import { PROTAGONIST_PRACTICE_ID } from '../../../core/life/LifeSkills';
import { services } from '../../../core/managers/ServiceLoader';
import dataJson from '../../../../resources/data/street-encounters.json';
import hotspotsJson from '../../../../resources/data/life-practice-hotspots.json';

const DATA = dataJson as unknown as StreetEncounterData;
const NPC_NAMES = new Map((dataJson as unknown as { encounters: { id: string; npc: { name: string } }[] }).encounters.map((e) => [e.id, e.npc.name]));
/** 奇遇人物立繪：life/street/encounter_npcs/<npc.sprite>.png（Texture2D）；沒圖時說話頁維持無立繪 */
const NPC_SPRITES = new Map((dataJson as unknown as { encounters: { id: string; npc: { sprite?: string } }[] }).encounters.map((e) => [e.id, e.npc.sprite ?? '']));
const HOTSPOTS = (hotspotsJson as unknown as { hotspots: { skillId: string; game: PracticeGameId }[] }).hotspots;

/** 路邊事件橫幅的白瓷配色：瓷面藍字、藍釉主鈕（圖載入前先鋪同色底） */
const BAR_FILL = new Color(251, 248, 240, 255);
const GO_FILL = new Color(47, 127, 158, 255);
const BAR_INK = new Color(23, 68, 90, 255);
const GO_INK = new Color(255, 250, 240, 255);

type SettleHook = { settleWith(result: PracticeResult): void };

export interface StreetEncounterHost {
    readonly parent: Node;
    readonly size: () => { w: number; h: number };
    /** 缺譯時回傳 fallback */
    readonly tr: (key: string, fallback: string) => string;
    readonly t: (key: string, ...args: string[]) => string;
    /** 說明卡「已看過」的本機偏好；沒傳就無法記住（說明卡仍會顯示） */
    readonly storage?: HintStorage | null;
}

export class LifeStreetEncounter {
    private layer: Node | null = null;
    private page: LifeTalkPage | null = null;
    private onStreet = false;
    private accepted = false;
    private shownDef: StreetEncounterDef | null = null;

    public constructor(private readonly host: StreetEncounterHost) {}

    /** 開著說話頁或小遊戲時，街上的點擊不該再挑到人 */
    public get busy(): boolean {
        return !!this.page || !!this.host.parent.getChildByName('LifeSkillPractice');
    }

    /** 換場景時呼叫；只有「剛走進大街」那一下才抽 */
    public setOnStreet(onStreet: boolean, season: number, slotSeq: number, timeOfDay: string): void {
        if (onStreet === this.onStreet) return;
        this.onStreet = onStreet;
        this.close();
        if (!onStreet) return;
        const session = services().session;
        const state = session.streetEncounterState;
        const def = enterStreetEncounter(DATA, state, { sceneId: 'mkt_street', timeOfDay, season, firstStreetVisit: !state.firstVisitDone }, createLifeRngFor('*', season, slotSeq, 'street-minor'));
        session.setStreetEncounterState(state);
        if (def) this.showOnStreet(def);
    }

    /** 提示卡現在佔的位置（信封鈕要讓開）；沒掛提示卡回 null */
    public barRect(): { x: number; y: number; w: number; h: number } | null {
        if (!this.layer?.isValid) return null;
        const { w, h } = this.host.size();
        return encounterBarRect(w, h, uiUnitH(w, h), isPortrait(w, h));
    }

    /** 畫面尺寸變了（直橫切換）：提示卡照新尺寸重畫，層級與顯示狀態不變 */
    public relayout(): void {
        const old = this.layer;
        const def = this.shownDef;
        if (!old?.isValid || !def) return;
        const index = old.getSiblingIndex();
        const active = old.active;
        old.removeFromParent();
        old.destroy();
        this.showOnStreet(def);
        this.layer!.setSiblingIndex(index);
        this.layer!.active = active;
    }

    /** 其他互動進行中暫時藏起提示卡 */
    public setHidden(hidden: boolean): void {
        if (this.layer?.isValid && this.layer.active === hidden) this.layer.active = !hidden;
    }

    public close(): void {
        this.closePage();
        if (this.layer?.isValid) {
            this.layer.removeFromParent();
            this.layer.destroy();
        }
        this.layer = null;
        this.accepted = false;
    }

    private closePage(): void {
        this.page?.close();
        this.page = null;
    }

    private nameOf(def: StreetEncounterDef): string {
        return this.host.tr(`life.encounter_street.name.${def.id}`, NPC_NAMES.get(def.id) ?? def.id);
    }

    private line(def: StreetEncounterDef, key: string): string {
        return (def.lines[key] ?? []).join('\n');
    }

    private showOnStreet(def: StreetEncounterDef): void {
        const { w, h } = this.host.size();
        const layer = newUiNode('LifeStreetEncounter', this.host.parent);
        this.layer = layer;
        this.shownDef = def;
        const open = (): void => this.openAsk(def);
        // 直式：高度以寬度換算、提示條加寬並疊在底部按鈕上方（橫式數值不變）
        const p = isPortrait(w, h);
        const u = uiUnitH(w, h);
        // 街坊沒有自己的全身圖：路面上不放名牌與驚嘆號（會像掛在旁邊的武將身上），只留下方提示卡
        const bar = encounterBarRect(w, h, u, p);
        const bx = bar.x, by = bar.y;
        const barW = bar.w, textW = w * (p ? 0.64 : 0.2), goW = w * (p ? 0.27 : 0.1);
        this.box(layer, 'Bar', bx, by, barW, u * 0.13, 'sub', '', 0, open);
        this.text(layer, 'BarTitle', this.host.tr(`life.encounter_street.hint.${def.id}`, `${this.nameOf(def)}好像需要幫忙`), bx + w * 0.012, by + u * 0.065, textW, u * 0.045, u * 0.031);
        this.text(layer, 'BarSub', this.host.tr('life.encounter_street.no_penalty', '不幫也沒關係'), bx + w * 0.012, by + u * 0.022, textW, u * 0.04, u * 0.026);
        this.box(layer, 'BarGo', bx + barW - goW - w * 0.01, by + u * 0.022, goW, u * 0.086, 'main', this.host.tr('life.encounter_street.go', '過去看看'), u * 0.032, open);
    }

    private box(parent: Node, name: string, x: number, y: number, w: number, h: number, kind: 'main' | 'sub', value: string, size: number, onTap: () => void): void {
        const main = kind === 'main';
        const node = makeBox(parent, name, main ? GO_FILL : BAR_FILL);
        placeBox(node, x, y, w, h);
        if (value) {
            const lb = makeLabel(node, 'Text', this.readable(size), main ? GO_INK : BAR_INK);
            lb.string = value;
            placeBox(lb.node, 0, 0, w, h);
        }
        MaterialPlate.attach(node, { material: 'porcelain', kind });
        node.on(Node.EventType.TOUCH_END, onTap);
    }

    private text(parent: Node, name: string, value: string, x: number, y: number, w: number, h: number, size: number): void {
        const font = this.readable(size);
        const lb = makeLabel(parent, name, font, BAR_INK, 'left');
        lb.string = value;
        // 框至少一行高，免得自動縮字把字縮回去
        const lineH = Math.max(h, lb.lineHeight);
        placeBox(lb.node, x, y - (lineH - h) / 2, w, lineH);
    }

    /** 路邊事件列的字至少 14 CSS px */
    private readable(size: number): number {
        const v = this.host.size();
        return Math.round(Math.max(size, 14 * cssUnit(v.w, v.h)));
    }

    private openPage(def: StreetEncounterDef, title: string, line: string, buttons: TalkPageButton[]): void {
        this.closePage();
        const { w, h } = this.host.size();
        const street = this.host.t('life.sign.mkt_street');
        this.page = new LifeTalkPage(this.host.parent, w, h, {
            texts: { back: `‹ ${street}`, title, subtitle: this.host.tr('life.encounter_street.subtitle', '街上遇到的人'), name: this.nameOf(def) },
            portraitPaths: NPC_SPRITES.get(def.id) ? [`life/street/encounter_npcs/${NPC_SPRITES.get(def.id)}/texture`] : [],
            bond: null,
            line,
            buttons,
            onBack: () => this.closePage(),
        });
    }

    private openAsk(def: StreetEncounterDef): void {
        const silver = Number(def.reward.silver) || 0;
        const task = `${this.host.tr('life.encounter_street.task', '要做的事：玩一局')}${this.host.t(`life.skill.${def.task.skill}`)}`;
        const reward = `${this.host.tr('life.encounter_street.reward', '謝禮：銀兩')} ${silver}`;
        const text = `${this.line(def, this.accepted ? 'accept' : 'ask')}\n\n${task}\n${reward}`;
        this.openPage(def, this.nameOf(def), text, [
            { name: 'EncounterDecline', title: this.host.tr('life.encounter_street.decline', '先不了'), sub: this.host.tr('life.encounter_street.decline_sub', '沒有損失'), onTap: () => this.decline(def) },
            { name: 'EncounterAccept', title: this.host.tr('life.encounter_street.accept', '我來幫忙'), sub: this.host.tr('life.encounter_street.accept_sub', '接下這件事'), primary: true, onTap: () => this.play(def) },
        ]);
    }

    private decline(def: StreetEncounterDef): void {
        const session = services().session;
        const state: StreetEncounterState = session.streetEncounterState;
        declineEncounter(DATA, state, def.id, state.season);
        session.setStreetEncounterState(state);
        void session.save();
        this.close();
    }

    private play(def: StreetEncounterDef): void {
        const skillId = def.task.skill ?? '';
        const game = HOTSPOTS.find((s) => s.skillId === skillId)?.game;
        if (!game) return;
        this.accepted = true;
        this.closePage();
        let granted: ReturnType<LifeStreetEncounter['grant']> | null = null;
        const panel = LifeSkillPracticePanel.open(this.host.parent, this.host.t, () => { if (granted) void this.finish(def, granted); else this.openAsk(def); }, {
            generalId: PROTAGONIST_PRACTICE_ID,
            game,
            skillId,
            storage: this.host.storage ?? null,
        }) as unknown as SettleHook;
        // 練習面板沒有對外回報成敗；在這個實例上接一層（面板檔案不動，tests 鎖住方法名）
        const settle = panel.settleWith.bind(panel);
        panel.settleWith = (result) => {
            if (granted || result.outcome !== 'success') { settle(result); return; }
            // 做成的當下就給謝禮，和扣練習次數寫同一筆；面板關不關得掉都不影響
            const release = services().session.holdActionSaves();
            try {
                settle(result);
                granted = this.grant(def);
            } finally {
                void (granted ?? Promise.resolve()).then(release, release);
            }
        };
    }

    /** 人物收掉、銀兩入帳並存檔 */
    private async grant(def: StreetEncounterDef) {
        const session = services().session;
        const state = session.streetEncounterState;
        dismissMinor(state, def.id);
        session.setStreetEncounterState(state);
        const earned = await earnEncounterSilver(services().api, Number(def.reward.silver) || 0);
        await session.save();
        return earned;
    }

    /** 做成了：人物先收掉、銀兩入帳，再開謝禮頁 */
    private async finish(def: StreetEncounterDef, granted = this.grant(def)): Promise<void> {
        this.close();
        const silver = Number(def.reward.silver) || 0;
        const earned = await granted;
        if (!this.host.parent.isValid || !this.onStreet) return;
        this.openPage(def, this.host.tr('life.encounter_street.done', '幫上忙了'), earned === 'failed'
            ? `${this.line(def, 'thanks')}\n\n${this.host.tr('life.encounter_street.earn_failed', '銀兩入帳失敗，這次的謝禮沒收到')}`
            : `${this.line(def, 'thanks')}\n\n${this.host.tr('life.encounter_street.got', '收到銀兩')} +${silver}`, [
            { name: 'EncounterTake', title: this.host.tr('life.encounter_street.take', '收下謝禮'), sub: '', primary: true, onTap: () => this.closePage() },
        ]);
    }
}
