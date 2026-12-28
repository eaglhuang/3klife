// @spec-source → 子嗣十歲歷練四路大富翁規格書 §5（選路）、§6（盤面與控籤）、§7（產出）；預覽入口 ?trialPath=1
/**
 * TenYearTrialPage — 十歲歷練的畫面（只在預覽開關開啟時出現，見 LobbyScene._mountTenYearTrialPreview）。
 *
 * 流程：選路 → 抽籤走步（蛇形盤面＋控籤符）→ 岔路／事件二選一 → 終點三選一 → 結果。
 * 規則都在 TenYearTrialRun（純邏輯）；回饋文字在 TenYearTrialFeedback（純邏輯）；這裡只排版與把點擊轉成動作。
 * 盤面的格子節點在「開始一趟」時建立一次，之後只更新文字、位置、底色與明暗，不重建。
 * 獎勵目前只存在記憶體（本次開遊戲有效），不寫存檔、不呼叫任何權威命令。
 * 關閉時 destroy 整個彈窗與盤面節點。
 */
import { Color, Graphics, Label, Node, UITransform } from 'cc';
import {
    TenYearTrialConfig, TrialRouteId, TrialStat, TRIAL_ROUTE_IDS, TRIAL_STATS,
} from '../../core/systems/TenYearTrialConfig';
import type { TrialState, TrialActionResult, TrialBranch } from '../../core/systems/TenYearTrialEngine';
import { TenYearTrialRun, TrialRewardLedger } from '../../core/systems/TenYearTrialFlow';
import { TRIAL_COPY_ZH } from '../../core/systems/TenYearTrialCopy';
import {
    trialFormat, describeRoll, describeForkOption, describeEventOptions, describeEventResult,
    describeEnding, describeEndingResult, boardSlot, boardMaxCells, tileStyle, type TrialTr,
} from '../../core/systems/TenYearTrialFeedback';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { uiLabel, uiInk, uiMaterial, uiNode, uiPx, uiScroll, uiScrollSize, uiWrite, UI_WHITE, type UiScroll } from '../kit/UiKitNodes';
import type { UiText } from '../kit/UiKitTypes';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';

export interface TenYearTrialChild {
    id: string;
    name: string;
    age: number;
}

export interface TenYearTrialPageDeps {
    config: TenYearTrialConfig;
    ledger: TrialRewardLedger;
    child: TenYearTrialChild;
    /** deriveTrialSeed 的結果 */
    seedHex: string;
    /** 子嗣五維（唯讀自名冊）；讀不到時為 null，畫面會說明且不開始 */
    childStats: Record<TrialStat, number> | null;
    /** 文案：key 查不到時用 zh（繁中後備） */
    t: (key: string, zh: string) => string;
    /** 彈窗關閉（不論是否跑完）後通知宿主 */
    onClosed: () => void;
}

export interface TenYearTrialPageHandle {
    readonly popup: UiPopupHandle;
    readonly run: TenYearTrialRun;
    /** 釋放彈窗與所有按鈕；可重複呼叫 */
    destroy(): void;
}

const FIX_CHOICES = [1, 3, 6];
/** 盤面每列格數（蛇形） */
const BOARD_COLS = 6;
/** 盤面格子最大邊長（css px） */
const TILE_MAX_CSS = 64;

function lit(text: string): UiText {
    return { literal: text };
}

export function mountTenYearTrialPage(parent: Node, deps: TenYearTrialPageDeps): TenYearTrialPageHandle {
    const { config, child } = deps;
    const run = new TenYearTrialRun(deps.ledger, config, child.id, () => { /* 結算由畫面讀 state.grade，獎勵只進記憶體帳本 */ });
    const buttons: UiButtonHandle[] = [];
    let destroyed = false;
    let width = 0;
    let height = 0;
    let list: UiScroll | null = null;
    let rows: Node | null = null;
    let board: Node | null = null;
    let fills: Graphics | null = null;
    let tiles: { node: Node; label: Label }[] = [];
    let fixMode = false;
    let message = '';

    /** 文案：先查 i18n，查不到用繁中後備（TRIAL_COPY_ZH），再套 {0}{1} 參數 */
    const tr: TrialTr = (key, args) => trialFormat(deps.t(key, TRIAL_COPY_ZH[key] ?? key), args ?? []);

    const button = (host: Node, id: string, role: 'primary' | 'secondary' | 'tertiary', label: string, y: number, onPress: () => void): void => {
        const h = uiPx(48);
        const handle = mountUiButton(host, { id: `tenYearTrial.${id}`, role, text: lit(label) }, (event) => {
            if (event.type === 'press') onPress();
        });
        handle.place(0, y, width * 0.9, h);
        buttons.push(handle);
    };

    const text = (host: Node, name: string, value: string, y: number, h: number, font: number, bold: boolean, wrap = false): void => {
        const label = uiLabel(host, name);
        uiWrite(label, value, { x: 0, y: y - h / 2, w: width * 0.92, h }, font, wrap);
        uiInk(label, uiMaterial(host), bold);
    };

    const pathName = (id: TrialRouteId): string => tr(`ui.tenYearTrial.route.${id}`);
    const cellTitle = (type: string): string => tr(`ui.tenYearTrial.cell.${type}`);

    const draw = (): void => {
        if (destroyed || !rows || !list) return;
        for (const b of buttons.splice(0)) b.destroy();
        rows.destroyAllChildren();
        const host = rows;
        let used = 0;
        const row = (h: number): number => {
            const y = -used - h / 2;
            used += h + uiPx(8);
            return y;
        };
        text(host, 'Title', tr('ui.tenYearTrial.head', [child.name, String(child.age)]), row(uiPx(32)), uiPx(32), 20, true);
        if (message) {
            const lines = message.split('\n').length;
            const h = uiPx(22 * lines + 12);
            text(host, 'Message', message, row(h), h, 16, false, true);
        }

        const st: TrialState | null = run.state;
        if (!st) {
            if (deps.ledger.isClaimed(child.id) || run.isFinished) {
                text(host, 'Note', tr('ui.tenYearTrial.already'), row(uiPx(40)), uiPx(40), 16, false);
            } else if (!deps.childStats) {
                text(host, 'NoStats', tr('ui.tenYearTrial.stat_unreadable'), row(uiPx(40)), uiPx(40), 16, false);
            } else {
                text(host, 'Pick', tr('ui.tenYearTrial.pick_route'), row(uiPx(32)), uiPx(32), 18, true);
                for (const id of TRIAL_ROUTE_IDS) {
                    button(host, `route.${id}`, 'secondary', pathName(id), row(uiPx(48)), () => onPickRoute(id));
                }
            }
        } else if (st.phase === 'roll') {
            const cell = st.track[st.pos];
            const turnText = tr('ui.tenYearTrial.turn', [String(st.turn)]);
            text(host, 'Pos', tr('ui.tenYearTrial.posline', [turnText, cellTitle(cell.type)]), row(uiPx(32)), uiPx(32), 16, true);
            text(host, 'Hint', tr('ui.tenYearTrial.roll_hint'), row(uiPx(32)), uiPx(32), 14, false);
            if (fixMode) {
                for (const n of FIX_CHOICES) {
                    const y = row(uiPx(48));
                    button(host, `fix.${n}`, 'secondary', tr('ui.tenYearTrial.fix_steps', [String(n)]), y, () => { fixMode = false; onRoll({ item: 'ITEM_DICE_FIX', fixValue: n }); });
                }
                const y = row(uiPx(48));
                button(host, 'fix.back', 'tertiary', tr('ui.tenYearTrial.back'), y, () => { fixMode = false; draw(); });
            } else {
                const y = row(uiPx(56));
                button(host, 'roll', 'primary', tr('ui.tenYearTrial.roll_range', [String(config.board.die.faces)]), y, () => onRoll({}));
                for (const item of config.controlItems.items) {
                    const n = st.controlStock[item.id] || 0;
                    if (n < 1 || st.controlUsed >= config.controlItems.maxPerTrip) continue;
                    const yi = row(uiPx(48));
                    button(host, `item.${item.id}`, 'secondary', tr('ui.tenYearTrial.item_label', [item.name, String(n), item.zhTW]), yi, () => {
                        if (item.kind === 'fix') { fixMode = true; draw(); } else onRoll({ item: item.id });
                    });
                }
            }
        } else if (st.phase === 'fork') {
            text(host, 'Fork', tr('ui.tenYearTrial.fork'), row(uiPx(40)), uiPx(40), 16, true, true);
            const y1 = row(uiPx(48));
            button(host, 'fork.risky', 'secondary', describeForkOption(config, 'risky', tr), y1, () => onFork('risky'));
            const y2 = row(uiPx(48));
            button(host, 'fork.safe', 'secondary', describeForkOption(config, 'safe', tr), y2, () => onFork('safe'));
        } else if (st.phase === 'event') {
            const ev = config.paths[st.path].events.find((e) => e.id === st.pendingEventId);
            if (ev) {
                // 事件與終點文案是資料檔占位稿，畫面標明，避免當成正式文案
                text(host, 'DraftMark', draftMark(), row(uiPx(24)), uiPx(24), 14, false);
                text(host, 'EventTitle', ev.title, row(uiPx(32)), uiPx(32), 20, true);
                text(host, 'EventPrompt', ev.prompt, row(uiPx(40)), uiPx(40), 16, false, true);
                const opts = describeEventOptions(config, st.pendingRisky, tr);
                const noteH = uiPx(22 * Math.max(1, opts.notes.length) + 8);
                text(host, 'EventNote', opts.notes.join('\n') || ' ', row(noteH), noteH, 14, false, true);
                const y1 = row(uiPx(48));
                button(host, 'event.steady', 'secondary', opts.steady, y1, () => onEvent('steady'));
                const y2 = row(uiPx(48));
                button(host, 'event.gamble', 'secondary', opts.gamble, y2, () => onEvent('gamble'));
            }
        } else if (st.phase === 'ending') {
            const e = config.paths[st.path].ending;
            text(host, 'DraftMark', draftMark(), row(uiPx(24)), uiPx(24), 14, false);
            text(host, 'EndPrompt', e.prompt, row(uiPx(40)), uiPx(40), 16, true, true);
            e.options.forEach((_opt, i) => {
                const y = row(uiPx(48));
                button(host, `ending.${i}`, 'secondary', describeEnding(config, st.path, i, tr), y, () => onEnding(i));
            });
        } else if (st.phase === 'done') {
            renderResult(host, st, row);
        }
        if (st) {
            const legendH = uiPx(24);
            text(host, 'BoardLegend', tr('ui.tenYearTrial.board_legend'), row(legendH), legendH, 13, false);
            used += drawBoard(st, used);
        }
        uiScrollSize(list, { x: 0, y: 0, w: width, h: height }, used);
    };

    const draftMark = (): string => tr('ui.tenYearTrial.draft');

    /** 盤面格子：第一次開始一趟時建立（board＋fills＋每格一個節點），之後只更新 */
    const ensureBoard = (): void => {
        if (board || !list) return;
        board = uiNode(list.content, 'Board');
        const fillNode = uiNode(board, 'Fills');
        fills = fillNode.addComponent(Graphics);
        const n = boardMaxCells(config);
        for (let i = 0; i < n; i++) {
            const node = uiNode(board, `Tile${i}`);
            node.active = false;
            const label = uiLabel(node, 'Icon');
            label.color = UI_WHITE;
            tiles.push({ node, label });
        }
    };

    /** 更新盤面，回傳佔用的高度（設計單位） */
    const drawBoard = (st: TrialState, top: number): number => {
        ensureBoard();
        if (!board || !fills) return 0;
        const pitch = Math.min(width / BOARD_COLS, uiPx(TILE_MAX_CSS));
        const size = pitch * 0.86;
        const rowCount = Math.ceil(st.track.length / BOARD_COLS);
        board.setPosition(0, -top, 0);
        fills.clear();
        fills.lineWidth = uiPx(3);
        for (let i = 0; i < tiles.length; i++) {
            const tile = tiles[i];
            if (i >= st.track.length) { tile.node.active = false; continue; }
            const cell = st.track[i];
            const slot = boardSlot(i, BOARD_COLS);
            const x = (slot.col - (BOARD_COLS - 1) / 2) * pitch;
            const y = -slot.row * pitch - pitch / 2;
            const style = tileStyle(cell, i, st.pos);
            tile.node.active = true;
            tile.node.setPosition(x, y, 0);
            tile.node.getComponent(UITransform)?.setContentSize(size, size);
            tile.label.color = new Color(255, 255, 255, style.alpha < 1 ? 140 : 255);
            uiWrite(tile.label, tr(`ui.tenYearTrial.icon.${cell.type}`), { x: 0, y: 0, w: size, h: size }, 16, false);
            const c = new Color().fromHEX(style.fill);
            c.a = Math.round(style.alpha * 255);
            fills.fillColor = c;
            fills.rect(x - size / 2, y - size / 2, size, size);
            fills.fill();
            if (style.current) {
                fills.strokeColor = new Color(255, 255, 255, 255);
                fills.rect(x - size / 2, y - size / 2, size, size);
                fills.stroke();
            }
        }
        return rowCount * pitch;
    };

    const renderResult = (host: Node, st: TrialState, row: (h: number) => number): void => {
        const gradeName = config.grades.find((g) => g.id === st.grade)?.name ?? st.grade ?? '';
        text(host, 'Result', tr('ui.tenYearTrial.result_line', [child.name, pathName(st.path), tr('ui.tenYearTrial.grade'), gradeName]), row(uiPx(36)), uiPx(36), 20, true);
        if (st.routeTitle) text(host, 'RouteTitle', config.paths[st.path].careerAttrTitle, row(uiPx(32)), uiPx(32), 16, true);
        for (const id of TRIAL_ROUTE_IDS) {
            text(host, `Attr_${id}`, tr('ui.tenYearTrial.kv', [pathName(id), String(st.attr[id])]), row(uiPx(26)), uiPx(26), 16, id === st.path);
        }
        for (const s of TRIAL_STATS) {
            text(host, `Stat_${s}`, tr('ui.tenYearTrial.kv', [tr(`ui.tenYearTrial.stat.${s}`), String(st.childStats[s])]), row(uiPx(24)), uiPx(24), 14, false);
        }
        const names = st.treasures.map((id) => {
            for (const p of TRIAL_ROUTE_IDS) {
                const hit = config.paths[p].treasures.find((tr2) => tr2.id === id);
                if (hit) return hit.name;
            }
            return id;
        });
        text(host, 'Treasures', tr('ui.tenYearTrial.kv', [tr('ui.tenYearTrial.treasures'), names.length ? names.join(tr('ui.tenYearTrial.list_sep')) : tr('ui.tenYearTrial.none')]), row(uiPx(40)), uiPx(40), 16, false, true);
        text(host, 'Scope', tr('ui.tenYearTrial.scope'), row(uiPx(32)), uiPx(32), 16, true);
        const y = row(uiPx(48));
        button(host, 'close_done', 'primary', tr('ui.tenYearTrial.close'), y, () => close());
    };

    const onPickRoute = (id: TrialRouteId): void => {
        if (!deps.childStats) { message = tr('ui.tenYearTrial.stat_unreadable'); draw(); return; }
        const r = run.start({ path: id, seedHex: deps.seedHex, childStats: deps.childStats });
        message = r.ok ? '' : tr('ui.tenYearTrial.start_fail');
        if (r.ok) ensureBoard();
        draw();
    };

    /** 把引擎結果轉成畫面訊息；動作被擋時給「現在不能這樣做」 */
    const feedback = (lines: string[]): void => {
        message = lines.length ? lines.join('\n') : '';
    };

    const applyStep = (r: TrialActionResult, lines: (r: TrialActionResult) => string[]): void => {
        if (!r.ok) message = tr('ui.tenYearTrial.blocked');
        else feedback(lines(r));
        draw();
    };

    const onRoll = (opts: { item?: string; fixValue?: number }): void => {
        const r = run.roll(opts);
        applyStep(r, (x) => describeRoll(config, run.state?.path ?? 'martial', x, tr));
    };
    const onFork = (b: TrialBranch): void => {
        const r = run.chooseFork(b);
        applyStep(r, () => [tr(b === 'risky' ? 'ui.tenYearTrial.fork.taken_risky' : 'ui.tenYearTrial.fork.taken_safe', [String(b === 'risky' ? config.board.fork.riskyLength : config.board.fork.safeLength)])]);
    };
    const onEvent = (c: 'steady' | 'gamble'): void => {
        const path = run.state?.path ?? 'martial';
        const r = run.chooseEvent(c);
        applyStep(r, (x) => describeEventResult(config, path, c, x, tr));
    };
    const onEnding = (i: number): void => {
        const path = run.state?.path ?? 'martial';
        const r = run.chooseEnding(i);
        applyStep(r, (x) => describeEndingResult(config, path, x, tr));
    };

    const close = (): void => {
        if (destroyed) return;
        run.close();
        destroy();
        deps.onClosed();
    };

    const popup = mountUiPopup(parent, {
        key: 'tenYearTrial', size: 'full', title: lit(tr('ui.tenYearTrial.title')),
        close: { corner: true, mask: false }, back: false,
    }, (event) => {
        if (event.type === 'close') { close(); return; }
        if (event.type === 'relayout') { width = event.width; height = event.height; draw(); }
    });
    ({ width, height } = popup.contentSize());
    list = uiScroll(popup.content, 'TenYearTrialScroll');
    rows = uiNode(list.content, 'Rows');
    draw();

    function destroy(): void {
        if (destroyed) return;
        destroyed = true;
        for (const b of buttons.splice(0)) b.destroy();
        rows?.destroyAllChildren();
        if (board) board.destroy();
        board = null;
        fills = null;
        tiles = [];
        popup.destroy();
        list = null;
        rows = null;
    }

    return {
        popup,
        run,
        destroy,
    };
}
