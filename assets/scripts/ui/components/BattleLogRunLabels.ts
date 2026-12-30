// @spec-source → 12/08 敵方回合可讀性稽核第 2 項（戰報分陣營色）；PROG-2-11101
/**
 * BattleLogRunLabels — 戰報分色：相鄰同陣營的行共用一個 Label，由上往下疊。
 *
 * 版面原本的 LogLabel 當第一段，其餘段落複製它（字型、字級、換行寬度一致）並重複使用，
 * 段數有上限（BATTLE_LOG_MAX_RUNS），節點不跟戰報長度成長；內容沒變的段落不重畫文字。
 * 不用 RichText：那會每次整份重排。
 *
 * Unity 對照：幾個重複使用的 TextMeshPro 物件，各自設 color，用程式排 y 位置。
 */
import { Color, instantiate, Label, Node, UITransform } from 'cc';
import { BATTLE_LOG_SIDE_RGB, battleLogRuns } from '../../battle/shared/EnemyReadability';

export class BattleLogRunLabels {
    private _labels: Label[] = [];
    private _baseColor: Color | null = null;
    private _topY = 0;

    /** 依序畫出戰報，回傳文字總高度 */
    public render(template: Label, lines: readonly string[]): number {
        if (this._labels[0] !== template) {
            this._labels = [template];
            this._baseColor = new Color(template.color.r, template.color.g, template.color.b, template.color.a);
            this._topY = template.node.position.y;
        }
        const runs = battleLogRuns(lines);
        let height = 0;
        const count = Math.max(1, runs.length);
        for (let i = 0; i < count; i++) {
            const label = this._labels[i] ?? this._clone(template);
            const run = runs[i];
            label.node.active = true;
            const rgb = run && run.side !== 'neutral' ? BATTLE_LOG_SIDE_RGB[run.side] : null;
            const base = this._baseColor!;
            const r = rgb ? rgb[0] : base.r;
            const g = rgb ? rgb[1] : base.g;
            const b = rgb ? rgb[2] : base.b;
            if (label.color.r !== r || label.color.g !== g || label.color.b !== b) label.color = new Color(r, g, b, base.a);
            label.string = run?.text ?? '';
            label.updateRenderData(true);
            label.node.setPosition(label.node.position.x, this._topY - height, 0);
            height += label.node.getComponent(UITransform)?.height ?? 0;
        }
        for (let i = count; i < this._labels.length; i++) this._labels[i].node.active = false;
        return height;
    }

    private _clone(template: Label): Label {
        const node = instantiate(template.node) as Node;
        node.parent = template.node.parent;
        const label = node.getComponent(Label)!;
        this._labels.push(label);
        return label;
    }
}
