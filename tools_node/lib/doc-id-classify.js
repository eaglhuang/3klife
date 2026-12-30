/**
 * doc-id-classify.js — 文件分類、掃描、doc_id 解析與文件讀寫小工具
 * （自 tools_node/doc-id-registry.js 抽出，行為不變）
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

const STANDARD_DOC_ID_RE = /^doc_(tech|ui|art|data|spec|index|task|ai|agentskill|other)_(\d{4})$/i;
const SERVER_DOC_ID_RE = /^doc_server_(service|pipeline|data|ops|other)_(\d{4})$/i;

const CATEGORIES = [
  ['tech', 'doc_tech', '技術類'],
  ['ui', 'doc_ui', '畫面UI類'],
  ['art', 'doc_art', '美術非UI類'],
  ['data', 'doc_data', '數值類'],
  ['spec', 'doc_spec', '遊戲規格類'],
  ['index', 'doc_index', '索引類'],
  ['task', 'doc_task', '任務卡類'],
  ['ai', 'doc_ai', 'AI Agent 專用'],
  ['agentskill', 'doc_agentskill', 'Agent Skill 專用'],
  ['server', 'doc_server', 'Server 文件類'],
  ['other', 'doc_other', '其它類'],
];

const SERVER_SUBTYPES = ['service', 'pipeline', 'data', 'ops', 'other'];

const CAT_PREFIX = Object.fromEntries(CATEGORIES.map(([category, prefix]) => [category, prefix]));
const CAT_LABEL = Object.fromEntries(CATEGORIES.map(([category, , label]) => [category, label]));

function classify(relPath) {
  const normalizedPath = relPath.replace(/\\/g, '/');
  const fileName = path.basename(normalizedPath);

  if (normalizedPath === 'docs/RAG_ETL_管線應用分析.md') return 'server:data';

  if (/^server\//.test(normalizedPath)) {
    return `server:${classifyServerSubtype(normalizedPath)}`;
  }

  if (/(^\.github\/skills\/|^\.agents\/skills\/)/.test(normalizedPath)) return 'agentskill';
  if (/^\.agents\/(workflows|rules)\//.test(normalizedPath)) return 'ai';

  if (/^\.github\/instructions\//.test(normalizedPath)) return 'ai';
  if (fileName === 'copilot-instructions.md' || fileName === 'AGENTS.md') return 'ai';

  if (/agent-briefs\/tasks\//.test(normalizedPath)) return 'task';

  if (/agent-briefs\/[^/]+$/.test(normalizedPath)) {
    if (/task-card-template|tasks_index/i.test(fileName)) return 'task';
    return 'ai';
  }

  if (/(^\/docs\/tasks\/|^docs\/tasks\/)/.test(normalizedPath)) {
    if (fileName === 'README.md') return 'index';
    return 'task';
  }

  if (/^agent-collaboration-protocol\.md$|^agent-context-budget\.md$/.test(fileName)) return 'ai';

  if (fileName === 'cross-reference-index.md') return 'index';
  if (/(\/|^)cross-ref\//.test(normalizedPath)) return 'index';
  if (/(\/|^)keep-shards\//.test(normalizedPath)) return 'index';
  if (fileName === 'keep.md' || fileName === 'keep.summary.md') return 'index';
  if (fileName === 'README.md') return 'index';

  if (/美術素材規劃|外部美術搬移|美術風格規格書/.test(fileName)) return 'art';

  if (/^數值系統\.md$|^AI武將強度系統\.md$/.test(fileName)) return 'data';

  if (/(\/|^)[^/]*討論來源\//.test(normalizedPath)) return 'spec';

  if (testUi(fileName, normalizedPath)) return 'ui';
  if (testTech(fileName, normalizedPath)) return 'tech';

  if (/(\/|^)[^/]*遊戲規格文件\//.test(normalizedPath)) return 'spec';
  if (fileName === 'demo_playbook.md') return 'spec';

  return 'other';
}

function classifyServerSubtype(normalizedPath) {
  const fileName = path.basename(normalizedPath);

  if (/\/pipelines\//.test(normalizedPath)) return 'pipeline';
  if (normalizedPath === 'docs/RAG_ETL_管線應用分析.md') return 'data';
  if (/分析|報告|metrics|profile|dataset/i.test(fileName)) return 'data';
  if (/reference|索引|index|維運|部署|runbook|playbook|ops/i.test(fileName)) return 'ops';
  if (/^server\/npc-brain\/README\.md$/i.test(normalizedPath) || /\/app\//.test(normalizedPath)) return 'service';
  return 'other';
}

function parseCategoryToken(token) {
  if (String(token || '').startsWith('server:')) {
    const subtype = String(token).split(':')[1] || 'other';
    return {
      category: 'server',
      subtype: SERVER_SUBTYPES.includes(subtype) ? subtype : 'other',
    };
  }
  return { category: token, subtype: null };
}

function testUi(fileName, normalizedPath) {
  const uiFilePatterns = [
    /^UI[ _]規格書|^UI[ _]規格補遺|^UI 規格書|^UI 規格補遺/,
    /^UCUF規範文件|^UCUF里程碑文件/,
    /^UI技術規格書\.md$|^UI品質檢核表|^UI參考圖品質分析|^ui-quality-todo/,
    /^UI-factory-agent-entry|^UI-icon|^UI-reference-source|^UI-vibe-pipeline/,
    /^universal-composite-ui-framework-plan/,
    /^主戰場UI/,
    /^武將人物介面/,
    /^血統樹.*UI|^血脈命鏡|^血脈視覺契約|^角色血脈符號|^英靈虎符.*視覺|^未持有武將標記/,
    /^UI骨架補遺|^UI Proof|^UI空白線稿|^UI線稿對照|^Figma[+＋].*補遺|^Figma母板/,
    /^fragment-composition-guide|^content-contract-framework|^component-sizing-contract/,
    /^UI-asset-slice-pipeline|^UI-factory-baseline|^layout-quality-rules/,
    /^general-detail-/,
    /^ComfyUI-Cocos-partial-asset/,
  ];

  if (uiFilePatterns.some((pattern) => pattern.test(fileName))) return true;
  if (/(\/|^)docs\/annotations\//.test(normalizedPath)) return true;
  if (/(\/|^)docs\/ui\//.test(normalizedPath) && fileName !== 'ui-system-architecture.md') return true;
  if (/UI品質參考圖\//.test(normalizedPath)) return true;
  return false;
}

function testTech(fileName, normalizedPath) {
  const techFilePatterns = [
    /^UCUF技術文件\.md$/,
    /^資料中心架構規格書\.md$/,
    /^demo_技術架構\.md$/,
    /^程式規格書\.md$/,
    /^encoding-integrity-playbook\.md$/,
    /^精簡tokens說明書\.md$/,
    /^參考官方範例短中長優化方案\.md$/,
    /^架構評估報告/,
    /^場景搭建指南\.md$/,
    /^Data Schema文件/,
    /^同步API規格書\.md$/,
    /^熱更新與版本控制規格書\.md$/,
    /^武將資料管線規格書\.md$/,
    /^ui-system-architecture\.md$/,
    /^uipreviewbuilder-split-blueprint\.md$/,
  ];

  if (techFilePatterns.some((pattern) => pattern.test(fileName))) return true;
  if (/(\/|^)[^/]*特效研究\//.test(normalizedPath)) return true;
  return false;
}

// Directories whose name alone is enough to skip (anywhere in tree).
// These are always generated/transient outputs and must never hold permanent doc_id.
const SCAN_SKIP_DIR_NAMES = new Set([
  'node_modules', 'library', 'temp', '.git',
  'local',        // server/npc-brain/local — codex-smoke run outputs
  'artifacts',    // server/npc-brain/artifacts — pipeline intermediate products
  'generated',    // generic generated output dir
  'dist',         // build output
  '.langgraph_api',
  '__pycache__',
]);

// Full absolute subtree exclusions — anything inside these paths is excluded.
// Used for nested duplicates like server/npc-brain/server/npc-brain.
const SCAN_SKIP_SUBTREES = [
  path.join(ROOT, 'server', 'npc-brain', 'server'),
].map((p) => p.replace(/\\/g, '/'));

function isInSkippedSubtree(absPath) {
  const normalized = absPath.replace(/\\/g, '/');
  return SCAN_SKIP_SUBTREES.some((sub) => normalized === sub || normalized.startsWith(sub + '/'));
}

function scanMdFiles(rootDirs) {
  const files = [];

  function walk(dirPath) {
    if (!fs.existsSync(dirPath)) return;
    if (isInSkippedSubtree(dirPath)) return;

    let entries;
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch (_) {
      return;
    }

    for (const entry of entries) {
      if (SCAN_SKIP_DIR_NAMES.has(entry.name)) continue;
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        files.push(fullPath);
      }
    }
  }

  for (const rootDir of rootDirs) {
    walk(rootDir);
  }

  return files;
}

function scanAllMarkdown() {
  const scanDirs = [
    path.join(ROOT, 'docs'),
    path.join(ROOT, '.github'),
    path.join(ROOT, '.agents'),
    path.join(ROOT, 'server'),
  ];
  const rootAgents = path.join(ROOT, 'AGENTS.md');
  const allFiles = scanMdFiles(scanDirs);
  if (fs.existsSync(rootAgents)) {
    allFiles.push(rootAgents);
  }
  return allFiles;
}

function writeTextAtomicSync(filePath, content) {
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  fs.writeFileSync(tempPath, content, 'utf8');
  fs.renameSync(tempPath, filePath);
}

function parseDocIdMeta(docId) {
  const normalized = String(docId || '').trim();
  let match = normalized.match(SERVER_DOC_ID_RE);
  if (match) {
    return {
      id: normalized,
      category: 'server',
      subtype: match[1],
      prefix: `doc_server_${match[1]}`,
      number: parseInt(match[2], 10),
    };
  }

  match = normalized.match(STANDARD_DOC_ID_RE);
  if (match) {
    return {
      id: normalized,
      category: match[1],
      subtype: null,
      prefix: `doc_${match[1]}`,
      number: parseInt(match[2], 10),
    };
  }

  return null;
}

function readInjectedDocId(fullPath) {
  try {
    const content = fs.readFileSync(fullPath, 'utf8');
    const commentMatch = content.match(/<!--\s*doc_id:\s*(\S+)\s*-->/);
    if (commentMatch) {
      return String(commentMatch[1] || '').trim();
    }

    const yamlMatch = content.match(/^doc_id:\s*(\S+)\s*$/m);
    if (yamlMatch) {
      return String(yamlMatch[1] || '').trim();
    }
  } catch (_) {
    // Ignore read failures and fallback to non-preserve path.
  }

  return '';
}

function deriveEntryShape(docId, classified, existingEntry) {
  const parsed = parseDocIdMeta(docId);
  if (parsed) {
    return {
      category: parsed.category,
      subtype: parsed.subtype,
    };
  }

  if (existingEntry && existingEntry.category) {
    return {
      category: existingEntry.category,
      subtype: existingEntry.subtype || null,
    };
  }

  return {
    category: classified.category,
    subtype: classified.subtype || null,
  };
}

function readTitle(fullPath) {
  let title = path.basename(fullPath, '.md');
  try {
    const content = fs.readFileSync(fullPath, 'utf8');
    const lines = content.split('\n');
    let inFrontmatter = false;
    let pastFrontmatter = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === '---' && !pastFrontmatter) {
        inFrontmatter = !inFrontmatter;
        if (!inFrontmatter) {
          pastFrontmatter = true;
        }
        continue;
      }
      if (!inFrontmatter && trimmed.startsWith('#')) {
        title = trimmed.replace(/^#+\s*/, '').trim();
        break;
      }
    }
  } catch (_) {
    // fallback to filename
  }
  return title;
}

module.exports = {
  ROOT,
  CATEGORIES,
  CAT_PREFIX,
  CAT_LABEL,
  classify,
  parseCategoryToken,
  isInSkippedSubtree,
  scanAllMarkdown,
  writeTextAtomicSync,
  parseDocIdMeta,
  readInjectedDocId,
  deriveEntryShape,
  readTitle,
};
