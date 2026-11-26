#!/usr/bin/env node
'use strict';

// AILIS Ollama context-window patcher.
// This Node.js patcher replaces the previous PowerShell here-string patcher so
// that Windows PowerShell parsing is not involved in handling JavaScript text.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REQUIRED_PATHS = [
  'electron/agent-loop/runner.cjs',
  'electron/desktop-llm-provider.cjs',
  'electron/ailis-runtime-budget.cjs',
  'electron/ailis-provider-diagnostics.cjs',
  'tests/ailis-context-window-profile.test.mjs',
  'tests/desktop-llm-provider.test.mjs',
  'tests/ailis-provider-diagnostics.test.mjs'
];

const PATCHES = [
  {
    "path": "electron/ailis-runtime-budget.cjs",
    "old": "        'modelCapabilities', 'capabilities'",
    "new": "        'modelCapabilities', 'capabilities',\n        'ollamaContextWindowTokens', 'ollama_context_window_tokens', 'numCtx', 'num_ctx'"
  },
  {
    "path": "electron/agent-loop/runner.cjs",
    "old": "        capabilities.contextWindowTokens,\n        capabilities.context_window_tokens,\n        capabilities.context_window\n    ]);",
    "new": "        capabilities.contextWindowTokens,\n        capabilities.context_window_tokens,\n        capabilities.context_window,\n        requestContext.ollamaContextWindowTokens,\n        requestContext.ollama_context_window_tokens,\n        requestContext.numCtx,\n        requestContext.num_ctx,\n        settings.ollamaContextWindowTokens,\n        settings.ollama_context_window_tokens,\n        settings.numCtx,\n        settings.num_ctx\n    ]);"
  },
  {
    "path": "electron/agent-loop/runner.cjs",
    "old": "    if (environmentValue > 0) {\n        return bounded(environmentValue, 'environment_configuration');\n    }\n    const builtInProfile = resolveBuiltInContextBudgetProfile(settings, requestContext);",
    "new": "    if (environmentValue > 0) {\n        return bounded(environmentValue, 'environment_configuration');\n    }\n    const provider = normalizeText(settings.provider || requestContext.provider).toLowerCase();\n    if (provider === 'ollama') {\n        const ollamaEnvironmentValue = firstPositiveNumber([\n            process.env.AILIS_OLLAMA_CONTEXT_WINDOW_TOKENS,\n            process.env.OLLAMA_CONTEXT_LENGTH\n        ]);\n        if (ollamaEnvironmentValue > 0) {\n            return bounded(ollamaEnvironmentValue, 'ollama_environment_configuration');\n        }\n        const modelName = normalizeText(\n            requestContext.model || requestContext.modelId || requestContext.model_id ||\n            settings.model || settings.modelId || settings.model_id\n        );\n        const modelContextHint = modelName.match(/(?:^|[-_:])(\\d{1,4})k(?:$|[-_:])/i);\n        const hintedTokens = modelContextHint ? Number(modelContextHint[1]) * 1024 : 0;\n        if (hintedTokens > 0) {\n            return bounded(hintedTokens, 'ollama_model_tag_hint');\n        }\n        // Ollama's documented default is 4096 unless the server/runtime is configured otherwise.\n        return bounded(4096, 'ollama_default_num_ctx');\n    }\n    const builtInProfile = resolveBuiltInContextBudgetProfile(settings, requestContext);"
  },
  {
    "path": "electron/agent-loop/runner.cjs",
    "old": "function buildAgentContextBudgetConfig(settings = {}, requestContext = {}, tokenInfo = null) {\n    // Checkpoint window values describe an old budget, not current model capabilities.\n    const contextWindow = resolveModelContextWindowTokens(settings, requestContext);\n    return {",
    "new": "function buildAgentContextBudgetConfig(settings = {}, requestContext = {}, tokenInfo = null) {\n    // Checkpoint window values describe an old budget, not current model capabilities.\n    const contextWindow = resolveModelContextWindowTokens(settings, requestContext);\n    const provider = normalizeText(settings.provider || requestContext.provider).toLowerCase();\n    const defaultReservedOutputTokens = provider === 'ollama'\n        ? Math.min(1024, Math.max(64, Math.floor(contextWindow.tokens * 0.125)))\n        : 4096;\n    return {"
  },
  {
    "path": "electron/agent-loop/runner.cjs",
    "old": "            settings.maxOutputTokens,\n            settings.max_tokens\n        ], 4096),",
    "new": "            settings.maxOutputTokens,\n            settings.max_tokens\n        ], defaultReservedOutputTokens),"
  },
  {
    "path": "electron/agent-loop/runner.cjs",
    "old": "            const contextBudgetConfig = buildAgentContextBudgetConfig(\n                decisionSettings,\n                requestContext,\n                modelInputContextManager?.tokenInfo?.()\n            );\n            const turnContext = buildAilisTurnContext({",
    "new": "            const contextBudgetConfig = buildAgentContextBudgetConfig(\n                decisionSettings,\n                requestContext,\n                modelInputContextManager?.tokenInfo?.()\n            );\n            if (normalizeText(decisionSettings.provider).toLowerCase() === 'ollama') {\n                // The provider adapter uses this exact value as options.num_ctx.\n                decisionSettings.contextWindowTokens = contextBudgetConfig.inputLimitTokens;\n            }\n            if (process.env.AILIS_DEBUG_CONTEXT === '1' || process.env.AILIS_DEBUG_LLM === '1') {\n                console.debug('[AILIS][context-budget]', {\n                    runId,\n                    sessionId,\n                    iteration,\n                    provider: decisionSettings.provider,\n                    model: decisionSettings.model,\n                    contextWindowTokens: contextBudgetConfig.inputLimitTokens,\n                    contextWindowSource: contextBudgetConfig.contextWindowSource,\n                    reservedOutputTokens: contextBudgetConfig.reservedOutputTokens,\n                    effectiveInputLimitTokens: Math.max(\n                        1,\n                        contextBudgetConfig.inputLimitTokens - contextBudgetConfig.reservedOutputTokens\n                    ),\n                    softTokenLimit: contextBudgetConfig.softTokenLimit || null,\n                    hardTokenLimit: contextBudgetConfig.hardTokenLimit || null,\n                    stopTokenLimit: contextBudgetConfig.stopTokenLimit || null,\n                    previousPromptTokens: modelInputContextManager?.tokenInfo?.()?.promptTokens ?? null\n                });\n            }\n            const turnContext = buildAilisTurnContext({"
  },
  {
    "path": "electron/agent-loop/runner.cjs",
    "old": "            const promptBudget = buildPromptBudgetReport({\n                instructions: directModelInputPrompt.instructions,\n                input: directModelInputPrompt.input,\n                tools: directModelInputPrompt.tools || directToolSpecs,\n                tool_choice: directToolChoice,\n                parallel_tool_calls: parallelToolCalls\n            });\n            this.gateway.emitGatewayEvent?.('agent.prompt_budget', {",
    "new": "            const promptBudget = buildPromptBudgetReport({\n                instructions: directModelInputPrompt.instructions,\n                input: directModelInputPrompt.input,\n                tools: directModelInputPrompt.tools || directToolSpecs,\n                tool_choice: directToolChoice,\n                parallel_tool_calls: parallelToolCalls\n            });\n            if (process.env.AILIS_DEBUG_CONTEXT === '1' || process.env.AILIS_DEBUG_LLM === '1') {\n                const contextReport = directModelInputPrompt.contextPackage?.budgetReport || null;\n                console.debug('[AILIS][prompt-budget]', {\n                    runId,\n                    sessionId,\n                    iteration,\n                    provider: decisionSettings.provider,\n                    model: decisionSettings.model,\n                    context: contextReport ? {\n                        inputLimitTokens: contextReport.inputLimitTokens,\n                        effectiveInputLimitTokens: contextReport.effectiveInputLimitTokens,\n                        estimatedPromptTokens: contextReport.estimatedPromptTokens,\n                        providerInputTokens: contextReport.providerInputTokens,\n                        effectivePromptTokens: contextReport.effectivePromptTokens,\n                        ratio: contextReport.ratio,\n                        level: contextReport.level,\n                        shouldCompact: contextReport.shouldCompact,\n                        mustStopAndCheckpoint: contextReport.mustStopAndCheckpoint\n                    } : null\n                });\n            }\n            this.gateway.emitGatewayEvent?.('agent.prompt_budget', {"
  },
  {
    "path": "electron/desktop-llm-provider.cjs",
    "old": "function normalizeOllamaNumPredict(value) {\n    const numeric = Number(value);\n    if (!Number.isFinite(numeric) || numeric <= 0) {\n        return null;\n    }\n    return Math.max(1, Math.min(8192, Math.floor(numeric)));\n}\n\nasync function callOllama(settings, payload, messages) {",
    "new": "function normalizeOllamaNumPredict(value) {\n    const numeric = Number(value);\n    if (!Number.isFinite(numeric) || numeric <= 0) {\n        return null;\n    }\n    return Math.max(1, Math.min(8192, Math.floor(numeric)));\n}\n\nfunction normalizeOllamaNumCtx(value) {\n    const numeric = Number(value);\n    if (!Number.isFinite(numeric) || numeric <= 0) {\n        return null;\n    }\n    return Math.max(1, Math.min(1048576, Math.floor(numeric)));\n}\n\nasync function callOllama(settings, payload, messages) {"
  },
  {
    "path": "electron/desktop-llm-provider.cjs",
    "old": "    if (numPredict) {\n        body.options.num_predict = numPredict;\n    }\n    if (shouldRequestJson(payload)) {\n        body.format = 'json';\n    }\n\n    const result = await fetchJsonWithTimeout(",
    "new": "    if (numPredict) {\n        body.options.num_predict = numPredict;\n    }\n    const numCtx = normalizeOllamaNumCtx(\n        payload.numCtx ??\n            payload.num_ctx ??\n            payload.contextWindowTokens ??\n            payload.context_window_tokens ??\n            settings.ollamaContextWindowTokens ??\n            settings.ollama_context_window_tokens ??\n            settings.contextWindowTokens ??\n            settings.context_window_tokens ??\n            process.env.AILIS_OLLAMA_CONTEXT_WINDOW_TOKENS ??\n            process.env.OLLAMA_CONTEXT_LENGTH\n    );\n    if (numCtx) {\n        body.options.num_ctx = numCtx;\n    }\n    if (shouldRequestJson(payload)) {\n        body.format = 'json';\n    }\n\n    const serializedBody = JSON.stringify(body);\n    if (process.env.AILIS_DEBUG_LLM === '1' || process.env.AILIS_DEBUG_CONTEXT === '1') {\n        console.debug('[AILIS][Ollama][request]', {\n            model: settings.model,\n            numCtx: body.options.num_ctx ?? null,\n            numPredict: body.options.num_predict ?? null,\n            messageCount: body.messages.length,\n            requestBytes: Buffer.byteLength(serializedBody, 'utf8')\n        });\n    }\n\n    const result = await fetchJsonWithTimeout("
  },
  {
    "path": "electron/desktop-llm-provider.cjs",
    "old": "            method: 'POST',\n            headers: buildJsonHeaders(),\n            body: JSON.stringify(body)\n        },\n        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),",
    "new": "            method: 'POST',\n            headers: buildJsonHeaders(),\n            body: serializedBody\n        },\n        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),"
  },
  {
    "path": "electron/desktop-llm-provider.cjs",
    "old": "        if (!response.ok) {\n            const errorText = await readErrorBody(response);\n            return {\n                ok: false,\n                status: response.status,\n                error: errorText || `模型接口请求失败，状态码：${response.status}`,\n                details: await trace.fail(null, 'http_error')\n            };\n        }\n        const data = await response.json();",
    "new": "        if (!response.ok) {\n            const errorText = await readErrorBody(response);\n            const debugEnabled = process.env.AILIS_DEBUG_LLM === '1' ||\n                process.env.AILIS_DEBUG_CONTEXT === '1';\n            const details = await trace.fail(null, 'http_error', '', {\n                statusText: response.statusText || '',\n                ...(debugEnabled ? { responseBodyPreview: errorText } : {})\n            });\n            if (debugEnabled) {\n                console.debug('[AILIS][LLM][http-error]', details);\n            }\n            return {\n                ok: false,\n                status: response.status,\n                error: errorText || `模型接口请求失败，状态码：${response.status}`,\n                details\n            };\n        }\n        const data = await response.json();"
  },
  {
    "path": "electron/ailis-provider-diagnostics.cjs",
    "old": "    for (const key of ['requestId', 'endpointKind', 'method', 'phase', 'event', 'abortSource',\n        'name', 'code', 'causeCode', 'causeMessage', 'message', 'serverRequestId']) {\n        if (typeof details[key] === 'string') out[key] = safeText(details[key], secrets);\n    }",
    "new": "    for (const key of ['requestId', 'endpointKind', 'method', 'phase', 'event', 'abortSource',\n        'name', 'code', 'causeCode', 'causeMessage', 'message', 'serverRequestId']) {\n        if (typeof details[key] === 'string') out[key] = safeText(details[key], secrets);\n    }\n    if (typeof details.statusText === 'string') {\n        out.statusText = safeText(details.statusText, secrets, 120);\n    }\n    if (typeof details.responseBodyPreview === 'string') {\n        out.responseBodyPreview = safeText(details.responseBodyPreview, secrets, 1200);\n    }"
  },
  {
    "path": "electron/ailis-provider-diagnostics.cjs",
    "old": "        async fail(error, code, abortSource = '') {",
    "new": "        async fail(error, code, abortSource = '', extra = {}) {"
  },
  {
    "path": "electron/ailis-provider-diagnostics.cjs",
    "old": "            return emit('failed', { code, abortSource, name: error?.name || 'HTTPError',\n                message: causes[0]?.message || '', causeCode: causes[1]?.code || '',\n                causeMessage: causes[1]?.message || '', causes });",
    "new": "            return emit('failed', { code, abortSource, name: error?.name || 'HTTPError',\n                message: causes[0]?.message || '', causeCode: causes[1]?.code || '',\n                causeMessage: causes[1]?.message || '', causes, ...extra });"
  },
  {
    "path": "tests/ailis-context-window-profile.test.mjs",
    "old": "    'AILIS_LLM_AUTO_COMPACT_TOKEN_LIMIT', 'AILIS_AGENT_AUTO_COMPACT_TOKEN_LIMIT',\n    'AILIS_LLM_EMERGENCY_CONTEXT_TOKEN_LIMIT', 'AILIS_AGENT_EMERGENCY_CONTEXT_TOKEN_LIMIT'",
    "new": "    'AILIS_LLM_AUTO_COMPACT_TOKEN_LIMIT', 'AILIS_AGENT_AUTO_COMPACT_TOKEN_LIMIT',\n    'AILIS_LLM_EMERGENCY_CONTEXT_TOKEN_LIMIT', 'AILIS_AGENT_EMERGENCY_CONTEXT_TOKEN_LIMIT',\n    'AILIS_OLLAMA_CONTEXT_WINDOW_TOKENS', 'OLLAMA_CONTEXT_LENGTH'"
  },
  {
    "path": "tests/ailis-context-window-profile.test.mjs",
    "old": "test('window-only overrides scale all thresholds instead of retaining old Luna limits', () => {",
    "new": "test('Ollama uses its own safe context window, tagged 8K hint and smaller output reserve', () => {\n    const defaultConfig = buildAgentContextBudgetConfig({ provider: 'ollama', model: 'llama3.2' });\n    assert.equal(defaultConfig.inputLimitTokens, 4096);\n    assert.equal(defaultConfig.contextWindowSource, 'ollama_default_num_ctx');\n    assert.equal(defaultConfig.reservedOutputTokens, 512);\n\n    const taggedConfig = buildAgentContextBudgetConfig({ provider: 'ollama', model: 'qwen3.5:4b-8k' });\n    assert.equal(taggedConfig.inputLimitTokens, 8192);\n    assert.equal(taggedConfig.contextWindowSource, 'ollama_model_tag_hint');\n    assert.equal(taggedConfig.reservedOutputTokens, 1024);\n\n    process.env.AILIS_OLLAMA_CONTEXT_WINDOW_TOKENS = '16384';\n    const environmentConfig = buildAgentContextBudgetConfig({ provider: 'ollama', model: 'qwen3.5:4b-8k' });\n    assert.equal(environmentConfig.inputLimitTokens, 16384);\n    assert.equal(environmentConfig.contextWindowSource, 'ollama_environment_configuration');\n\n    const explicitConfig = buildAgentContextBudgetConfig({\n        provider: 'ollama', model: 'qwen3.5:4b-8k', contextWindowTokens: 32768\n    });\n    assert.equal(explicitConfig.inputLimitTokens, 32768);\n    assert.equal(explicitConfig.contextWindowSource, 'provider_or_model_configuration');\n});\n\ntest('window-only overrides scale all thresholds instead of retaining old Luna limits', () => {"
  },
  {
    "path": "tests/desktop-llm-provider.test.mjs",
    "old": "            provider: 'ollama',\n            baseUrl: serverUrl,\n            model: 'llama3.2',\n            timeoutMs: 5000",
    "new": "            provider: 'ollama',\n            baseUrl: serverUrl,\n            model: 'llama3.2',\n            contextWindowTokens: 8192,\n            timeoutMs: 5000"
  },
  {
    "path": "tests/desktop-llm-provider.test.mjs",
    "old": "        assert.equal(receivedRequest.body.options.temperature, 0.3);\n    });",
    "new": "        assert.equal(receivedRequest.body.options.temperature, 0.3);\n        assert.equal(receivedRequest.body.options.num_ctx, 8192);\n    });"
  },
  {
    "path": "tests/ailis-provider-diagnostics.test.mjs",
    "old": "test('failure after headers distinguishes response-body read from connection setup', async t => {",
    "new": "test('debug mode includes a bounded HTTP response preview in diagnostics', async t => {\n    const events = [];\n    const previousDebug = process.env.AILIS_DEBUG_LLM;\n    process.env.AILIS_DEBUG_LLM = '1';\n    t.after(() => {\n        if (previousDebug === undefined) delete process.env.AILIS_DEBUG_LLM;\n        else process.env.AILIS_DEBUG_LLM = previousDebug;\n    });\n    t.mock.method(console, 'debug', () => {});\n    t.mock.method(globalThis, 'fetch', async () => new Response(\n        JSON.stringify({ error: 'input length exceeds context window' }),\n        { status: 400 }\n    ));\n    const result = await callDesktopLlmProvider({\n        provider: 'ollama',\n        baseUrl: 'http://127.0.0.1:11434',\n        model: 'qwen3.5:4b-8k',\n        timeoutMs: 5000\n    }, eventsFor(events));\n    assert.equal(result.ok, false);\n    assert.equal(result.status, 400);\n    const failed = events.find(event => event.event === 'failed');\n    assert.match(failed.responseBodyPreview, /input length exceeds context window/);\n    assert.ok(failed.responseBodyPreview.length <= 1200);\n});\n\ntest('failure after headers distinguishes response-body read from connection setup', async t => {"
  }
];;
const repoRoot = process.cwd();

function fail(message) {
  console.error(`\n[AILIS patch] ERROR: ${message}`);
  process.exitCode = 1;
}

function run(command, args, label) {
  console.log(`\n[AILIS patch] ${label}`);
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    stdio: 'inherit',
    windowsHide: true
  });
  if (result.error) {
    console.error(`[AILIS patch] Could not start ${command}: ${result.error.message}`);
    return 1;
  }
  return Number.isInteger(result.status) ? result.status : 1;
}

if (!fs.existsSync(path.join(repoRoot, 'package.json')) ||
    !fs.existsSync(path.join(repoRoot, '.git'))) {
  fail('请在 AILIS 仓库根目录运行（需要 package.json 和 .git）。');
  process.exit(1);
}

for (const relativePath of REQUIRED_PATHS) {
  if (!fs.existsSync(path.join(repoRoot, relativePath))) {
    fail(`缺少必要文件：${relativePath}`);
    process.exit(1);
  }
}

// Read and stage every file in memory. No source files are changed until all
// 19 replacement anchors have matched exactly once.
const originals = new Map();
const staged = new Map();
const lineEndings = new Map();
const hasBom = new Map();

for (const relativePath of REQUIRED_PATHS) {
  const raw = fs.readFileSync(path.join(repoRoot, relativePath));
  const decoded = raw.toString('utf8');
  const bom = decoded.charCodeAt(0) === 0xFEFF;
  const withoutBom = bom ? decoded.slice(1) : decoded;
  originals.set(relativePath, raw);
  hasBom.set(relativePath, bom);
  lineEndings.set(relativePath, withoutBom.includes('\r\n') ? '\r\n' : '\n');
  staged.set(relativePath, withoutBom.replace(/\r\n/g, '\n'));
}

for (let i = 0; i < PATCHES.length; i += 1) {
  const patch = PATCHES[i];
  let source = staged.get(patch.path);
  if (typeof source !== 'string') {
    fail(`补丁 ${i + 1} 指向未加载文件：${patch.path}`);
    process.exit(1);
  }
  let count = 0;
  let offset = 0;
  while (true) {
    const found = source.indexOf(patch.old, offset);
    if (found < 0) break;
    count += 1;
    offset = found + patch.old.length;
  }
  if (count !== 1) {
    fail(`安全中止：${patch.path} 的第 ${i + 1}/ ${PATCHES.length} 个锚点预期出现 1 次，实际出现 ${count} 次。没有修改任何源码文件。\n请把这条错误完整发给我。`);
    process.exit(1);
  }
  staged.set(patch.path, source.replace(patch.old, patch.new));
}

console.log(`[AILIS patch] ${PATCHES.length} 个替换锚点全部唯一匹配。`);
console.log('[AILIS patch] 源码尚未写入；开始建立原文件备份。');

const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
let backupRoot = path.join(repoRoot, `.ailis-backup-ollama-context-${stamp}`);
let suffix = 1;
while (fs.existsSync(backupRoot)) {
  backupRoot = path.join(repoRoot, `.ailis-backup-ollama-context-${stamp}-${suffix}`);
  suffix += 1;
}
fs.mkdirSync(backupRoot, { recursive: false });

for (const relativePath of REQUIRED_PATHS) {
  const backupName = relativePath.replace(/[\\/]/g, '__');
  fs.copyFileSync(path.join(repoRoot, relativePath), path.join(backupRoot, backupName));
}

const changedPaths = [...new Set(PATCHES.map(patch => patch.path))];
try {
  for (const relativePath of changedPaths) {
    let output = staged.get(relativePath);
    if (lineEndings.get(relativePath) === '\r\n') {
      output = output.replace(/\n/g, '\r\n');
    }
    if (hasBom.get(relativePath)) output = `\uFEFF${output}`;
    fs.writeFileSync(path.join(repoRoot, relativePath), output, 'utf8');
  }
} catch (error) {
  console.error(`[AILIS patch] 写入中断：${error.message}`);
  console.error('[AILIS patch] 正在从内存中的原始副本恢复所有目标文件...');
  for (const relativePath of changedPaths) {
    try {
      fs.writeFileSync(path.join(repoRoot, relativePath), originals.get(relativePath));
    } catch (restoreError) {
      console.error(`[AILIS patch] 严重：恢复 ${relativePath} 失败：${restoreError.message}`);
    }
  }
  fail(`写入失败，已尝试恢复。备份目录：${backupRoot}`);
  process.exit(1);
}

console.log('\n[AILIS patch] 补丁已写入。');
console.log(`[AILIS patch] 原文件备份：${backupRoot}`);

const testExitCode = run(process.execPath, [
  '--test',
  'tests/ailis-context-window-profile.test.mjs',
  'tests/desktop-llm-provider.test.mjs',
  'tests/ailis-provider-diagnostics.test.mjs'
], '运行定向回归测试');
if (testExitCode === 0) {
  console.log('[AILIS patch] 定向回归测试通过。');
} else {
  console.error(`[AILIS patch] 定向回归测试失败，退出码：${testExitCode}。保留修改和备份，先检查测试输出。`);
}

const diffExitCode = run('git', ['diff', '--check'], '检查 diff');
if (diffExitCode === 0) console.log('[AILIS patch] git diff --check 通过。');
else console.error(`[AILIS patch] git diff --check 失败，退出码：${diffExitCode}。`);

run('git', ['status', '--short'], '查看工作区状态');
console.log('\n调试启动命令（在启动 AILIS 的 PowerShell 窗口执行）：');
console.log("$env:AILIS_DEBUG_CONTEXT='1'; $env:AILIS_DEBUG_LLM='1'; npm run dev");

if (testExitCode !== 0 || diffExitCode !== 0) process.exitCode = 1;
