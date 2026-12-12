/**
 * AcademyAchievementChildPanel — 學府成就圖鑑的資料面板（UCUF ChildPanel）。
 *
 * 版面由 academy-achievement-panel-main.json 決定（錨點／相對比例，無固定座標）。
 * 資料由 buildAcademyAchievementPanelModel 轉成兩組列：已解鎖、未解鎖，每列含名稱、說明與進度。
 * 這裡只負責把列寫進畫面的兩個內容容器；畫面文字一律走 this.t()（四語系 i18n）。
 * 本面板尚未接入口，由主畫面另行掛載。
 *
 * 輸入資料格式：{ unlockedIds: string[], locale: LocaleCode-like, record?: AcademyAchievementRecord }
 */
import { Color, Label, Node, UITransform } from 'cc';
import { ChildPanelBase } from './ChildPanelBase';
import {
    buildAcademyAchievementPanelModel,
    type AcademyAchievementPanelRow,
} from '../../core/systems/nurture/AcademyAchievementPanelModel';
import type { AcademyAchievementLang, AcademyAchievementRecord } from '../../core/systems/nurture/AcademyAchievements';

export interface AcademyAchievementPanelData {
    readonly unlockedIds: readonly string[];
    readonly locale: AcademyAchievementLang;
    readonly record?: AcademyAchievementRecord;
}

/** 版面節點 id（對應 academy-achievement-panel-main.json） */
export const ACADEMY_ACHIEVEMENT_PANEL_IDS = {
    title: 'achvTitle',
    unlockedHeader: 'achvUnlockedHeader',
    lockedHeader: 'achvLockedHeader',
    unlockedContent: 'achvUnlockedContent',
    lockedContent: 'achvLockedContent',
    unlockedEmpty: 'achvUnlockedEmpty',
    lockedEmpty: 'achvLockedEmpty',
} as const;

const ROW_FONT_SIZE = 30;
const ROW_LINE_HEIGHT = 38;
const DEFAULT_ROW_WIDTH = 600;
const COLOR_UNLOCKED = new Color(244, 227, 181, 255);
const COLOR_LOCKED = new Color(138, 122, 90, 255);

const VALID_LOCALES: readonly string[] = ['zh-TW', 'zh-CN', 'ja', 'en'];

export class AcademyAchievementChildPanel extends ChildPanelBase {
    override dataSource = 'academyAchievements';

    override async onMount(_spec: Record<string, unknown>): Promise<void> {
        // 節點由 binder 依版面 id 取得，於 onDataUpdate 時寫入。
    }

    override onDataUpdate(data: unknown): void {
        if (this.validateDataFormat(data) !== null) return;
        const input = data as AcademyAchievementPanelData;
        const model = buildAcademyAchievementPanelModel({
            unlockedIds: input.unlockedIds,
            record: input.record,
            locale: input.locale,
            t: (key: string) => this.t(key),
        });

        this.binder.setTexts({
            [ACADEMY_ACHIEVEMENT_PANEL_IDS.title]: this.t('ui.academy.achv.panel.title'),
            [ACADEMY_ACHIEVEMENT_PANEL_IDS.unlockedHeader]: model.unlockedHeader,
            [ACADEMY_ACHIEVEMENT_PANEL_IDS.lockedHeader]: model.lockedHeader,
            [ACADEMY_ACHIEVEMENT_PANEL_IDS.unlockedEmpty]: this.t('ui.academy.achv.panel.empty'),
            [ACADEMY_ACHIEVEMENT_PANEL_IDS.lockedEmpty]: this.t('ui.academy.achv.panel.empty'),
        });
        this.binder.setActives({
            [ACADEMY_ACHIEVEMENT_PANEL_IDS.unlockedEmpty]: model.unlocked.length === 0,
            [ACADEMY_ACHIEVEMENT_PANEL_IDS.lockedEmpty]: model.locked.length === 0,
        });

        this.renderRows(ACADEMY_ACHIEVEMENT_PANEL_IDS.unlockedContent, model.unlocked);
        this.renderRows(ACADEMY_ACHIEVEMENT_PANEL_IDS.lockedContent, model.locked);
    }

    override validateDataFormat(data: unknown): string | null {
        if (data === null || typeof data !== 'object') return 'data must be an object';
        const d = data as Partial<AcademyAchievementPanelData>;
        if (!Array.isArray(d.unlockedIds)) return 'unlockedIds must be an array';
        if (typeof d.locale !== 'string' || !VALID_LOCALES.includes(d.locale)) return 'locale must be one of zh-TW/zh-CN/ja/en';
        return null;
    }

    private renderRows(contentId: string, rows: readonly AcademyAchievementPanelRow[]): void {
        const content: Node | null = this.binder.getNode(contentId);
        if (!content) return;
        content.removeAllChildren();
        const width = content.getComponent(UITransform)?.width ?? DEFAULT_ROW_WIDTH;
        for (const row of rows) {
            const rowNode = new Node(`Achv_${row.id}`);
            rowNode.parent = content;
            const transform = rowNode.addComponent(UITransform);
            transform.setContentSize(width, ROW_LINE_HEIGHT * 3);
            const label = rowNode.addComponent(Label);
            label.string = `${row.name}\n${row.desc}\n${row.progressLabel}`;
            label.fontSize = ROW_FONT_SIZE;
            label.lineHeight = ROW_LINE_HEIGHT;
            label.color = row.unlocked ? COLOR_UNLOCKED : COLOR_LOCKED;
        }
    }
}
