$ErrorActionPreference = 'Stop'

$repoRoot = (Get-Location).Path
$requiredPaths = @(
    'electron/agent-loop/runner.cjs',
    'electron/desktop-llm-provider.cjs',
    'electron/ailis-runtime-budget.cjs',
    'electron/ailis-provider-diagnostics.cjs',
    'tests/ailis-context-window-profile.test.mjs',
    'tests/desktop-llm-provider.test.mjs',
    'tests/ailis-provider-diagnostics.test.mjs'
)

foreach ($relativePath in $requiredPaths) {
    if (-not (Test-Path (Join-Path $repoRoot $relativePath))) {
        throw "请在 AILIS 仓库根目录运行。缺少文件：$relativePath"
    }
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $repoRoot ".ailis-backup-ollama-context-$stamp"
New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null

$script:contents = @{}
$script:lineEndings = @{}

foreach ($relativePath in $requiredPaths) {
    $fullPath = Join-Path $repoRoot $relativePath
    Copy-Item -LiteralPath $fullPath -Destination (Join-Path $backupRoot ($relativePath -replace '[/\\]', '__')) -Force
    $raw = [System.IO.File]::ReadAllText($fullPath)
    $script:lineEndings[$relativePath] = if ($raw.Contains("`r`n")) { "`r`n" } else { "`n" }
    $script:contents[$relativePath] = $raw.Replace("`r`n", "`n")
}

function Replace-Once {
    param(
        [Parameter(Mandatory=$true)][string]$RelativePath,
        [Parameter(Mandatory=$true)][string]$Old,
        [Parameter(Mandatory=$true)][string]$New
    )

    $source = $script:contents[$RelativePath]
    $count = 0
    $offset = 0
    while (($index = $source.IndexOf($Old, $offset, [System.StringComparison]::Ordinal)) -ge 0) {
        $count++
        $offset = $index + $Old.Length
    }
    if ($count -ne 1) {
        throw "安全中止：$RelativePath 中预期找到 1 个替换锚点，实际找到 $count 个。未写入任何源文件。备份目录：$backupRoot"
    }
    $script:contents[$RelativePath] = $source.Replace($Old, $New)
}

# 1) Preserve Ollama-specific context settings across settings normalization.
$old = @'
        'modelCapabilities', 'capabilities'
'@
$new = @'
        'modelCapabilities', 'capabilities',
        'ollamaContextWindowTokens', 'ollama_context_window_tokens', 'numCtx', 'num_ctx'
'@
Replace-Once 'electron/ailis-runtime-budget.cjs' $old $new

# 2) Give Ollama a provider-aware context window instead of the unrelated 512K fallback.
$old = @'
        capabilities.contextWindowTokens,
        capabilities.context_window_tokens,
        capabilities.context_window
    ]);
'@
$new = @'
        capabilities.contextWindowTokens,
        capabilities.context_window_tokens,
        capabilities.context_window,
        requestContext.ollamaContextWindowTokens,
        requestContext.ollama_context_window_tokens,
        requestContext.numCtx,
        requestContext.num_ctx,
        settings.ollamaContextWindowTokens,
        settings.ollama_context_window_tokens,
        settings.numCtx,
        settings.num_ctx
    ]);
'@
Replace-Once 'electron/agent-loop/runner.cjs' $old $new

$old = @'
    if (environmentValue > 0) {
        return bounded(environmentValue, 'environment_configuration');
    }
    const builtInProfile = resolveBuiltInContextBudgetProfile(settings, requestContext);
'@
$new = @'
    if (environmentValue > 0) {
        return bounded(environmentValue, 'environment_configuration');
    }
    const provider = normalizeText(settings.provider || requestContext.provider).toLowerCase();
    if (provider === 'ollama') {
        const ollamaEnvironmentValue = firstPositiveNumber([
            process.env.AILIS_OLLAMA_CONTEXT_WINDOW_TOKENS,
            process.env.OLLAMA_CONTEXT_LENGTH
        ]);
        if (ollamaEnvironmentValue > 0) {
            return bounded(ollamaEnvironmentValue, 'ollama_environment_configuration');
        }
        const modelName = normalizeText(
            requestContext.model || requestContext.modelId || requestContext.model_id ||
            settings.model || settings.modelId || settings.model_id
        );
        const modelContextHint = modelName.match(/(?:^|[-_:])(\d{1,4})k(?:$|[-_:])/i);
        const hintedTokens = modelContextHint ? Number(modelContextHint[1]) * 1024 : 0;
        if (hintedTokens > 0) {
            return bounded(hintedTokens, 'ollama_model_tag_hint');
        }
        // Ollama's documented default is 4096 unless the server/runtime is configured otherwise.
        return bounded(4096, 'ollama_default_num_ctx');
    }
    const builtInProfile = resolveBuiltInContextBudgetProfile(settings, requestContext);
'@
Replace-Once 'electron/agent-loop/runner.cjs' $old $new

$old = @'
function buildAgentContextBudgetConfig(settings = {}, requestContext = {}, tokenInfo = null) {
    // Checkpoint window values describe an old budget, not current model capabilities.
    const contextWindow = resolveModelContextWindowTokens(settings, requestContext);
    return {
'@
$new = @'
function buildAgentContextBudgetConfig(settings = {}, requestContext = {}, tokenInfo = null) {
    // Checkpoint window values describe an old budget, not current model capabilities.
    const contextWindow = resolveModelContextWindowTokens(settings, requestContext);
    const provider = normalizeText(settings.provider || requestContext.provider).toLowerCase();
    const defaultReservedOutputTokens = provider === 'ollama'
        ? Math.min(1024, Math.max(64, Math.floor(contextWindow.tokens * 0.125)))
        : 4096;
    return {
'@
Replace-Once 'electron/agent-loop/runner.cjs' $old $new

$old = @'
            settings.maxOutputTokens,
            settings.max_tokens
        ], 4096),
'@
$new = @'
            settings.maxOutputTokens,
            settings.max_tokens
        ], defaultReservedOutputTokens),
'@
Replace-Once 'electron/agent-loop/runner.cjs' $old $new

# 3) Keep the exact same window for the budget manager and the Ollama wire request.
$old = @'
            const contextBudgetConfig = buildAgentContextBudgetConfig(
                decisionSettings,
                requestContext,
                modelInputContextManager?.tokenInfo?.()
            );
            const turnContext = buildAilisTurnContext({
'@
$new = @'
            const contextBudgetConfig = buildAgentContextBudgetConfig(
                decisionSettings,
                requestContext,
                modelInputContextManager?.tokenInfo?.()
            );
            if (normalizeText(decisionSettings.provider).toLowerCase() === 'ollama') {
                // The provider adapter uses this exact value as options.num_ctx.
                decisionSettings.contextWindowTokens = contextBudgetConfig.inputLimitTokens;
            }
            if (process.env.AILIS_DEBUG_CONTEXT === '1' || process.env.AILIS_DEBUG_LLM === '1') {
                console.debug('[AILIS][context-budget]', {
                    runId,
                    sessionId,
                    iteration,
                    provider: decisionSettings.provider,
                    model: decisionSettings.model,
                    contextWindowTokens: contextBudgetConfig.inputLimitTokens,
                    contextWindowSource: contextBudgetConfig.contextWindowSource,
                    reservedOutputTokens: contextBudgetConfig.reservedOutputTokens,
                    effectiveInputLimitTokens: Math.max(
                        1,
                        contextBudgetConfig.inputLimitTokens - contextBudgetConfig.reservedOutputTokens
                    ),
                    softTokenLimit: contextBudgetConfig.softTokenLimit || null,
                    hardTokenLimit: contextBudgetConfig.hardTokenLimit || null,
                    stopTokenLimit: contextBudgetConfig.stopTokenLimit || null,
                    previousPromptTokens: modelInputContextManager?.tokenInfo?.()?.promptTokens ?? null
                });
            }
            const turnContext = buildAilisTurnContext({
'@
Replace-Once 'electron/agent-loop/runner.cjs' $old $new

$old = @'
            const promptBudget = buildPromptBudgetReport({
                instructions: directModelInputPrompt.instructions,
                input: directModelInputPrompt.input,
                tools: directModelInputPrompt.tools || directToolSpecs,
                tool_choice: directToolChoice,
                parallel_tool_calls: parallelToolCalls
            });
            this.gateway.emitGatewayEvent?.('agent.prompt_budget', {
'@
$new = @'
            const promptBudget = buildPromptBudgetReport({
                instructions: directModelInputPrompt.instructions,
                input: directModelInputPrompt.input,
                tools: directModelInputPrompt.tools || directToolSpecs,
                tool_choice: directToolChoice,
                parallel_tool_calls: parallelToolCalls
            });
            if (process.env.AILIS_DEBUG_CONTEXT === '1' || process.env.AILIS_DEBUG_LLM === '1') {
                const contextReport = directModelInputPrompt.contextPackage?.budgetReport || null;
                console.debug('[AILIS][prompt-budget]', {
                    runId,
                    sessionId,
                    iteration,
                    provider: decisionSettings.provider,
                    model: decisionSettings.model,
                    context: contextReport ? {
                        inputLimitTokens: contextReport.inputLimitTokens,
                        effectiveInputLimitTokens: contextReport.effectiveInputLimitTokens,
                        estimatedPromptTokens: contextReport.estimatedPromptTokens,
                        providerInputTokens: contextReport.providerInputTokens,
                        effectivePromptTokens: contextReport.effectivePromptTokens,
                        ratio: contextReport.ratio,
                        level: contextReport.level,
                        shouldCompact: contextReport.shouldCompact,
                        mustStopAndCheckpoint: contextReport.mustStopAndCheckpoint
                    } : null
                });
            }
            this.gateway.emitGatewayEvent?.('agent.prompt_budget', {
'@
Replace-Once 'electron/agent-loop/runner.cjs' $old $new

# 4) Send num_ctx to Ollama and print request metadata without dumping prompts.
$old = @'
function normalizeOllamaNumPredict(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) {
        return null;
    }
    return Math.max(1, Math.min(8192, Math.floor(numeric)));
}

async function callOllama(settings, payload, messages) {
'@
$new = @'
function normalizeOllamaNumPredict(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) {
        return null;
    }
    return Math.max(1, Math.min(8192, Math.floor(numeric)));
}

function normalizeOllamaNumCtx(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) {
        return null;
    }
    return Math.max(1, Math.min(1048576, Math.floor(numeric)));
}

async function callOllama(settings, payload, messages) {
'@
Replace-Once 'electron/desktop-llm-provider.cjs' $old $new

$old = @'
    if (numPredict) {
        body.options.num_predict = numPredict;
    }
    if (shouldRequestJson(payload)) {
        body.format = 'json';
    }

    const result = await fetchJsonWithTimeout(
'@
$new = @'
    if (numPredict) {
        body.options.num_predict = numPredict;
    }
    const numCtx = normalizeOllamaNumCtx(
        payload.numCtx ??
            payload.num_ctx ??
            payload.contextWindowTokens ??
            payload.context_window_tokens ??
            settings.ollamaContextWindowTokens ??
            settings.ollama_context_window_tokens ??
            settings.contextWindowTokens ??
            settings.context_window_tokens ??
            process.env.AILIS_OLLAMA_CONTEXT_WINDOW_TOKENS ??
            process.env.OLLAMA_CONTEXT_LENGTH
    );
    if (numCtx) {
        body.options.num_ctx = numCtx;
    }
    if (shouldRequestJson(payload)) {
        body.format = 'json';
    }

    const serializedBody = JSON.stringify(body);
    if (process.env.AILIS_DEBUG_LLM === '1' || process.env.AILIS_DEBUG_CONTEXT === '1') {
        console.debug('[AILIS][Ollama][request]', {
            model: settings.model,
            numCtx: body.options.num_ctx ?? null,
            numPredict: body.options.num_predict ?? null,
            messageCount: body.messages.length,
            requestBytes: Buffer.byteLength(serializedBody, 'utf8')
        });
    }

    const result = await fetchJsonWithTimeout(
'@
Replace-Once 'electron/desktop-llm-provider.cjs' $old $new

$old = @'
            method: 'POST',
            headers: buildJsonHeaders(),
            body: JSON.stringify(body)
        },
        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
'@
$new = @'
            method: 'POST',
            headers: buildJsonHeaders(),
            body: serializedBody
        },
        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
'@
Replace-Once 'electron/desktop-llm-provider.cjs' $old $new

$old = @'
        if (!response.ok) {
            const errorText = await readErrorBody(response);
            return {
                ok: false,
                status: response.status,
                error: errorText || `模型接口请求失败，状态码：${response.status}`,
                details: await trace.fail(null, 'http_error')
            };
        }
'@
$new = @'
        if (!response.ok) {
            const errorText = await readErrorBody(response);
            const debugEnabled = process.env.AILIS_DEBUG_LLM === '1' ||
                process.env.AILIS_DEBUG_CONTEXT === '1';
            const details = await trace.fail(null, 'http_error', '', {
                statusText: response.statusText || '',
                ...(debugEnabled ? { responseBodyPreview: errorText } : {})
            });
            if (debugEnabled) {
                console.debug('[AILIS][LLM][http-error]', details);
            }
            return {
                ok: false,
                status: response.status,
                error: errorText || `模型接口请求失败，状态码：${response.status}`,
                details
            };
        }
'@
Replace-Once 'electron/desktop-llm-provider.cjs' $old $new

# 5) Keep response-body diagnostics opt-in and redacted.
$old = @'
    for (const key of ['requestId', 'endpointKind', 'method', 'phase', 'event', 'abortSource',
        'name', 'code', 'causeCode', 'causeMessage', 'message', 'serverRequestId']) {
        if (typeof details[key] === 'string') out[key] = safeText(details[key], secrets);
    }
'@
$new = @'
    for (const key of ['requestId', 'endpointKind', 'method', 'phase', 'event', 'abortSource',
        'name', 'code', 'causeCode', 'causeMessage', 'message', 'serverRequestId']) {
        if (typeof details[key] === 'string') out[key] = safeText(details[key], secrets);
    }
    if (typeof details.statusText === 'string') {
        out.statusText = safeText(details.statusText, secrets, 120);
    }
    if (typeof details.responseBodyPreview === 'string') {
        out.responseBodyPreview = safeText(details.responseBodyPreview, secrets, 1200);
    }
'@
Replace-Once 'electron/ailis-provider-diagnostics.cjs' $old $new

$old = @'
        async fail(error, code, abortSource = '') {
'@
$new = @'
        async fail(error, code, abortSource = '', extra = {}) {
'@
Replace-Once 'electron/ailis-provider-diagnostics.cjs' $old $new

$old = @'
            return emit('failed', { code, abortSource, name: error?.name || 'HTTPError',
                message: causes[0]?.message || '', causeCode: causes[1]?.code || '',
                causeMessage: causes[1]?.message || '', causes });
'@
$new = @'
            return emit('failed', { code, abortSource, name: error?.name || 'HTTPError',
                message: causes[0]?.message || '', causeCode: causes[1]?.code || '',
                causeMessage: causes[1]?.message || '', causes, ...extra });
'@
Replace-Once 'electron/ailis-provider-diagnostics.cjs' $old $new

# 6) Add regression coverage for Ollama's local window and output reserve.
$old = @'
    'AILIS_LLM_AUTO_COMPACT_TOKEN_LIMIT', 'AILIS_AGENT_AUTO_COMPACT_TOKEN_LIMIT',
    'AILIS_LLM_EMERGENCY_CONTEXT_TOKEN_LIMIT', 'AILIS_AGENT_EMERGENCY_CONTEXT_TOKEN_LIMIT'
'@
$new = @'
    'AILIS_LLM_AUTO_COMPACT_TOKEN_LIMIT', 'AILIS_AGENT_AUTO_COMPACT_TOKEN_LIMIT',
    'AILIS_LLM_EMERGENCY_CONTEXT_TOKEN_LIMIT', 'AILIS_AGENT_EMERGENCY_CONTEXT_TOKEN_LIMIT',
    'AILIS_OLLAMA_CONTEXT_WINDOW_TOKENS', 'OLLAMA_CONTEXT_LENGTH'
'@
Replace-Once 'tests/ailis-context-window-profile.test.mjs' $old $new

$old = @'
test('window-only overrides scale all thresholds instead of retaining old Luna limits', () => {
'@
$new = @'
test('Ollama uses its own safe context window, tagged 8K hint and smaller output reserve', () => {
    const defaultConfig = buildAgentContextBudgetConfig({ provider: 'ollama', model: 'llama3.2' });
    assert.equal(defaultConfig.inputLimitTokens, 4096);
    assert.equal(defaultConfig.contextWindowSource, 'ollama_default_num_ctx');
    assert.equal(defaultConfig.reservedOutputTokens, 512);

    const taggedConfig = buildAgentContextBudgetConfig({ provider: 'ollama', model: 'qwen3.5:4b-8k' });
    assert.equal(taggedConfig.inputLimitTokens, 8192);
    assert.equal(taggedConfig.contextWindowSource, 'ollama_model_tag_hint');
    assert.equal(taggedConfig.reservedOutputTokens, 1024);

    process.env.AILIS_OLLAMA_CONTEXT_WINDOW_TOKENS = '16384';
    const environmentConfig = buildAgentContextBudgetConfig({ provider: 'ollama', model: 'qwen3.5:4b-8k' });
    assert.equal(environmentConfig.inputLimitTokens, 16384);
    assert.equal(environmentConfig.contextWindowSource, 'ollama_environment_configuration');

    const explicitConfig = buildAgentContextBudgetConfig({
        provider: 'ollama', model: 'qwen3.5:4b-8k', contextWindowTokens: 32768
    });
    assert.equal(explicitConfig.inputLimitTokens, 32768);
    assert.equal(explicitConfig.contextWindowSource, 'provider_or_model_configuration');
});

test('window-only overrides scale all thresholds instead of retaining old Luna limits', () => {
'@
Replace-Once 'tests/ailis-context-window-profile.test.mjs' $old $new

# 7) Assert the same 8K value is actually sent to Ollama's /api/chat request.
$old = @'
            provider: 'ollama',
            baseUrl: serverUrl,
            model: 'llama3.2',
            timeoutMs: 5000
'@
$new = @'
            provider: 'ollama',
            baseUrl: serverUrl,
            model: 'llama3.2',
            contextWindowTokens: 8192,
            timeoutMs: 5000
'@
Replace-Once 'tests/desktop-llm-provider.test.mjs' $old $new

$old = @'
        assert.equal(receivedRequest.body.options.temperature, 0.3);
    });
'@
$new = @'
        assert.equal(receivedRequest.body.options.temperature, 0.3);
        assert.equal(receivedRequest.body.options.num_ctx, 8192);
    });
'@
Replace-Once 'tests/desktop-llm-provider.test.mjs' $old $new

# 8) Verify HTTP response text appears in diagnostics only when explicit debug mode is enabled.
$old = @'
test('failure after headers distinguishes response-body read from connection setup', async t => {
'@
$new = @'
test('debug mode includes a bounded HTTP response preview in diagnostics', async t => {
    const events = [];
    const previousDebug = process.env.AILIS_DEBUG_LLM;
    process.env.AILIS_DEBUG_LLM = '1';
    t.after(() => {
        if (previousDebug === undefined) delete process.env.AILIS_DEBUG_LLM;
        else process.env.AILIS_DEBUG_LLM = previousDebug;
    });
    t.mock.method(console, 'debug', () => {});
    t.mock.method(globalThis, 'fetch', async () => new Response(
        JSON.stringify({ error: 'input length exceeds context window' }),
        { status: 400 }
    ));
    const result = await callDesktopLlmProvider({
        provider: 'ollama',
        baseUrl: 'http://127.0.0.1:11434',
        model: 'qwen3.5:4b-8k',
        timeoutMs: 5000
    }, eventsFor(events));
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    const failed = events.find(event => event.event === 'failed');
    assert.match(failed.responseBodyPreview, /input length exceeds context window/);
    assert.ok(failed.responseBodyPreview.length <= 1200);
});

test('failure after headers distinguishes response-body read from connection setup', async t => {
'@
Replace-Once 'tests/ailis-provider-diagnostics.test.mjs' $old $new

# Write only after every anchor has matched exactly once.
foreach ($relativePath in $requiredPaths) {
    $fullPath = Join-Path $repoRoot $relativePath
    $text = $script:contents[$relativePath]
    if ($script:lineEndings[$relativePath] -eq "`r`n") {
        $text = $text.Replace("`n", "`r`n")
    }
    [System.IO.File]::WriteAllText($fullPath, $text, [System.Text.UTF8Encoding]::new($false))
}

Write-Host ''
Write-Host 'AILIS Ollama context fix 已写入。' -ForegroundColor Green
Write-Host "原文件备份：$backupRoot"
Write-Host ''

Write-Host '正在运行定向回归测试...' -ForegroundColor Cyan
& node --test tests/ailis-context-window-profile.test.mjs tests/desktop-llm-provider.test.mjs tests/ailis-provider-diagnostics.test.mjs
$testExitCode = $LASTEXITCODE
if ($testExitCode -eq 0) {
    Write-Host '定向回归测试通过。' -ForegroundColor Green
}
if ($testExitCode -ne 0) {
    Write-Warning "定向回归测试失败，退出码：$testExitCode。请保留输出并检查备份目录。"
}

Write-Host ''
Write-Host '正在检查 diff...' -ForegroundColor Cyan
& git diff --check
$diffExitCode = $LASTEXITCODE
if ($diffExitCode -eq 0) {
    Write-Host 'git diff --check 通过。' -ForegroundColor Green
}
if ($diffExitCode -ne 0) {
    Write-Warning "git diff --check 失败，退出码：$diffExitCode。"
}
& git status --short

Write-Host ''
Write-Host '启动调试日志（在启动 AILIS 的同一个 PowerShell 窗口执行）：' -ForegroundColor Cyan
Write-Host "`$env:AILIS_DEBUG_CONTEXT='1'; `$env:AILIS_DEBUG_LLM='1'; npm run dev"
