'use strict';

function cloneEditorHookEntry(entry) {
  return {
    type: entry.type,
    command: entry.command,
    windows: entry.windows,
    timeout: entry.timeout,
  };
}

function renderEditorHookManifest(manifest) {
  const payload = { hooks: {} };
  for (const stage of manifest.hooks || []) {
    payload.hooks[stage.stage] = (stage.entries || []).map(cloneEditorHookEntry);
  }
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function renderAlwaysStep(step) {
  const lines = [];
  if (step.comment) {
    lines.push(...String(step.comment).split('\n').map((line) => `# ${line}`));
  }
  if (step.fallback) {
    // Worktrees that lack the primary tool (for example the mailbox branch,
    // which still runs this hook through core.hooksPath) run the fallback.
    lines.push(`if [ -f ${step.fallback.whenMissing} ]; then`);
    lines.push(`  ${step.run}`);
    lines.push('  RESULT=$?');
    lines.push('else');
    if (step.fallback.announce) {
      lines.push(`  echo "${step.fallback.announce}"`);
    }
    lines.push(`  ${step.fallback.run}`);
    lines.push('  RESULT=$?');
    lines.push('fi');
  } else {
    lines.push(step.run, 'RESULT=$?');
  }
  lines.push(
    '',
    'if [ $RESULT -ne 0 ]; then',
    ...step.failMessages.map((message) => `  echo "${message}"`),
    '  exit $RESULT',
    'fi',
  );
  return lines;
}

function renderMatchAssignment(step) {
  const grepFlag = step.grepFlag ? ` ${step.grepFlag}` : '';
  const pattern = step.patternLines[0];
  if (step.multiline) {
    return [
      `${step.variableName}=$(git diff --cached --name-only --diff-filter=${step.diffFilter} | grep${grepFlag} \\`,
      `  '${pattern}')`,
    ];
  }
  return [
    `${step.variableName}=$(git diff --cached --name-only --diff-filter=${step.diffFilter} | grep${grepFlag} '${pattern}')`,
  ];
}

function renderStagedMatchStep(step) {
  const lines = [];
  if (step.comment) {
    lines.push(`# ${step.comment}`);
  }
  lines.push(...renderMatchAssignment(step));
  lines.push('');
  lines.push(`if [ -n "$${step.variableName}" ]; then`);
  if (step.announce) {
    lines.push(`  echo "${step.announce}"`);
  }
  lines.push(`  ${step.run}`);
  lines.push('  RESULT=$?');
  lines.push('');
  lines.push('  if [ $RESULT -ne 0 ]; then');
  lines.push(...step.failMessages.map((message) => `    echo "${message}"`));
  lines.push('    exit $RESULT');
  lines.push('  fi');
  lines.push('fi');
  return lines;
}

function renderPreCommitHook(preCommit) {
  const lines = ['#!/bin/sh', ''];
  const steps = preCommit.steps || [];
  if (steps.some((step) => step.fallback)) {
    lines.push('HOOK_DIR=$(cd "$(dirname "$0")" && pwd)', '');
  }
  steps.forEach((step, index) => {
    if (step.kind === 'always') {
      lines.push(...renderAlwaysStep(step));
    } else if (step.kind === 'staged-match') {
      lines.push(...renderStagedMatchStep(step));
    } else {
      throw new Error(`unsupported pre-commit step kind: ${step.kind}`);
    }
    if (index !== steps.length - 1) {
      lines.push('');
    }
  });
  lines.push('', 'exit 0', '');
  return lines.join('\n');
}

function renderBranchLines(branches) {
  return branches.map((branch) => `      - ${branch}`);
}

function renderWorkflowJobEnv(envMap) {
  const entries = Object.entries(envMap || {}).filter(([, value]) => typeof value === 'string' && value.trim() !== '');
  if (entries.length === 0) {
    return [];
  }

  return [
    '    env:',
    ...entries.map(([key, value]) => `      ${key}: ${value}`),
    '',
  ];
}

// Opt-in (workflow.cache.upstream): cache the upstream checkout under the commit the ref resolves to right now.
// The cache key is that exact commit, so a moved ref is always a miss; if the lookup fails the run falls back to a
// plain checkout of the ref under a run-unique key. The checked-out content is the same as without the cache.
function renderUpstreamCacheLookupSteps(upstreamCheckout) {
  const ref = typeof upstreamCheckout.ref === 'string' && upstreamCheckout.ref.trim() !== '' ? upstreamCheckout.ref.trim() : 'HEAD';
  const slug = String(upstreamCheckout.repository).replace(/[^A-Za-z0-9_.-]+/g, '-');
  return [
    '      - name: Resolve ATM upstream commit',
    '        id: upstream-ref',
    '        shell: bash',
    '        run: |',
    `          sha="$(git ls-remote "https://github.com/${upstreamCheckout.repository}.git" "${ref}" | head -n 1 | cut -f1)"`,
    '          if [[ "${sha}" =~ ^[0-9a-f]{40}$ ]]; then',
    '            echo "checkout_ref=${sha}" >> "${GITHUB_OUTPUT}"',
    `            echo "cache_key=atm-upstream-${slug}-\${sha}" >> "\${GITHUB_OUTPUT}"`,
    '          else',
    `            echo "checkout_ref=${ref}" >> "\${GITHUB_OUTPUT}"`,
    `            echo "cache_key=atm-upstream-${slug}-unresolved-\${{ github.run_id }}-\${{ github.run_attempt }}" >> "\${GITHUB_OUTPUT}"`,
    '          fi',
    '',
    '      - name: Restore ATM upstream cache',
    '        id: upstream-cache',
    '        uses: actions/cache/restore@v6',
    '        with:',
    `          path: ${upstreamCheckout.path}`,
    '          key: ${{ steps.upstream-ref.outputs.cache_key }}',
    '',
  ];
}

function renderUpstreamCheckoutStep(upstreamCheckout, useCache = false) {
  if (!upstreamCheckout || typeof upstreamCheckout !== 'object') {
    return [];
  }

  const lines = [
    ...(useCache ? renderUpstreamCacheLookupSteps(upstreamCheckout) : []),
    '      - name: Checkout ATM upstream',
    ...(useCache ? ["        if: steps.upstream-cache.outputs.cache-hit != 'true'"] : []),
    '        uses: actions/checkout@v6',
    '        with:',
    `          repository: ${upstreamCheckout.repository}`,
    `          path: ${upstreamCheckout.path}`,
  ];

  if (useCache) {
    lines.push('          ref: ${{ steps.upstream-ref.outputs.checkout_ref }}');
    // The saved cache must not carry the job token that checkout would otherwise leave in .git/config.
    lines.push('          persist-credentials: false');
    lines.push('', '      - name: Save ATM upstream cache', "        if: steps.upstream-cache.outputs.cache-hit != 'true'", '        uses: actions/cache/save@v6', '        with:', `          path: ${upstreamCheckout.path}`, '          key: ${{ steps.upstream-ref.outputs.cache_key }}');
  } else if (typeof upstreamCheckout.ref === 'string' && upstreamCheckout.ref.trim() !== '') {
    lines.push(`          ref: ${upstreamCheckout.ref}`);
  }

  return [...lines, ''];
}

// Opt-in (workflow.cache.nodeModules): reuse node_modules keyed by OS, Node version and the lockfile hash.
// On a hit `npm ci` is skipped; on any miss the install runs exactly as before.
function renderInstallSteps(workflow) {
  if (!(workflow.cache && workflow.cache.nodeModules)) {
    return ['      - name: Install dependencies', '        run: npm ci', ''];
  }
  return [
    '      - name: Restore node_modules cache',
    '        id: node-modules-cache',
    '        uses: actions/cache/restore@v6',
    '        with:',
    '          path: node_modules',
    `          key: node-modules-\${{ runner.os }}-node${workflow.nodeVersion}-\${{ hashFiles('package-lock.json') }}`,
    '',
    '      - name: Install dependencies',
    "        if: steps.node-modules-cache.outputs.cache-hit != 'true'",
    '        run: npm ci',
    '',
    '      - name: Save node_modules cache',
    "        if: steps.node-modules-cache.outputs.cache-hit != 'true'",
    '        uses: actions/cache/save@v6',
    '        with:',
    '          path: node_modules',
    `          key: node-modules-\${{ runner.os }}-node${workflow.nodeVersion}-\${{ hashFiles('package-lock.json') }}`,
    '',
  ];
}

function renderWorkflowChangedFilesScript(changedFiles) {
  return [
    '          set -euo pipefail',
    `          mkdir -p ${changedFiles.artifactDir}`,
    '',
    '          if [[ "${GITHUB_EVENT_NAME}" == "pull_request" ]]; then',
    '            base_sha="${{ github.event.pull_request.base.sha }}"',
    '            head_sha="${{ github.event.pull_request.head.sha }}"',
    '          else',
    '            base_sha="${{ github.event.before }}"',
    '            head_sha="${{ github.sha }}"',
    '          fi',
    '',
    '          if [[ -z "${base_sha}" || "${base_sha}" == "0000000000000000000000000000000000000000" ]]; then',
    '            base_sha="$(git show -s --format=%P "${head_sha}" 2>/dev/null | awk \'{print $1}\')"',
    '          fi',
    '',
    '          if [[ -z "${base_sha}" ]]; then',
    '            echo "Unable to resolve base SHA for changed-file detection." >&2',
    '            exit 1',
    '          fi',
    '',
    `          git diff --name-only "\${base_sha}" "\${head_sha}" | sed '/^[[:space:]]*$/d' > ${changedFiles.changedFilesPath}`,
    '',
    `          if [[ -s ${changedFiles.changedFilesPath} ]]; then`,
    `            awk '{ print "M  " $0 }' ${changedFiles.changedFilesPath} > ${changedFiles.worktreeStatusPath}`,
    '          else',
    `            : > ${changedFiles.worktreeStatusPath}`,
    '          fi',
    '',
    '          echo "base_sha=${base_sha}" >> "${GITHUB_OUTPUT}"',
    '          echo "head_sha=${head_sha}" >> "${GITHUB_OUTPUT}"',
    `          echo "changed_count=$(wc -l < ${changedFiles.changedFilesPath} | tr -d ' ')" >> "\${GITHUB_OUTPUT}"`,
  ];
}

function renderWorkflowCustomSteps(steps) {
  const rendered = [];
  for (const step of steps || []) {
    if (!step || typeof step !== 'object' || !step.name || !step.run) {
      throw new Error('workflow preStep requires name and run');
    }
    rendered.push('');
    rendered.push(`      - name: ${step.name}`);
    if (step.if) {
      rendered.push(`        if: \${{ ${step.if} }}`);
    }
    if (step.shell) {
      rendered.push(`        shell: ${step.shell}`);
    }
    if (String(step.run).includes('\n')) {
      rendered.push('        run: |');
      for (const line of String(step.run).split('\n')) {
        rendered.push(`          ${line}`);
      }
    } else {
      rendered.push(`        run: ${step.run}`);
    }
  }
  return rendered;
}

function renderWorkflow(workflow, gateEntrypoints) {
  const upstreamCheckout = workflow.upstreamCheckout && typeof workflow.upstreamCheckout === 'object'
    ? workflow.upstreamCheckout
    : null;
  const jobEnv = upstreamCheckout
    ? {
      ATM_UPSTREAM_REPO_ROOT: '${{ github.workspace }}/' + upstreamCheckout.path,
    }
    : null;
  const lines = [
    `name: ${workflow.name}`,
    '',
    'on:',
    '  pull_request:',
    '    branches:',
    ...renderBranchLines(workflow.branches.pullRequest),
    '  push:',
    '    branches:',
    ...renderBranchLines(workflow.branches.push),
    '',
    'permissions:',
    '  contents: read',
    '',
    'concurrency:',
    '  group: atm-governance-${{ github.ref }}',
    '  cancel-in-progress: true',
    '',
    'jobs:',
    '  atm-governance:',
    '    runs-on: ubuntu-latest',
    '',
    ...renderWorkflowJobEnv(jobEnv),
    '    steps:',
    '      - name: Checkout',
    '        uses: actions/checkout@v6',
    '        with:',
    '          fetch-depth: 0',
    '',
    '      - name: Setup Node',
    '        uses: actions/setup-node@v6',
    '        with:',
    `          node-version: ${workflow.nodeVersion}`,
    '          cache: npm',
    '',
    ...renderUpstreamCheckoutStep(upstreamCheckout, Boolean(workflow.cache && workflow.cache.upstream)),
    ...renderInstallSteps(workflow),
    '      - name: Collect changed files for ATM flow',
    '        id: changed',
    '        shell: bash',
    '        run: |',
    ...renderWorkflowChangedFilesScript(workflow.changedFiles),
    ...renderWorkflowCustomSteps(workflow.preSteps),
  ];

  for (const step of workflow.steps || []) {
    const command = gateEntrypoints[step.entrypointKey];
    if (!command) {
      throw new Error(`missing gate entrypoint: ${step.entrypointKey}`);
    }
    lines.push('');
    lines.push(`      - name: ${step.name}`);
    if (step.if) {
      lines.push(`        if: \${{ ${step.if} }}`);
    }
    lines.push(`        run: ${command}`);
  }

  lines.push('');
  return `${lines.join('\n')}\n`;
}

function renderGovernanceTargets(profile) {
  const rendered = [];

  for (const manifest of profile.editorHooks.manifests || []) {
    rendered.push({
      id: manifest.id,
      kind: 'editor-hook-manifest',
      targetPath: manifest.targetPath,
      content: renderEditorHookManifest(manifest),
    });
  }

  if (profile.gitHooks && profile.gitHooks.preCommit) {
    rendered.push({
      id: profile.gitHooks.preCommit.id || 'shared-pre-commit',
      kind: 'git-hook',
      targetPath: profile.gitHooks.preCommit.targetPath,
      content: renderPreCommitHook(profile.gitHooks.preCommit),
    });
  }

  for (const workflow of profile.ci.workflows || []) {
    rendered.push({
      id: workflow.id,
      kind: 'ci-workflow',
      targetPath: workflow.targetPath,
      content: renderWorkflow(workflow, profile.gateEntrypoints || {}),
    });
  }

  return rendered;
}

module.exports = {
  renderEditorHookManifest,
  renderGovernanceTargets,
  renderPreCommitHook,
  renderWorkflow,
};
