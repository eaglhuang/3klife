import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
/**
 * UITemplateBinder — 自動節點綁定器
 *
 * 在 buildScreen 完成後，自動掃描節點樹中帶有 id 欄位的節點，
 * 建立 id → Node / Label / Sprite 映射。子類不再需要手寫 BFS 逐一查找。
 *
 * Unity 對照：
 *   - SerializeField 自動連結 Inspector 上拖拽的元件
 *   - 或 GetComponentInChildren<T>() 的批次版
 */
import { Label, Node, ProgressBar, Sprite, Button, ScrollView } from 'cc';
import type { UILayoutNodeSpec } from './UISpecTypes';
import { services } from '../../core/managers/ServiceLoader';

/** 版面／內容資料直接寫的文字若含 {@key} 引用（例 {@ui.guide.name}）就展開 */
const resolveTextRefs = (text: string): string => (text.includes('{@') ? services().i18n.resolveRefs(text) : text);

export class UITemplateBinder {

    private _nodeMap = new Map<string, Node>();
    private _labelMap = new Map<string, Label>();
    private _spriteMap = new Map<string, Sprite>();
    private _nodePathMap = new Map<string, Node>();
    private _labelPathMap = new Map<string, Label>();
    private _spritePathMap = new Map<string, Sprite>();

    /** 綁定已建構完成的節點樹 */
    bind(rootNode: Node, layoutSpec?: UILayoutNodeSpec): void {
        this._nodeMap.clear();
        this._labelMap.clear();
        this._spriteMap.clear();
        this._nodePathMap.clear();
        this._labelPathMap.clear();
        this._spritePathMap.clear();

        // 方式一：從 layout spec 的 id 欄位收集節點名稱，再從 node tree 中對應
        if (layoutSpec) {
            const idNames = new Map<string, string>();
            this._collectIds(layoutSpec, idNames);
            this._matchNodes(rootNode, idNames);
            this._indexRootChildren(rootNode, layoutSpec);
        }

        // 方式二：補掃整棵 node tree，把有 Label / Sprite 的節點按 Node.name 加入
        // （向後相容：原本沒有 id 的佈局，仍可透過 node name 綁定）
        this._walkTree(rootNode);
    }

    /**
     * 為 lazy fragment 補建 path 索引，不清空既有主畫面 bindings。
     * fragment 的相對路徑規則與 buildScreen 相同：不含 fragment root name。
     */
    bindLazyFragment(rootNode: Node, layoutSpec: UILayoutNodeSpec): void {
        if (!layoutSpec) {
            return;
        }
        this._indexRootChildren(rootNode, layoutSpec, true);
        // 分頁內容延後載入，名稱索引也要補；重掛時以新節點覆蓋舊的（PROG-2-1685）
        this._walkTree(rootNode, true);
    }

    /** 建立 root 第一層子節點的相對路徑索引（明確排除 root 自身名稱） */
    private _indexRootChildren(rootNode: Node, layoutSpec: UILayoutNodeSpec, overwriteExistingPath = false): void {
        if (!layoutSpec.children || layoutSpec.children.length === 0) {
            return;
        }

        const childBuckets = new Map<string, Node[]>();
        for (const childNode of rootNode.children) {
            const list = childBuckets.get(childNode.name) ?? [];
            list.push(childNode);
            childBuckets.set(childNode.name, list);
        }

        for (const childSpec of layoutSpec.children) {
            if (!childSpec?.name || childSpec.name.trim().length === 0) {
                continue;
            }

            const bucket = childBuckets.get(childSpec.name);
            if (!bucket || bucket.length === 0) {
                UCUFLogger.warn(LogCategory.UI, `[UITemplateBinder] 路徑索引失敗：找不到 root 子節點 "${childSpec.name}"`);
                continue;
            }

            const childNode = bucket.shift()!;
            this._indexPaths(childNode, childSpec, '', overwriteExistingPath);
        }
    }

    // ── 查詢 API ────────────────────────────────────────────────

    /** 取得綁定的 Node（優先查 id，fallback 查 name） */
    getNode(id: string): Node | null {
        // 切換分頁／卡池後舊片段節點已銷毀；銷毀的節點不回傳，免得呼叫端對死節點取元件而拋錯
        const node = this._nodeMap.get(id);
        return node && node.isValid ? node : null;
    }

    /** 以 layout 相對路徑取得綁定的 Node（不含 root name） */
    getNodeByPath(path: string): Node | null {
        return this._nodePathMap.get(path) ?? null;
    }

    /** 取得綁定的 Label */
    getLabel(id: string): Label | null {
        const label = this._labelMap.get(id);
        return label && label.isValid ? label : null;
    }

    /** 以 layout 相對路徑取得綁定的 Label（不含 root name） */
    getLabelByPath(path: string): Label | null {
        return this._labelPathMap.get(path) ?? null;
    }

    /** 取得綁定的 Sprite */
    getSprite(id: string): Sprite | null {
        const sprite = this._spriteMap.get(id);
        return sprite && sprite.isValid ? sprite : null;
    }

    /** 以 layout 相對路徑取得綁定的 Sprite（不含 root name） */
    getSpriteByPath(path: string): Sprite | null {
        return this._spritePathMap.get(path) ?? null;
    }

    /** 取得綁定的 Button */
    getButton(id: string): Button | null {
        return this.getNode(id)?.getComponent(Button) ?? null;
    }

    /** 取得綁定的 ProgressBar */
    getProgressBar(id: string): ProgressBar | null {
        return this.getNode(id)?.getComponent(ProgressBar) ?? null;
    }

    /** 取得綁定的 ScrollView */
    getScrollView(id: string): ScrollView | null {
        const node = this._nodeMap.get(id);
        return node?.getComponent(ScrollView) ?? null;
    }

    /** 批次設定 Label 文字 */
    setTexts(data: Record<string, string>): void {
        const charMode = Label.CacheMode?.CHAR ?? 2;
        const noneMode = Label.CacheMode?.NONE ?? 0;
        for (const [id, text] of Object.entries(data)) {
            const label = this.getLabel(id);
            if (label) {
                const next = resolveTextRefs(text);
                // 文字未變就不動 cacheMode，避免無謂切換觸發重排
                if (label.string === next) continue;
                if (label.cacheMode === charMode) {
                    label.cacheMode = noneMode;
                }
                label.string = next;
            }
        }
    }

    /** 批次以 layout 相對路徑設定 Label 文字 */
    setTextsByPath(data: Record<string, string>): void {
        const charMode = Label.CacheMode?.CHAR ?? 2;
        const noneMode = Label.CacheMode?.NONE ?? 0;
        for (const [path, text] of Object.entries(data)) {
            const label = this._labelPathMap.get(path);
            if (label) {
                const next = resolveTextRefs(text);
                // 文字未變就不動 cacheMode，避免無謂切換觸發重排
                if (label.string === next) continue;
                if (label.cacheMode === charMode) {
                    label.cacheMode = noneMode;
                }
                label.string = next;
            }
        }
    }

    /** 批次設定 Node active 狀態 */
    setActives(data: Record<string, boolean>): void {
        for (const [id, active] of Object.entries(data)) {
            this._activeLog.set(id, active);
            const node = this.getNode(id);
            if (node) {
                node.active = active;
            }
        }
    }

    /** 執行期曾設過的 active 狀態（方向改變重建畫面時，用來把 show() 關掉的節點重新關掉） */
    snapshotActives(): Record<string, boolean> {
        return Object.fromEntries(this._activeLog);
    }

    private readonly _activeLog = new Map<string, boolean>();

    /** 取得所有已綁定的 ID 列表（除錯用） */
    get boundIds(): string[] {
        return Array.from(this._nodeMap.keys());
    }

    // ── 內部方法 ────────────────────────────────────────────────

    /** 從 layout spec 遞迴收集 id → name 對照 */
    private _collectIds(node: UILayoutNodeSpec, out: Map<string, string>): void {
        if (node.id) {
            out.set(node.id, node.name);
        }
        if (node.children) {
            for (const child of node.children) {
                this._collectIds(child, out);
            }
        }
        if (node.itemTemplate) {
            this._collectIds(node.itemTemplate, out);
        }
    }

    /** 從 node tree 中根據 name 找到對應的 Node，存入 id → Node 映射 */
    private _matchNodes(rootNode: Node, idNames: Map<string, string>): void {
        // Build name → Node[] index for faster lookup
        const nameIndex = new Map<string, Node[]>();
        const indexWalk = (n: Node) => {
            const list = nameIndex.get(n.name) ?? [];
            list.push(n);
            nameIndex.set(n.name, list);
            for (const c of n.children) indexWalk(c);
        };
        indexWalk(rootNode);

        for (const [id, name] of idNames) {
            const nodes = nameIndex.get(name);
            if (nodes && nodes.length > 0) {
                if (nodes.length > 1) {
                    UCUFLogger.warn(LogCategory.UI, `[UITemplateBinder] 節點名稱 "${name}" (id="${id}") 有 ${nodes.length} 個重複，取第一個。` +
                        `若出現綁定錯位，請確認 layout JSON 中的節點名稱唯一性。`);
                }
                const node = nodes[0];
                this._nodeMap.set(id, node);
                const label = node.getComponent(Label);
                if (label) this._labelMap.set(id, label);
                const sprite = node.getComponent(Sprite);
                if (sprite) this._spriteMap.set(id, sprite);
            }
        }
    }

    /** 遍歷整棵 node tree，補充未被 id 涵蓋的 name 綁定 */
    private _walkTree(node: Node, overwrite = false): void {
        const name = node.name;
        // 不覆蓋已由 id 建立的映射（lazy fragment 重掛時除外）
        if (overwrite || !this._nodeMap.has(name)) {
            this._nodeMap.set(name, node);
            const label = node.getComponent(Label);
            if (label) this._labelMap.set(name, label);
            else if (overwrite) this._labelMap.delete(name);
            const sprite = node.getComponent(Sprite);
            if (sprite) this._spriteMap.set(name, sprite);
            else if (overwrite) this._spriteMap.delete(name);
        }
        for (const child of node.children) {
            this._walkTree(child, overwrite);
        }
    }

    /** 根據 layout spec 建立相對路徑 → Node/Label/Sprite 映射（不含 root name） */
    private _indexPaths(node: Node, spec: UILayoutNodeSpec, parentPath: string, overwriteExistingPath = false): void {
        const currentPath = parentPath ? `${parentPath}/${spec.name}` : spec.name;
        const isDeferredLazySlot = spec.lazySlot === true;

        if (currentPath) {
            this._storePathBinding(currentPath, node, overwriteExistingPath);
        }

        if (!spec.children || spec.children.length === 0) {
            return;
        }

        const childBuckets = new Map<string, Node[]>();
        for (const childNode of node.children) {
            const list = childBuckets.get(childNode.name) ?? [];
            list.push(childNode);
            childBuckets.set(childNode.name, list);
        }

        for (const childSpec of spec.children) {
            if (!childSpec?.name || childSpec.name.trim().length === 0) {
                continue;
            }
            const bucket = childBuckets.get(childSpec.name);
            if (!bucket || bucket.length === 0) {
                if (!isDeferredLazySlot) {
                    UCUFLogger.warn(LogCategory.UI, `[UITemplateBinder] 路徑索引失敗：找不到節點 "${childSpec.name}"，parentPath="${parentPath || '<root>'}"`);
                }
                continue;
            }
            const childNode = bucket.shift()!;
            this._indexPaths(childNode, childSpec, currentPath, overwriteExistingPath);
        }
    }

    private _storePathBinding(path: string, node: Node, overwriteExistingPath = false): void {
        if (!overwriteExistingPath && this._nodePathMap.has(path)) {
            return;
        }
        this._nodePathMap.set(path, node);

        const label = node.getComponent(Label);
        if (label) {
            this._labelPathMap.set(path, label);
        }

        const sprite = node.getComponent(Sprite);
        if (sprite) {
            this._spritePathMap.set(path, sprite);
        }
    }
}
