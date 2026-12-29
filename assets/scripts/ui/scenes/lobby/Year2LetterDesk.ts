/**
 * Year2LetterDesk — 第二年劇情信的讀信與回信（沿用共用事件彈窗 EventModalView）。
 *
 * 讀信（「回信」鈕）→ 二選一回信 → 寫劇情紀錄、加交情與親子好感 → 阿米回一句。
 * 體力屬於學府修業紀錄：這裡回傳數值，由 AcademyFlowController 加上並落盤。
 * 中途收掉（離開學府）不算看過；文字還沒進翻譯表就整封不出、不記錄、不發獎。
 */
import { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { FriendshipService } from '../../../core/services/FriendshipService';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import { LogCategory, UCUFLogger } from '../../core/UCUFLogger';
import { FIRST_YEAR_ENTRUSTED_CHILD } from '../../../core/systems/FirstYearFlow';
import { isGeneralDead } from '../../../core/systems/GeneralAging';
import {
    dueYear2Letter, isYear2LetterSeen, year2LetterKey, year2LetterStoryId, YEAR2_LETTER_OPTIONS, YEAR2_LETTER_TABLE,
    type Year2Letter, type Year2LetterTable,
} from '../../../core/systems/Year2Letters';
import { EventModalView } from '../../components/EventModalView';
import { YEAR2_LETTERS_ZH } from './Year2LettersZh';
import { UISkinResolver } from '../../core/UISkinResolver';
import type { AcademyLetterDesk, AcademyLetterOutcome } from '../../core/AcademyFlowController';
import type { EventModalModel, EventModalOption } from '../../core/SeasonEventModalModel';

export interface LetterSurface {
    show(model: EventModalModel): Promise<0 | 1 | null>;
    dismiss(): void;
}

export function year2LetterSurface(node: () => Node | null, raise: (root: Node) => void): LetterSurface {
    return new EventModalView(node, {
        rootName: 'Year2LetterHost',
        optionNames: ['btnLetterOptionA', 'btnLetterOptionB'],
        skins: new UISkinResolver(),
        raise,
    });
}

interface LetterTexts {
    title: string;
    body: string;
    replies: readonly [string, string];
    ami: readonly [string, string];
}

/** 在世的託付孩子；沒有回 null */
function entrustedChild(): { id: string; name: string; female: boolean } | null {
    const kid = services().session.roster.find((g) => g.id === FIRST_YEAR_ENTRUSTED_CHILD.id);
    if (!kid || isGeneralDead(kid)) return null;
    return { id: kid.id, name: kid.name ?? kid.id, female: kid.gender === '女' || kid.gender === 'female' };
}

/** 任一句缺翻譯回 null */
function textsOf(letter: Year2Letter): LetterTexts | null {
    const tr = (part: string): string => {
        const key = year2LetterKey(letter.id, part);
        const text = services().i18n.tr(key, YEAR2_LETTERS_ZH[key] ?? '');
        return text === key ? '' : text;
    };
    const kid = letter.childBody ? entrustedChild() : null;
    const body = kid ? ((kid.female && tr('body_child_f')) || tr('body_child')).split('{0}').join(kid.name) : tr('body');
    const texts: LetterTexts = { title: tr('title'), body, replies: [tr('reply_a'), tr('reply_b')], ami: [tr('ami_a'), tr('ami_b')] };
    return [texts.title, texts.body, ...texts.replies, ...texts.ami].every((t) => t !== '') ? texts : null;
}

export class Year2LetterDesk implements AcademyLetterDesk {
    constructor(private readonly _surface: LetterSurface, private readonly _table: Year2LetterTable = YEAR2_LETTER_TABLE) {}

    public due(turn: number): boolean {
        return this._next(turn) !== null;
    }

    public close(): void {
        this._surface.dismiss();
    }

    public async deliver(turn: number): Promise<AcademyLetterOutcome | null> {
        const letter = this._next(turn);
        const texts = letter && textsOf(letter);
        if (!letter || !texts) return null;
        const i18n = services().i18n;
        const option = (title: string): EventModalOption => ({ icon: 'time', title, cost: '', benefit: '' });
        const card = (line: string, a: string, b = ''): EventModalModel => ({
            generalId: this._table.messengerId, heading: texts.title, line,
            options: [option(a), option(b)], textOnly: b ? 2 : 1,
        });
        if (await this._surface.show(card(texts.body, i18n.tr('season_show.action.reply', '回信'))) === null) return null;
        const picked = await this._surface.show(card(texts.body, texts.replies[0], texts.replies[1]));
        if (picked === null || !(await this._claim(letter, picked))) return null;
        return {
            energy: letter.energy,
            showReply: async () => {
                await this._surface.show(card(texts.ami[picked], i18n.tr('ui.season_digest.btn_ack', '知道了')));
            },
        };
    }

    private _next(turn: number): Year2Letter | null {
        return dueYear2Letter(this._table, turn, services().session.storyAuthority().meta().seen);
    }

    /** 先記看過再發獎：記錄失敗或已經回過就什麼都不發 */
    private async _claim(letter: Year2Letter, picked: 0 | 1): Promise<boolean> {
        try {
            await services().loadBloodlineRuleTables(); // 劇本表是延遲載入
            const { api, session } = services();
            if (isYear2LetterSeen(letter.id, session.storyAuthority().meta().seen)) return false;
            const done = await api.cmd('story.trigger', { storyId: year2LetterStoryId(letter.id, YEAR2_LETTER_OPTIONS[picked]) });
            if (isApiFail(done)) { UCUFLogger.warn(LogCategory.DATA, '[Year2Letter] record failed', done.reason); return false; }
            for (const id of letter.friendshipIds) FriendshipService.getInstance().add(id, letter.friendship, 'year2-letter');
            const kid = letter.childFavor > 0 ? entrustedChild() : null;
            if (kid) session.grantChildFavor(kid.id, letter.childFavor);
            return true;
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[Year2Letter] claim failed', error);
            return false;
        }
    }
}
