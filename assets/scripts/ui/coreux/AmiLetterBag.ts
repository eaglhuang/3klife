/**
 * AmiLetterBag — 阿米十封名帖的畫面：封著的名帖逐封點開或一次全開，最後用十連翻牌的總覽收下。
 * 外框、按鈕、卡片底都用共用元件；阿米的圖還沒到，先用人形輪廓。直拿兩欄；橫拿阿米放左欄、名帖五欄。
 */
import { Color, Graphics, Node } from 'cc';
import { GeneralArtView } from '../components/GeneralArtView';
import { MaterialPlate } from '../components/MaterialPlate';
import { mountUiButton } from '../kit/UiButton';
import { mountUiPopup } from '../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPlace, uiPx, uiWrite } from '../kit/UiKitNodes';
import { estimateTextWidth } from '../core/PremiumKitLogic';
import { AmiLetterBagModel, AMI_TEN_LINES, amiBagLines, runAmiTenLetters, type AmiBagEnd, type AmiLetter } from '../core/AmiLetterBagModel';
import type { AmiTenLetter } from '../core/AmiLetterBagGate';
import { mountTenPull, type TenPullView } from '../kit/UiTenPull';
import { services } from '../../core/managers/ServiceLoader';

const FONT = 18;
const NAME_MAX = 5;
const SHAPE = new Color(120, 150, 170, 255);
const t = (key: string, zh: string, ...args: string[]): string => services().i18n.tr(`ui.ami_bag.${key}`, zh, ...args);
const say = (key: string, zh: string): string => services().i18n.tr(key, zh);

/** 阿米圖未到：頭與肩的輪廓 */
function silhouette(parent: Node, x: number, y: number, size: number): void {
    const node = uiNode(parent, 'AmiShape');
    uiPlace(node, { x, y, w: size, h: size });
    const g = node.addComponent(Graphics);
    g.fillColor = SHAPE;
    g.circle(0, size * 0.18, size * 0.22);
    g.fill();
    g.ellipse(0, -size * 0.26, size * 0.34, size * 0.22);
    g.fill();
}

function text(parent: Node, value: string, x: number, y: number, w: number, h: number, bold = false): void {
    const label = uiLabel(parent, 'Text');
    uiWrite(label, value, { x, y, w, h }, FONT, true);
    uiInk(label, uiMaterial(parent), bold);
}

function showAmiLetterBag(host: Node, letters: readonly AmiLetter[], onScreen: (node: Node) => void): Promise<AmiBagEnd> {
    const model = new AmiLetterBagModel(letters);
    return new Promise<AmiBagEnd>((resolve) => {
        let body: Node | null = null;
        let ended = false;
        const end = (result: AmiBagEnd): void => {
            if (ended) return;
            ended = true;
            popup.destroy();
            resolve(result);
        };
        const buttons = () => [
            ...(!model.done ? [{ id: 'ami.all' as const, role: 'secondary' as const, text: { key: 'ui.ami_bag.all', zhTW: '全部打開' } }] : []),
            { id: 'ami.next' as const, role: 'primary' as const, text: model.done ? { key: 'ui.ami_bag.see', zhTW: '看結果' } : { key: 'ui.ami_bag.skip', zhTW: '略過' } },
        ];
        const view = () => ({
            key: 'ami_bag', size: 'full' as const,
            title: { key: 'ui.ami_bag.title_first', zhTW: '名帖灑了一地' },
            buttons: buttons(), close: { corner: true, mask: false },
        });
        const popup = mountUiPopup(host, view(), (event) => {
            if (event.type === 'relayout') draw(event.width, event.height);
            else if (event.type === 'close') end('results');
            else if (event.type === 'press') end(event.id === 'ami.all' ? 'all' : 'results');
        });
        onScreen(popup.node);
        popup.node.once(Node.EventType.NODE_DESTROYED, () => { if (!ended) { ended = true; resolve('gone'); } });
        let width = 0;
        let height = 0;
        function draw(w: number, h: number): void {
            width = w;
            height = h;
            body?.destroy();
            body = uiNode(popup.content, 'Body');
            const wide = w > h;
            // 橫拿高度少：阿米與說明放左欄，名帖用滿整個高度
            const side = wide ? uiPx(150) : 0;
            const shape = uiPx(56);
            const head = wide ? 0 : headHeight(w - shape - uiPx(8), h);
            // 阿米的台詞；一句都翻不出來才退回旁白
            const hint = amiBagLines(model.openCount, letters.length, say).join('\n')
                || (model.done ? t('done', '都看完了') : t('hint_first', '阿米跌了一跤，名帖灑滿地。一封一封點開看看。'));
            if (wide) {
                silhouette(body, -w / 2 + side / 2, h / 2 - shape / 2, shape);
                text(body, hint, -w / 2 + side / 2, -shape / 2, side - uiPx(8), h - shape, true);
            } else {
                silhouette(body, -w / 2 + shape / 2, h / 2 - head / 2, shape);
                text(body, hint, shape / 2, h / 2 - head / 2, w - shape - uiPx(8), head, true);
            }
            const cols = letters.length === 1 ? 1 : wide ? 5 : 2;
            const rows = Math.ceil(letters.length / cols);
            const gap = uiPx(8);
            const areaW = w - side;
            const top = h / 2 - head;
            const cellW = Math.min((areaW - gap * (cols - 1)) / cols, uiPx(220));
            const cellH = Math.min((h - head - gap * rows) / rows, uiPx(160));
            const left = side / 2 - (cellW * cols + gap * (cols - 1)) / 2;
            letters.forEach((letter, i) => {
                const x = left + (i % cols) * (cellW + gap) + cellW / 2;
                const y = top - gap - Math.floor(i / cols) * (cellH + gap) - cellH / 2;
                if (!model.isOpen(i)) {
                    const sealed = mountUiButton(body!, { id: 'ami.letter', role: 'secondary', text: { literal: t('sealed', '名帖（封）') } }, (event) => {
                        if (event.type !== 'press' || !model.open(i)) return;
                        if (model.done) popup.update(view());
                        draw(width, height);
                    });
                    sealed.place(x, y, cellW, cellH);
                    return;
                }
                const card = uiNode(body!, `Letter_${i}`);
                uiPlace(card, { x, y, w: cellW, h: cellH });
                MaterialPlate.attach(card, { kind: 'panel', material: uiMaterial(body!), width: cellW, height: cellH });
                const line = uiPx(FONT * 1.4);
                const face = Math.max(0, Math.min(cellW, cellH - line * 2) - uiPx(6));
                if (face > 0) {
                    const art = uiNode(card, 'Face');
                    uiPlace(art, { x: 0, y: line, w: face, h: face });
                    void art.addComponent(GeneralArtView).show(letter.id, 'avatar').catch(() => undefined);
                }
                const name = letter.name.length > NAME_MAX ? `${letter.name.slice(0, NAME_MAX)}…` : letter.name;
                text(card, name, 0, -cellH / 2 + line * 1.5, cellW, line, true);
                text(card, letter.rarity, 0, -cellH / 2 + line * 0.5, cellW, line);
            });
        }
        // 直拿的台詞區高度取三種狀態裡最高的，開第一封時名帖才不會跳位；最多占三成高，再長由字級自動縮
        function headHeight(textW: number, h: number): number {
            const rows = Math.max(...[0, 1, letters.length].map((n) => amiBagLines(n, letters.length, say)
                .reduce((sum, line) => sum + Math.ceil(estimateTextWidth(line, uiPx(FONT)) / Math.max(1, textW)), 0)));
            return Math.max(uiPx(64), Math.min(h * 0.3, rows * uiPx(FONT * 1.3)));
        }
        const first = popup.contentSize();
        if (first.width > 0) draw(first.width, first.height);
    });
}

/** 十張總覽（沿用十連翻牌）：按下確認回 true；畫面被收掉回 false */
function showOverview(host: Node, letters: readonly AmiTenLetter[], replay: boolean, onScreen: (node: Node) => void): Promise<boolean> {
    const view: TenPullView = {
        title: services().i18n.tr('ui.ami_bag.title_first', '名帖灑了一地'),
        sub: services().i18n.tr('ui.ami_bag.joined', '十位都進了名冊'),
        cards: letters.map((letter) => ({
            id: letter.id, name: letter.name, title: '', rarity: letter.rarity, stars: letter.stars,
            badge: letter.isNew ? 'new' as const : 'dup' as const,
            badgeLabel: services().i18n.tr(letter.isNew ? 'ui.gacha.result.badge_new' : 'ui.gacha.result.badge_dup', letter.isNew ? '新' : '重複'),
            line: '', os: '',
        })),
        // 阿米「拆完」那句：逐封看完、全開、略過都會走到這頁；沒字就不佔版面
        back: null, again: null, notice: say(AMI_TEN_LINES.done.key, AMI_TEN_LINES.done.zhTW), noticeButton: '',
        keep: services().i18n.tr('ui.ami_bag.keep', '收下'),
    };
    return new Promise<boolean>((resolve) => {
        let done = false;
        const settle = (kept: boolean): void => {
            if (done) return;
            done = true;
            resolve(kept);
        };
        const page = mountTenPull(host, view, {
            onKeep: () => { settle(true); page.destroy(); },
            onLobby: () => undefined, onAgain: () => undefined, onStarUp: () => undefined,
            onHero: () => undefined, onSettled: () => undefined,
        }, replay);
        onScreen(page.node);
        page.node.once(Node.EventType.NODE_DESTROYED, () => settle(false));
    });
}

/** 整段演出，做成大廳彈窗佇列的一件工作 */
export function amiTenLettersJob(
    host: () => Node, letters: readonly AmiTenLetter[], finish: () => Promise<void>, failed: (error: unknown) => void,
): { present(): Promise<void>; isShowing(): boolean; cancel(): void } {
    let screen: Node | null = null;
    const onScreen = (node: Node): void => { screen = node; };
    return {
        present: () => runAmiTenLetters({
            bag: () => showAmiLetterBag(host(), letters, onScreen),
            overview: (replay) => showOverview(host(), letters, replay, onScreen),
            finish, failed,
        }),
        // 在彈窗佇列等前一個窗關掉時節點是關著的：仍算在場，逾時不能把它收掉
        isShowing: () => screen?.isValid === true && (screen.activeInHierarchy || (!screen.active && screen.parent?.activeInHierarchy === true)),
        cancel: () => { if (screen?.isValid) screen.destroy(); },
    };
}
