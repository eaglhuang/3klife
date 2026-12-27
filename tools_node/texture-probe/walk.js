// 在頁面內執行：照 Batcher2D 的規則（dataHash／材質／模板換了就斷批）把 UI draw 歸到節點；3D 模型另列
window.__walk = async () => {
  const cc = await System.import('cc');
  const scene = cc.director.getScene(); const out = []; let prev = null;
  const pathOf = (n) => { const p = []; while (n && n !== scene) { p.unshift(n.name); n = n.parent; } return p.join('/'); };
  const visit = (node, alpha) => {
    if (!node.active) return;
    const op = node.getComponent(cc.UIOpacity); const a = alpha * (op && op.enabled ? op.opacity / 255 : 1);
    for (const c of node.components) {
      if (!c.enabled) continue;
      const cls = cc.js.getClassName(c);
      if (c instanceof cc.MeshRenderer) { out.push({ kind: '3D', cls, path: pathOf(node), n: Math.max(1, c.model ? c.model.subModels.length : 1), inst: !!(c.material && c.material.passes[0].batchingScheme) }); continue; }
      if (cls.includes('ParticleSystem') && !cls.includes('2D')) { if (c.particleCount) out.push({ kind: '3D', cls, path: pathOf(node), n: 1 }); continue; }
      if (!(c instanceof cc.UIRenderer)) continue;
      if (a * (c.color ? c.color.a / 255 : 1) <= 0.001) continue;
      const rd = c.renderData || (c._graphics && c._graphics.renderData);
      let own = false, hash = 0, mat = null;
      if (c instanceof cc.Graphics) { own = !!(c.model && c.model.subModels.length); if (!own) continue; out.push({ kind: 'ui', cls, path: pathOf(node), n: c.model.subModels.length }); prev = null; continue; }
      if (!rd || !rd.vertexCount) { if (cls.includes('Skeleton') || cls.includes('Particle')) { out.push({ kind: 'ui', cls, path: pathOf(node), n: 1 }); prev = null; } continue; }
      hash = rd.dataHash; mat = c.getRenderMaterial(0);
      const stage = c.stencilStage || 0;
      const key = hash + '|' + (mat ? mat.hash : 0) + '|' + stage;
      const n = (key !== prev || hash === 0) ? 1 : 0; prev = key;
      out.push({ kind: 'ui', cls, path: pathOf(node), n, tex: (c.spriteFrame && c.spriteFrame.name) || (c.string !== undefined ? '"' + String(c.string).slice(0, 8) + '"' : '') });
    }
    if (node.getComponent(cc.Mask)) prev = null;
    for (const ch of node.children) visit(ch, a);
    if (node.getComponent(cc.Mask)) prev = null;
  };
  for (const ch of scene.children) visit(ch, 1);
  return { items: out, engine: cc.director.root.device.numDrawCalls, draws: window.__tex.stats().draws };
};
