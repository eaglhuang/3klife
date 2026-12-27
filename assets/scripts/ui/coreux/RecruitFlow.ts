// @spec-source → 招賢館新畫面（PROG-2-12431）
/**
 * RecruitFlow — 招賢館的流程與目前該畫哪一頁（純 TS）：挑人、招募、民間尋訪、還沒開放。
 * 招募規則沿用 RecruitHallController；扣款、入名冊、尋訪、換頁都由宿主提供。
 * Unity 對照：像 Presenter，RecruitPage 是 View。
 */
import { RECRUIT_GOLD_COST, RecruitHallController, type RecruitHallDeps } from '../core/RecruitHallController';
import { recruitHallScreen, recruitLockedScreen, recruitVisitScreen, type UxScreen } from './RecruitLayout';
import { recruitHallView, recruitLockedView, visitLines, waitText, type RecruitVisit } from './RecruitModel';
import { recruitMsg, recruitText, type RecruitT } from './RecruitText';
import type { UxInsets } from './UxDraw';
import { LineRotator, passerbyLine, passerbyNoAreaLine, passerbyTrait } from '../../core/dialogue/AntigravityLines';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { UxLookup } from './UxText';
import { zhTrOf } from '../../shared/ZhTr';

export interface RecruitFlowHost extends RecruitHallDeps {
    officer: () => { tier: number; exp: number };
    /** 還要多久才能再尋訪（毫秒）；可以去了回 0 */
    visitWaitMs: () => number;
    /** 去尋訪；時間還沒到或失敗回 null（提示由宿主做） */
    visit: () => Promise<RecruitVisit | null>;
    /** 換到別頁；招賢館會先關掉 */
    openGeneral: (generalId: string) => void;
    openOfficer: () => void;
    lookup?: UxLookup;
    /** 這位武將目前在哪（地名）；沒給或回空就改說不帶地點的傳聞，不亂編地點 */
    areaOf?: (general: GeneralConfig) => string | null;
}

/** 做完一個動作後：重畫、關掉、或不用動 */
export type RecruitNext = { kind: 'render' } | { kind: 'close'; after?: () => void } | { kind: 'none' };

export class RecruitFlow {
    private readonly _t: RecruitT;
    private readonly _hall: RecruitHallController;
    private _visit: RecruitVisit | null = null;
    private _joinedId = '';
    private readonly _rot = new LineRotator();
    private _rumor = '';
    private _rumorFor = '';
    /** 招募或尋訪還沒完成時不收第二下，免得扣兩次錢 */
    private _busy = false;

    constructor(private readonly _host: RecruitFlowHost) {
        this._t = recruitText(_host.lookup);
        this._hall = new RecruitHallController({ ..._host, text: zhTrOf(_host.lookup) });
    }

    public draw(width: number, height: number, insets?: UxInsets): UxScreen {
        const t = this._t;
        const host = this._host;
        const officer = host.officer();
        const locked = recruitLockedView(officer.tier, officer.exp);
        if (locked) return recruitLockedScreen(width, height, locked, t, insets);
        const wait = host.visitWaitMs();
        if (this._visit) {
            const sub = wait > 0 ? recruitMsg('ui.recruit.visitSub', waitText(wait)) : null;
            return recruitVisitScreen(width, height, { sub, lines: visitLines(this._visit) }, t, insets);
        }
        const hall = this._hall;
        const picked = hall.selectedGeneral();
        if (!picked) this._rumorFor = '';
        else if (this._rumorFor !== picked.id) {
            const area = host.areaOf?.(picked);
            this._rumor = !area ? passerbyNoAreaLine(picked.name, this._rot, undefined, host.lookup) : passerbyLine('recruit_hall', picked.name, area, this._rot, undefined, host.lookup, passerbyTrait(picked.str ?? 0, picked.int ?? 0));
            this._rumorFor = picked.id;
        }
        return recruitHallScreen(width, height, recruitHallView({
            all: host.candidates(), page: hall.pageGenerals(), pageIndex: hall.page, pageCount: hall.pageCount, picked: hall.selectedGeneral(),
            owned: host.ownedIds(), gold: host.gold(), cost: RECRUIT_GOLD_COST, visitWaitMs: wait, joinedId: this._joinedId, rumor: picked ? this._rumor : '',
        }), t, insets);
    }

    public async act(action: string): Promise<RecruitNext> {
        if (this._busy) return { kind: 'none' };
        const [verb, arg] = action.split(':');
        const picked = this._hall.selectedGeneral();
        switch (verb) {
            case 'back':
                if (!this._visit) return { kind: 'close' };
                this._visit = null;
                break;
            case 'pick': this._hall.select(Number(arg)); this._joinedId = ''; this._rumorFor = ''; break;
            case 'page': if (Number(arg) < 0) this._hall.prev(); else this._hall.next(); this._rumorFor = ''; break;
            case 'hire':
                await this._wait(async () => { if (await this._hall.recruitSelected()) this._joinedId = picked?.id ?? ''; });
                break;
            case 'visit': await this._wait(async () => { this._visit = await this._host.visit(); }); break;
            case 'roster': return picked ? { kind: 'close', after: () => this._host.openGeneral(picked.id) } : { kind: 'none' };
            case 'officer': return { kind: 'close', after: () => this._host.openOfficer() };
            default: return { kind: 'none' };
        }
        return { kind: 'render' };
    }

    private async _wait(work: () => Promise<void>): Promise<void> {
        this._busy = true;
        try {
            await work();
        } finally {
            this._busy = false;
        }
    }
}
