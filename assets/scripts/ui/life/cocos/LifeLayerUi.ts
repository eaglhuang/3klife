/**
 * LifeLayerUi — 生活圈第一、二層共用的畫面零件：色票、圓角牌、圓形頭像、狀態卡
 * 顏色讀共用色票入口 ui-palette.json 的 D（生活模擬）套；該套沒有的灰、霧色沿用 ui-design-tokens.json 的 life* 項目。
 */
import { Color, EventTouch, Graphics, Label, Node, resources, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { actorHeadPaths } from '../LifeActorHead';
import { activityTone, paletteToneKey } from '../LifeLayerModel';
import type { CityEmote } from '../LifeCityQHeadModel';
import { paintCityEmote } from './LifeCityEmoteArt';
import tokens from '../../../../resources/ui-spec/ui-design-tokens.json';
import paletteJson from '../../../../resources/ui-spec/ui-palette.json';
import { parsePaletteFile } from '../../core/UIPalette';
import { cropFace, holdTexture, dropUnusedTexture, hexToColor, makeLabel, newUiNode } from './LifeUiKit';

export type LifeColorName = 'lifeWhite' | 'lifeMist' | 'lifeTeal' | 'lifeTealDeep' | 'lifeInk' | 'lifeCoral' | 'lifeBlue' | 'lifeGray' | 'lifeGrayDeep';

const STYLE_D = parsePaletteFile(paletteJson)?.styles.D;
/** 五維英文欄位名 → 色票五維鍵（資料在 ui-palette.json 的 D.toneKeys） */
const TONE_KEYS: Readonly<Record<string, string>> = (paletteJson as unknown as { styles: { D: { toneKeys: Record<string, string> } } }).styles.D.toneKeys;

/** 色票值帶中文說明（如「#3fb6e6 天藍」），只取色碼 */
const hexOf = (v: string | undefined): string | undefined => v?.match(/#[0-9a-fA-F]{6}/)?.[0];

/** 生活名稱 → D 套欄位 */
const PALETTE_OF: Readonly<Partial<Record<LifeColorName, string | undefined>>> = {
    lifeWhite: hexOf(STYLE_D?.主色?.[2]),
    lifeTeal: hexOf(STYLE_D?.主色?.[1]),
    lifeBlue: hexOf(STYLE_D?.主色?.[0]),
    lifeTealDeep: hexOf(STYLE_D?.底色墨),
    lifeInk: hexOf(STYLE_D?.底色墨),
    lifeCoral: hexOf(STYLE_D?.輔色?.[1]),
};

/** D 套的木邊色（面板細邊） */
export function lifeWoodColor(alpha = 255): Color {
    return hexToColor(hexOf(STYLE_D?.輔色?.[2]) ?? String(tokens.colors.surfaceControl), alpha);
}

export function lifeColor(name: LifeColorName, alpha = 255): Color {
    return hexToColor(PALETTE_OF[name] ?? String(tokens.colors[name]), alpha);
}

/** 置中的圓角牌（節點原點＝牌中心） */
export function roundPlate(parent: Node, name: string, w: number, h: number, fill: LifeColorName, line: LifeColorName | null = null): Node {
    const n = newUiNode(name, parent);
    const ui = n.getComponent(UITransform)!;
    ui.setAnchorPoint(0.5, 0.5);
    ui.setContentSize(w, h);
    const g = n.addComponent(Graphics);
    g.fillColor = lifeColor(fill);
    g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.3);
    g.fill();
    if (line) {
        g.strokeColor = lifeColor(line);
        g.lineWidth = 3;
        g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.3);
        g.stroke();
    }
    return n;
}

/** 現有 Q 版大頭優先（qhead → 全身 Q 版裁臉）；都沒有才用原本的頭像 */
export function qHeadPath(realId: string, fallback: string | null): string | null {
    const [qhead, , chibi] = actorHeadPaths(realId);
    for (const p of [qhead, chibi]) if (resources.getInfoWithPath(p, Texture2D) !== null) return p;
    return fallback;
}

/** 牌上的字：中心＝(x, y)，太長自動縮小 */
export function plateText(parent: Node, text: string, size: number, color: LifeColorName, x: number, y: number, w: number, h: number, align: 'center' | 'left' = 'center'): Label {
    const lb = makeLabel(parent, 'Text', size, lifeColor(color), align);
    lb.node.setPosition(x - w / 2, y - h / 2, 0);
    lb.node.getComponent(UITransform)!.setContentSize(w, h);
    lb.string = text;
    return lb;
}

/** 圓底頭像（中心原點）；沒圖就只有圓底。貼圖跟著節點借還 */
export function roundHead(parent: Node, name: string, d: number, path: string | null, female: boolean): Node {
    const n = newUiNode(name, parent);
    const ui = n.getComponent(UITransform)!;
    ui.setAnchorPoint(0.5, 0.5);
    ui.setContentSize(d, d);
    const g = n.addComponent(Graphics);
    g.fillColor = lifeColor('lifeMist');
    g.circle(0, 0, d / 2);
    g.fill();
    g.strokeColor = lifeColor(female ? 'lifeCoral' : 'lifeTeal');
    g.lineWidth = Math.max(3, d * 0.07);
    g.circle(0, 0, d / 2);
    g.stroke();
    if (path) {
        const img = newUiNode('Img', n);
        const iu = img.getComponent(UITransform)!;
        iu.setAnchorPoint(0.5, 0.5);
        const sp = img.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        iu.setContentSize(d * 0.86, d * 0.86);
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex) return;
            if (!img.isValid) { dropUnusedTexture(tex); return; }
            holdTexture(img, tex);
            const f = new SpriteFrame();
            f.texture = tex;
            const size = cropFace(f, path.replace(/\/texture$/, ''), tex); // Q 版全身圖只取臉
            sp.spriteFrame = f;
            const k = (d * 0.86) / Math.max(1, size.width, size.height);
            iu.setContentSize(size.width * k, size.height * k);
        });
    }
    return n;
}

export interface PersonCardData {
    readonly name: string;
    readonly doing: string;
    readonly avatar: string | null;
    readonly female: boolean;
    /** 活動代號（色標用）；沒給算閒晃 */
    readonly activity?: string;
    /** 心情表情圖；沒給不畫 */
    readonly mood?: CityEmote | null;
}

/** 活動色標的主色：色票 D 套五維 */
export function activityColor(activity: string, alpha = 255): Color {
    const five = STYLE_D?.五維 as Readonly<Record<string, string>> | undefined;
    return hexToColor(hexOf(five?.[paletteToneKey(activityTone(activity), TONE_KEYS)]) ?? String(tokens.colors.lifeTeal), alpha);
}

/** 頭像＋名字＋正在做什麼的卡片（中心原點）；點卡片不穿透 */
export function personCard(parent: Node, data: PersonCardData, w: number, h: number): Node {
    const card = roundPlate(parent, 'LifePersonCard', w, h, 'lifeWhite', 'lifeTeal');
    const d = h * 0.72;
    roundHead(card, 'Head', d, data.avatar, data.female).setPosition(-w / 2 + d / 2 + h * 0.14, 0, 0);
    const left = -w / 2 + d + h * 0.28;
    const tw = w / 2 - left - h * 0.14;
    const x = left + tw / 2;
    const moodR = data.mood ? h * 0.16 : 0;
    const nameW = tw - moodR * 2.6;
    plateText(card, data.name, Math.round(h * 0.26), 'lifeTealDeep', left + nameW / 2, data.doing ? h * 0.18 : 0, nameW, h * 0.36, 'left');
    if (data.mood) {
        const badge = newUiNode('Mood', card);
        badge.setPosition(left + tw - moodR * 1.25, data.doing ? h * 0.19 : 0, 0);
        const g = badge.addComponent(Graphics);
        g.fillColor = lifeColor('lifeMist');
        g.circle(0, 0, moodR * 1.3);
        g.fill();
        paintCityEmote(newUiNode('Emote', badge).addComponent(Graphics), data.mood, moodR);
    }
    if (data.doing) {
        const font = Math.round(h * 0.2);
        const chipH = h * 0.34;
        const dot = chipH * 0.18;
        const chipW = Math.min(tw, Array.from(data.doing).length * font + dot * 2 + chipH * 0.9);
        const chip = newUiNode('ActivityChip', card);
        chip.setPosition(left + chipW / 2, -h * 0.2, 0);
        const g = chip.addComponent(Graphics);
        g.fillColor = activityColor(data.activity ?? 'idle', 45);
        g.roundRect(-chipW / 2, -chipH / 2, chipW, chipH, chipH / 2);
        g.fill();
        g.fillColor = activityColor(data.activity ?? 'idle');
        g.circle(-chipW / 2 + chipH * 0.35 + dot, 0, dot);
        g.fill();
        const textW = chipW - dot * 2 - chipH * 0.7;
        plateText(chip, data.doing, font, 'lifeInk', chipW / 2 - chipH * 0.2 - textW / 2, 0, textW, chipH, 'left');
    }
    const stop = (e: EventTouch): void => { if (e) e.propagationStopped = true; };
    card.on(Node.EventType.TOUCH_START, stop);
    card.on(Node.EventType.TOUCH_END, stop);
    return card;
}
