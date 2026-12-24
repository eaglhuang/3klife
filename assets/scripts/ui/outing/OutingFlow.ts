// @spec-source → 出巡卡局（混合版定案 1220）；大廳入口開啟，旗標由呼叫端決定
/**
 * OutingFlow — 出巡卡局的畫面流程（任務板 → 選人 → 每段事件卡 → 結果）。
 *
 * 資料：卡池與盲盒表從 resources 讀；武將名冊由呼叫端傳入；存檔種子由呼叫端傳入。
 * 這一版只畫文字、不寫回州郡與存檔（寫回由後續接線卡決定），先讓大廳點得到、能玩一輪。
 */
import { JsonAsset, Node, resources } from 'cc';
import { OutingCardPool } from '../../core/outing/OutingCardPool';
import { MysteryBoxTable, parseMysteryBoxTable, restrictBoxTable } from '../../core/outing/MysteryBox';
import { BoardTask, BoardGeneral, generateBoard, recommendLineup } from '../../core/outing/OutingBoard';
import { OutingResult, OutingSession, actorFromGeneral } from '../../core/outing/OutingSession';
import { OutingPanel } from './OutingPanel';

export interface OutingRosterEntry {
    id?: string;
    name: string;
    personality?: { type?: string };
    str?: number; lea?: number; int?: number; cha?: number;
}

const PLACES = ['徐州', '洛陽', '成都', '江東', '許昌', '襄陽'];
const FAMILY_NAME = { H: '豪勇遠征', M: '商路奇遇' } as const;
const DISTANCE_NAME = { near: '近', mid: '中', far: '遠' } as const;

function loadJson(path: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
        resources.load(path, JsonAsset, (err, asset) => (err || !asset ? reject(err ?? new Error(path)) : resolve(asset.json)));
    });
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

    constructor(host: Node, private readonly _roster: readonly OutingRosterEntry[], private readonly _saveSeed: string,
        private readonly _seasonSeed: string, private readonly _onClose: () => void,
        /** 出巡結束時回報（寫回州郡由接線端決定；沒給就只顯示） */
        private readonly _onFinished?: (r: OutingResult) => void,
        /** 開盲盒入帳（走 reward.claim；冪等鍵由呼叫端用 seed 組）。回實際入帳量，失敗回 null。沒給就維持只顯示（舊行為），獎池不裁減 */
        private readonly _claimBox?: (box: { type: string; amount: number }, seed: string, actorId: string) => Promise<number | null>) {
        this._panel = new OutingPanel(host);
    }

    public async open(): Promise<void> {
        try {
            if (!this._pool) this._pool = OutingCardPool.fromJson(await loadJson('data/outing-cards') as never);
            if (!this._box) {
                const table = parseMysteryBoxTable(await loadJson('data/mystery-box'));
                // 有接入帳才開盲盒：只留接得到帳的獎項，畫面寫的就是真正入帳的
                this._box = this._claimBox ? restrictBoxTable(table) : table;
            }
        } catch (err) {
            console.warn('[OutingFlow] 資料載入失敗', err);
            this._panel.show('出巡', '出巡資料暫時讀不到，稍後再試。', [{ label: '關閉', onClick: () => this.close() }]);
            return;
        }
        this._showBoard();
    }

    public close(): void {
        this._panel.hide();
        this._onClose();
    }

    private _showBoard(): void {
        if (this._roster.length === 0) {
            this._panel.show('出巡', '麾下還沒有武將可以派出去。', [{ label: '關閉', onClick: () => this.close() }]);
            return;
        }
        const board = generateBoard(this._roster.map(toBoardGeneral), this._seasonSeed, this._saveSeed);
        const body = '本季出巡任務：挑一個，再選派誰去。\n帶 ★ 的是武將自薦。';
        this._panel.show('出巡任務板', body, board.slice(0, 6).map((t, i) => ({
            label: `${t.easy ? '【輕鬆】' : ''}${FAMILY_NAME[t.family]}・${DISTANCE_NAME[t.distance]}途${t.volunteers.length ? ' ★' + t.volunteers.join('、') : ''}`,
            onClick: () => this._showPick(t, PLACES[i % PLACES.length]),
        })).concat([{ label: '關閉', onClick: () => this.close() }]));
    }

    private _showPick(task: BoardTask, place: string): void {
        const bg = this._roster.map(toBoardGeneral);
        const rec = recommendLineup(bg, task.family, 1)[0];
        const names = this._roster.map(r => r.name);
        const ordered = [rec, ...names.filter(n => n !== rec)].slice(0, 4);
        this._panel.show(`${FAMILY_NAME[task.family]}・派誰去？`, `目的地：${place}\n小米推薦：${rec}（只是建議，派誰你決定）`,
            ordered.map(n => ({
                label: n === rec ? `${n}（推薦）` : n,
                highlight: n === rec,
                onClick: () => this._start(task, place, this._roster.find(r => r.name === n)!),
            })).concat([{ label: '返回', highlight: false, onClick: () => this._showBoard() }]));
    }

    private _start(task: BoardTask, place: string, who: OutingRosterEntry): void {
        this._finishedReported = false;
        const session = new OutingSession(this._pool!, this._box!, task, actorFromGeneral(who), place, this._saveSeed);
        this._showCard(session, place);
    }

    private _showCard(session: OutingSession, place: string): void {
        if (session.finished) { this._showResult(session); return; }
        const c = session.card();
        if (!c) { this._showResult(session); return; }
        const opts = session.options();
        const body = `${c.desc}${session.isKey() ? '\n（關鍵時刻）' : ''}`;
        const buttons = opts.map(o => ({
            label: `${o.label}（成功 ${Math.round(o.rate * 100)}%）${o.boosted ? ' ★伏筆' : ''}`,
            highlight: o.boosted,
            onClick: () => { session.choose(o.key); this._showCard(session, place); },
        }));
        // 關鍵卡不給自動鈕：關鍵卡一定要玩家自己選（點了原地不動是這裡的 bug）
        if (!session.isKey()) {
            buttons.push({ label: '交給武將自己決定', highlight: false, onClick: () => { session.autoStep(); this._showCard(session, place); } });
        }
        this._panel.show(`${place}・${c.title}`, body, buttons);
    }

    private _showResult(session: OutingSession): void {
        const r = session.result();
        if (!r) { this._showBoard(); return; }
        if (!this._finishedReported) { this._finishedReported = true; this._onFinished?.(r); }
        const lines = r.diary.map(p => `${p.index + 1}. ${p.text}`).join('\n');
        const title = r.perfect ? '出巡大成功' : '出巡結束';
        const tail = [{ label: '再看任務板', onClick: () => this._showBoard() }, { label: '關閉', onClick: () => this.close() }];
        if (!r.box) { this._panel.show(title, `${lines}\n\n${r.bubble}`, tail); return; }
        // 先告知盒種，玩家自己按「打開」才揭示獎品（使用者 12/20 裁定）
        const box = r.box;
        const boxName = this._box?.kinds[box.kind]?.name ?? box.kind;
        this._panel.show(title, `${lines}\n\n${r.bubble}\n\n滿分！獲得一個「${boxName}」`, [
            { label: `打開「${boxName}」`, highlight: true, onClick: () => { void this._openBox(boxName, box, r.seed, r.actorId); } },
            ...tail,
        ]);
    }

    private async _openBox(boxName: string, box: { type: string; amount: number }, seed: string, actorId: string): Promise<void> {
        if (!this._claimBox) { this._showBoxReveal(boxName, box); return; }
        let applied: number | null = null;
        try { applied = await this._claimBox(box, seed, actorId); } catch (err) { console.warn('[OutingFlow] 盲盒入帳例外', err); }
        if (applied === null) {
            this._panel.show(`打開「${boxName}」`, '這個盒子暫時打不開，稍後再試。', [
                { label: '再試一次', highlight: true, onClick: () => { void this._openBox(boxName, box, seed, actorId); } },
                { label: '關閉', onClick: () => this.close() },
            ]);
            return;
        }
        if (applied === 0) {
            this._panel.show(`打開「${boxName}」`, `盒子裡是：${this._boxLabel(box.type, box.amount)}\n已經滿額了，這次沒有入帳。`,
                [{ label: '再看任務板', onClick: () => this._showBoard() }, { label: '關閉', onClick: () => this.close() }]);
            return;
        }
        // 顯示入帳實際數量（糧草滿倉會被截斷，以真正入帳為準）；重送回同一結果
        this._showBoxReveal(boxName, { type: box.type, amount: applied });
    }

    private _boxLabel(type: string, amount: number): string {
        const names: Record<string, string> = {
            grain: '糧草', gold: '黃金', fame: '名聲', generalExp: '武將生平功業', officerExp: '官職經驗', troops: '兵力',
            generalCard: '武將卡', legacyCard: '傳承卡', bloodlineResource: '血統資源',
        };
        return `${names[type] ?? type} ×${amount}`;
    }

    private _showBoxReveal(boxName: string, box: { type: string; amount: number }): void {
        const what = this._boxLabel(box.type, box.amount);
        this._panel.show(`打開「${boxName}」`, `盒子裡是：${what}`,
            [{ label: '再看任務板', onClick: () => this._showBoard() }, { label: '關閉', onClick: () => this.close() }]);
    }
}
