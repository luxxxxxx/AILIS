const { withProviderDiagnostics, createProviderRequestTrace } = require('./ailis-provider-diagnostics.cjs');
const AILIS_CLOUD_PROVIDER = 'ailis-cloud';
const OPENAI_COMPATIBLE_PROVIDER = 'openai-compatible';
const DEFAULT_PROVIDER = OPENAI_COMPATIBLE_PROVIDER;
const DOUBAO_PROVIDER = 'doubao';
const DEEPSEEK_PROVIDER = 'deepseek';
const QWEN_PROVIDER = 'qwen';
const KIMI_PROVIDER = 'kimi';
const ZHIPU_PROVIDER = 'zhipu';
const OPENROUTER_PROVIDER = 'openrouter';
const OPENAI_RESPONSES_PROVIDER = 'openai-responses';
const ANTHROPIC_PROVIDER = 'anthropic';
const GEMINI_PROVIDER = 'gemini';
const VLLM_PROVIDER = 'vllm';
const OLLAMA_PROVIDER = 'ollama';
const PORTABLE_COMPACTION_MODE = 'portable';
const NATIVE_COMPACTION_MODE = 'native';
const PORTABLE_COMPACTION_TAG = 'ailis_semantic_task_memory';
const OLLAMA_PORTABLE_COMPACTION_MAX_INPUT_BYTES = 11520;
const PORTABLE_COMPACTION_REQUEST = [
    '<ailis_semantic_compaction_request>',
    'Return only the continuation-memory wrapper below using concise Markdown headings. The latest user request is retained separately.',
    `<${PORTABLE_COMPACTION_TAG}>`,
    '## Objective',
    '## User constraints and corrections',
    '## Current state',
    '## Completed work and evidence',
    '## Important artifacts and facts',
    '## Failed attempts and lessons',
    '## Remaining work',
    '## Exact continuation point',
    `</${PORTABLE_COMPACTION_TAG}>`,
    '</ailis_semantic_compaction_request>'
].join('\n');
const {
    CODEX_MODEL_BRIDGE_PROVIDER,
    DEFAULT_CODEX_MODEL,
    callCodexModelBridge,
    compactCodexModelBridge
} = require('./codex-model-bridge.cjs');
const {
    responseItemsToChatMessages
} = require('./ailis-model-input-builder.cjs');
const {
    callIdOf,
    responseItemsToWireItems
} = require('./ailis-response-model.cjs');
const {
    OLLAMA_PORTABLE_COMPACTION_INSTRUCTIONS
} = require('./ailis-ollama-instructions.cjs');
const {
    contextSourceMetadataOf,
    contextSourceOf
} = require('./ailis-context-sources.cjs');

const OPENAI_COMPATIBLE_CHAT_PROVIDERS = Object.freeze([
    AILIS_CLOUD_PROVIDER,
    OPENAI_COMPATIBLE_PROVIDER,
    DOUBAO_PROVIDER,
    DEEPSEEK_PROVIDER,
    QWEN_PROVIDER,
    KIMI_PROVIDER,
    ZHIPU_PROVIDER,
    OPENROUTER_PROVIDER,
    VLLM_PROVIDER
]);

const PROVIDER_OPTIONS = Object.freeze([
    AILIS_CLOUD_PROVIDER,
    OPENAI_COMPATIBLE_PROVIDER,
    DOUBAO_PROVIDER,
    DEEPSEEK_PROVIDER,
    QWEN_PROVIDER,
    KIMI_PROVIDER,
    ZHIPU_PROVIDER,
    OPENROUTER_PROVIDER,
    OPENAI_RESPONSES_PROVIDER,
    ANTHROPIC_PROVIDER,
    GEMINI_PROVIDER,
    CODEX_MODEL_BRIDGE_PROVIDER,
    VLLM_PROVIDER,
    OLLAMA_PROVIDER
]);

const DEFAULT_PROVIDER_BASE_URLS = Object.freeze({
    [AILIS_CLOUD_PROVIDER]: 'https://150.109.13.189/api/llm/v1',
    [OPENAI_COMPATIBLE_PROVIDER]: 'https://ark.cn-beijing.volces.com/api/v3',
    [DOUBAO_PROVIDER]: 'https://ark.cn-beijing.volces.com/api/v3',
    [DEEPSEEK_PROVIDER]: 'https://api.deepseek.com',
    [QWEN_PROVIDER]: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    [KIMI_PROVIDER]: 'https://api.moonshot.cn/v1',
    [ZHIPU_PROVIDER]: 'https://open.bigmodel.cn/api/paas/v4',
    [OPENROUTER_PROVIDER]: 'https://openrouter.ai/api/v1',
    [OPENAI_RESPONSES_PROVIDER]: 'https://api.openai.com/v1',
    [ANTHROPIC_PROVIDER]: 'https://api.anthropic.com',
    [GEMINI_PROVIDER]: 'https://generativelanguage.googleapis.com/v1beta',
    [CODEX_MODEL_BRIDGE_PROVIDER]: 'codex://chatgpt-oauth',
    [VLLM_PROVIDER]: 'http://127.0.0.1:8000/v1',
    [OLLAMA_PROVIDER]: 'http://127.0.0.1:11434'
});

const DEFAULT_PROVIDER_MODELS = Object.freeze({
    [AILIS_CLOUD_PROVIDER]: 'ailis-cloud',
    [OPENAI_COMPATIBLE_PROVIDER]: 'doubao-seed-2-0-mini-260215',
    [DOUBAO_PROVIDER]: 'doubao-seed-2-0-mini-260215',
    [DEEPSEEK_PROVIDER]: 'deepseek-v4-flash',
    [QWEN_PROVIDER]: 'qwen-turbo',
    [KIMI_PROVIDER]: 'moonshot-v1-8k',
    [ZHIPU_PROVIDER]: 'glm-4-flash',
    [OPENROUTER_PROVIDER]: 'openai/gpt-4.1-mini',
    [OPENAI_RESPONSES_PROVIDER]: 'gpt-4.1-mini',
    [ANTHROPIC_PROVIDER]: 'claude-3-5-haiku-latest',
    [GEMINI_PROVIDER]: 'gemini-2.0-flash',
    [CODEX_MODEL_BRIDGE_PROVIDER]: DEFAULT_CODEX_MODEL,
    [VLLM_PROVIDER]: 'Qwen/Qwen2.5-7B-Instruct',
    [OLLAMA_PROVIDER]: 'qwen2.5:1.5b'
});

function createOpenAiCompatibleProviderCapabilities(provider, label, notes) {
    return Object.freeze({
        provider,
        label,
        transport: 'chat-completions',
        chat: true,
        nativeToolCalling: true,
        nativeToolCallingDefault: false,
        jsonMode: true,
        jsonSchema: true,
        vision: 'model-dependent',
        longContext: 'model-dependent',
        lowLatency: 'model-dependent',
        notes
    });
}

const PROVIDER_CAPABILITY_TABLE = Object.freeze({
    [AILIS_CLOUD_PROVIDER]: Object.freeze({
        provider: AILIS_CLOUD_PROVIDER,
        label: 'AILIS Cloud managed relay',
        transport: 'ailis-cloud-chat-completions',
        chat: true,
        nativeToolCalling: true,
        nativeToolCallingDefault: true,
        jsonMode: true,
        jsonSchema: true,
        vision: 'model-dependent',
        longContext: 'model-dependent',
        lowLatency: 'model-dependent',
        notes: 'AILIS 托管中转：本地保留 Persona、TaskAgent、记忆和工具执行，仅由服务器代管模型凭据与推理请求。'
    }),
    [OPENAI_COMPATIBLE_PROVIDER]: createOpenAiCompatibleProviderCapabilities(
        OPENAI_COMPATIBLE_PROVIDER,
        'OpenAI-compatible Chat Completions',
        '兼容接口差异很大，tool_call/json_schema/vision 需要通过 health check 实测。'
    ),
    [DOUBAO_PROVIDER]: createOpenAiCompatibleProviderCapabilities(
        DOUBAO_PROVIDER,
        'Doubao / Volcengine Ark OpenAI-compatible',
        '豆包兼容 Chat Completions，Key 与其他兼容服务商分开保存。'
    ),
    [DEEPSEEK_PROVIDER]: createOpenAiCompatibleProviderCapabilities(
        DEEPSEEK_PROVIDER,
        'DeepSeek OpenAI-compatible',
        'DeepSeek 使用 OpenAI-compatible Chat Completions，Key 单独保存到 DeepSeek。'
    ),
    [QWEN_PROVIDER]: createOpenAiCompatibleProviderCapabilities(
        QWEN_PROVIDER,
        'DashScope OpenAI-compatible',
        '通义千问兼容 Chat Completions，Key 单独保存到 DashScope。'
    ),
    [KIMI_PROVIDER]: createOpenAiCompatibleProviderCapabilities(
        KIMI_PROVIDER,
        'Kimi / Moonshot OpenAI-compatible',
        'Kimi 兼容 Chat Completions，Key 单独保存到 Kimi。'
    ),
    [ZHIPU_PROVIDER]: createOpenAiCompatibleProviderCapabilities(
        ZHIPU_PROVIDER,
        'Zhipu GLM OpenAI-compatible',
        '智谱 GLM 兼容 Chat Completions，Key 单独保存到智谱。'
    ),
    [OPENROUTER_PROVIDER]: createOpenAiCompatibleProviderCapabilities(
        OPENROUTER_PROVIDER,
        'OpenRouter OpenAI-compatible',
        'OpenRouter 兼容 Chat Completions，Key 单独保存到 OpenRouter。'
    ),
    [OPENAI_RESPONSES_PROVIDER]: Object.freeze({
        provider: OPENAI_RESPONSES_PROVIDER,
        label: 'OpenAI Responses API',
        transport: 'responses',
        chat: true,
        nativeToolCalling: true,
        nativeToolCallingDefault: true,
        jsonMode: true,
        jsonSchema: true,
        vision: true,
        longContext: true,
        lowLatency: 'model-dependent',
        notes: 'OpenAI 原生 Responses 路线，优先用于 OpenAI 第一方模型。'
    }),
    [ANTHROPIC_PROVIDER]: Object.freeze({
        provider: ANTHROPIC_PROVIDER,
        label: 'Anthropic Messages API',
        transport: 'anthropic-messages',
        chat: true,
        nativeToolCalling: true,
        nativeToolCallingDefault: true,
        jsonMode: false,
        jsonSchema: false,
        vision: true,
        longContext: true,
        lowLatency: 'model-dependent',
        notes: 'Claude 没有通用 response_format；结构化输出优先走 tool use，JSON fallback 走提示约束。'
    }),
    [GEMINI_PROVIDER]: Object.freeze({
        provider: GEMINI_PROVIDER,
        label: 'Gemini GenerateContent API',
        transport: 'gemini-generate-content',
        chat: true,
        nativeToolCalling: true,
        nativeToolCallingDefault: true,
        jsonMode: true,
        jsonSchema: true,
        vision: true,
        longContext: true,
        lowLatency: 'model-dependent',
        notes: 'Gemini 原生支持 function calling 和 responseMimeType=application/json。'
    }),
    [CODEX_MODEL_BRIDGE_PROVIDER]: Object.freeze({
        provider: CODEX_MODEL_BRIDGE_PROVIDER,
        label: 'Codex subscription model bridge',
        transport: 'codex-responses-native',
        chat: true,
        nativeToolCalling: true,
        nativeToolCallingDefault: true,
        jsonMode: false,
        jsonSchema: false,
        vision: true,
        longContext: true,
        lowLatency: false,
        notes: '评测专用：使用 ChatGPT OAuth 调用原生 Responses function tools；AILIS 保留上下文、工具执行、重试、证据和终局所有权。'
    }),
    [VLLM_PROVIDER]: Object.freeze({
        provider: VLLM_PROVIDER,
        label: 'vLLM OpenAI-compatible Local Server',
        transport: 'chat-completions',
        chat: true,
        nativeToolCalling: false,
        nativeToolCallingDefault: false,
        jsonMode: true,
        jsonSchema: false,
        vision: 'model-dependent',
        longContext: 'model-dependent',
        lowLatency: 'model-dependent',
        notes: '本地 vLLM 使用 OpenAI-compatible /v1/chat/completions；API Key 可留空。工具调用能力取决于模型和 chat template，默认不强测。'
    }),
    [OLLAMA_PROVIDER]: Object.freeze({
        provider: OLLAMA_PROVIDER,
        label: 'Ollama Local Chat API',
        transport: 'ollama-api-chat',
        chat: true,
        nativeToolCalling: false,
        nativeToolCallingDefault: false,
        jsonMode: true,
        jsonSchema: false,
        vision: 'model-dependent',
        longContext: 'model-dependent',
        lowLatency: 'model-dependent',
        notes: '本地 Ollama 使用 /api/chat；API Key 留空。多模态能力取决于本地模型。'
    })
});

const ONE_PIXEL_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

function normalizeString(value) {
    return String(value || '').trim();
}

function normalizeProvider(value) {
    const normalized = normalizeString(value).toLowerCase();
    return PROVIDER_OPTIONS.includes(normalized) ? normalized : DEFAULT_PROVIDER;
}

function isOpenAiCompatibleChatProvider(provider = DEFAULT_PROVIDER) {
    return OPENAI_COMPATIBLE_CHAT_PROVIDERS.includes(normalizeProvider(provider));
}

function normalizeBaseUrl(value) {
    return normalizeString(value).replace(/\/+$/, '');
}

function getDefaultProviderBaseUrl(provider = DEFAULT_PROVIDER) {
    return DEFAULT_PROVIDER_BASE_URLS[normalizeProvider(provider)] || DEFAULT_PROVIDER_BASE_URLS[DEFAULT_PROVIDER];
}

function getDefaultProviderModel(provider = DEFAULT_PROVIDER) {
    return DEFAULT_PROVIDER_MODELS[normalizeProvider(provider)] || DEFAULT_PROVIDER_MODELS[DEFAULT_PROVIDER];
}

function normalizeTimeoutMs(value, fallbackValue = 25000) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
        return fallbackValue;
    }
    return Math.round(Math.min(Math.max(numericValue, 5000), 10 * 60 * 1000));
}

function classifyFetchFailure(error) {
    const name = normalizeString(error?.name);
    const code = normalizeString(error?.code || error?.cause?.code).toUpperCase();
    const message = normalizeString(error?.message || String(error));
    const causeMessage = normalizeString(error?.cause?.message || '');
    const combined = `${name} ${code} ${message} ${causeMessage}`;
    const transient = /fetch failed|network|socket|timeout|timedout|econnreset|econnrefused|econnaborted|enotfound|eai_again|etimedout|und_err/i.test(combined);
    return {
        code: transient ? 'transient_network_error' : 'network_error',
        error: message || causeMessage || '模型接口网络请求失败。',
        details: {
            name,
            code,
            causeCode: normalizeString(error?.cause?.code),
            causeMessage
        }
    };
}

function normalizeTemperature(value, fallbackValue = 0.8) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
        return fallbackValue;
    }
    return Number(Math.min(Math.max(numericValue, 0), 2).toFixed(2));
}

const REASONING_EFFORT_VALUES = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh']);

function normalizeReasoningEffort(value) {
    const normalized = normalizeString(value).toLowerCase();
    return REASONING_EFFORT_VALUES.has(normalized) ? normalized : '';
}

function normalizePositiveInteger(value, { min = 1, max = 128000 } = {}) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
        return null;
    }
    return Math.round(Math.min(Math.max(numericValue, min), max));
}

function resolvePayloadReasoningEffort(payload = {}) {
    return normalizeReasoningEffort(payload.reasoning_effort || payload.reasoningEffort);
}

function shouldUseConservativeOpenAiCompatibleControls(provider = DEFAULT_PROVIDER) {
    return normalizeProvider(provider) === VLLM_PROVIDER;
}

function applyOpenAiCompatibleRequestControls(body, payload = {}, { provider = DEFAULT_PROVIDER } = {}) {
    const conservativeControls = shouldUseConservativeOpenAiCompatibleControls(provider);
    const reasoningEffort = resolvePayloadReasoningEffort(payload);
    if (!conservativeControls && reasoningEffort) {
        body.reasoning_effort = reasoningEffort;
    }
    if (!conservativeControls && payload.thinking && typeof payload.thinking === 'object' && !Array.isArray(payload.thinking)) {
        body.thinking = payload.thinking;
    }
    const maxTokens = normalizePositiveInteger(payload.max_tokens ?? payload.maxTokens, {
        min: 1,
        max: 128000
    });
    if (maxTokens !== null) {
        body.max_tokens = maxTokens;
    }
    const maxCompletionTokens = normalizePositiveInteger(
        payload.max_completion_tokens ?? payload.maxCompletionTokens,
        {
            min: 1,
            max: 128000
        }
    );
    if (!conservativeControls && maxCompletionTokens !== null) {
        body.max_completion_tokens = maxCompletionTokens;
    }
    if (!conservativeControls && typeof payload.parallel_tool_calls === 'boolean') {
        body.parallel_tool_calls = payload.parallel_tool_calls;
    }
    const serviceTier = normalizeString(payload.service_tier || payload.serviceTier);
    if (!conservativeControls && serviceTier) {
        body.service_tier = serviceTier;
    }
}

function applyOpenAiResponsesRequestControls(body, payload = {}) {
    const reasoningEffort = resolvePayloadReasoningEffort(payload);
    if (reasoningEffort) {
        body.reasoning = {
            ...(payload.reasoning && typeof payload.reasoning === 'object' ? payload.reasoning : {}),
            effort: reasoningEffort
        };
    } else if (payload.reasoning && typeof payload.reasoning === 'object' && !Array.isArray(payload.reasoning)) {
        body.reasoning = payload.reasoning;
    }
    const maxOutputTokens = normalizePositiveInteger(
        payload.max_output_tokens ?? payload.maxOutputTokens ?? payload.max_tokens ?? payload.maxTokens,
        {
            min: 1,
            max: 128000
        }
    );
    if (maxOutputTokens !== null) {
        body.max_output_tokens = maxOutputTokens;
    }
    if (typeof payload.parallel_tool_calls === 'boolean') {
        body.parallel_tool_calls = payload.parallel_tool_calls;
    }
    const serviceTier = normalizeString(payload.service_tier || payload.serviceTier);
    if (serviceTier) {
        body.service_tier = serviceTier;
    }
}

function buildChatCompletionsUrl(baseUrl) {
    const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
    if (!normalizedBaseUrl) {
        return '';
    }
    if (/\/chat\/completions$/i.test(normalizedBaseUrl)) {
        return normalizedBaseUrl;
    }
    return `${normalizedBaseUrl}/chat/completions`;
}

function buildResponsesUrl(baseUrl) {
    const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
    if (!normalizedBaseUrl) {
        return '';
    }
    if (/\/responses$/i.test(normalizedBaseUrl)) {
        return normalizedBaseUrl;
    }
    return `${normalizedBaseUrl}/responses`;
}

function buildResponsesCompactUrl(baseUrl) {
    const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
    if (!normalizedBaseUrl) {
        return '';
    }
    if (/\/responses\/compact$/i.test(normalizedBaseUrl)) {
        return normalizedBaseUrl;
    }
    if (/\/responses$/i.test(normalizedBaseUrl)) {
        return `${normalizedBaseUrl}/compact`;
    }
    return `${normalizedBaseUrl}/responses/compact`;
}

function buildAnthropicMessagesUrl(baseUrl) {
    const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
    if (!normalizedBaseUrl) {
        return '';
    }
    if (/\/v1\/messages$/i.test(normalizedBaseUrl)) {
        return normalizedBaseUrl;
    }
    if (/\/v1$/i.test(normalizedBaseUrl)) {
        return `${normalizedBaseUrl}/messages`;
    }
    return `${normalizedBaseUrl}/v1/messages`;
}

function buildGeminiGenerateContentUrl(baseUrl, model, apiKey) {
    const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
    const normalizedModel = encodeURIComponent(normalizeString(model));
    const cleanKey = encodeURIComponent(normalizeString(apiKey));
    if (!normalizedBaseUrl || !normalizedModel) {
        return '';
    }
    if (/:(generateContent|streamGenerateContent)(\?.*)?$/i.test(normalizedBaseUrl)) {
        return cleanKey && !/[?&]key=/i.test(normalizedBaseUrl)
            ? `${normalizedBaseUrl}${normalizedBaseUrl.includes('?') ? '&' : '?'}key=${cleanKey}`
            : normalizedBaseUrl;
    }
    const root = /\/models\/[^/]+$/i.test(normalizedBaseUrl)
        ? normalizedBaseUrl
        : `${normalizedBaseUrl}/models/${normalizedModel}`;
    return `${root}:generateContent?key=${cleanKey}`;
}

function buildOllamaChatUrl(baseUrl) {
    const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
    if (!normalizedBaseUrl) {
        return '';
    }
    if (/\/api\/chat$/i.test(normalizedBaseUrl)) {
        return normalizedBaseUrl;
    }
    if (/\/api$/i.test(normalizedBaseUrl)) {
        return `${normalizedBaseUrl}/chat`;
    }
    return `${normalizedBaseUrl}/api/chat`;
}

function normalizeMessages(messages) {
    if (!Array.isArray(messages)) {
        return [];
    }

    return messages
        .map((message) => {
            const role = ['system', 'developer', 'user', 'assistant', 'tool'].includes(message?.role)
                ? message.role
                : 'user';
            const content = normalizeMessageContent(message?.content);
            const reasoningContent = findReasoningContentField(message);
            return {
                role,
                content,
                toolCallId: normalizeString(message?.tool_call_id || message?.toolCallId),
                name: normalizeString(message?.name),
                providerMetadata: message?.providerMetadata || message?.provider_metadata || null,
                ...(reasoningContent.present
                    ? { reasoning_content: reasoningContent.value }
                    : {}),
                toolCalls: Array.isArray(message?.tool_calls)
                    ? message.tool_calls
                    : Array.isArray(message?.toolCalls)
                    ? message.toolCalls
                    : []
            };
        })
        .filter((message) => hasMessageContent(message.content) || message.toolCalls.length);
}

function normalizeMessageContent(content) {
    if (Array.isArray(content)) {
        return content
            .map(normalizeContentPart)
            .filter(Boolean);
    }

    return normalizeString(content);
}

function normalizeContentPart(part) {
    if (!part || typeof part !== 'object') {
        const text = normalizeString(part);
        return text ? { type: 'text', text } : null;
    }

    const type = normalizeString(part.type).toLowerCase();
    if (type === 'text' || type === 'input_text' || type === 'output_text') {
        const text = normalizeString(part.text || part.content);
        return text ? { type: 'text', text } : null;
    }

    if (type === 'image_url') {
        const url = normalizeString(part.image_url?.url || part.url);
        return url ? { type: 'image_url', image_url: { url } } : null;
    }

    if (type === 'input_image' || type === 'image') {
        const url = normalizeString(part.image_url || part.url || part.source?.data || part.data);
        return url ? { type: 'image_url', image_url: { url } } : null;
    }

    return null;
}

function hasMessageContent(content) {
    if (typeof content === 'string') {
        return Boolean(content);
    }
    if (Array.isArray(content)) {
        return content.length > 0;
    }
    return false;
}

function contentToText(content) {
    if (typeof content === 'string') {
        return content;
    }
    if (!Array.isArray(content)) {
        return '';
    }
    return content
        .map((part) => {
            if (typeof part === 'string') {
                return part;
            }
            if (part?.type === 'text' || part?.type === 'input_text' || part?.type === 'output_text') {
                return normalizeString(part.text || part.content);
            }
            return '';
        })
        .filter(Boolean)
        .join('\n');
}

function getErrorTextFromPayload(payload) {
    if (!payload || typeof payload !== 'object') {
        return '';
    }

    return payload.error?.message ||
        payload.error?.error ||
        payload.error ||
        payload.message ||
        payload.detail ||
        '';
}

async function readErrorBody(response) {
    const text = await response.text().catch(() => '');
    if (!text) {
        return '';
    }

    try {
        return getErrorTextFromPayload(JSON.parse(text)) || text;
    } catch {
        return text;
    }
}

function safeJsonParse(text) {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

function parseDataUrl(value = '') {
    const match = normalizeString(value).match(/^data:([^;,]+);base64,([\s\S]+)$/i);
    if (!match) {
        return null;
    }
    return {
        mediaType: match[1],
        data: match[2]
    };
}

function normalizeJsonSchema(payload = {}) {
    const schema = payload.jsonSchema || payload.schema || payload.responseSchema;
    if (!schema || typeof schema !== 'object') {
        return null;
    }
    return {
        name: normalizeString(payload.jsonSchemaName || payload.schemaName || 'ailis_response'),
        strict: payload.strictJsonSchema !== false,
        schema
    };
}

function shouldRequestJson(payload = {}) {
    return Boolean(
        payload.jsonMode ||
            payload.expectJson ||
            payload.outputFormat === 'json' ||
            payload.responseFormat ||
            payload.jsonSchema ||
            payload.schema ||
            payload.responseSchema
    );
}

function resolveChatResponseFormat(payload = {}) {
    if (payload.responseFormat && typeof payload.responseFormat === 'object') {
        return payload.responseFormat;
    }
    const jsonSchema = normalizeJsonSchema(payload);
    if (jsonSchema) {
        return {
            type: 'json_schema',
            json_schema: jsonSchema
        };
    }
    if (shouldRequestJson(payload)) {
        return { type: 'json_object' };
    }
    return null;
}

function resolveResponsesTextFormat(payload = {}) {
    if (payload.responseFormat && typeof payload.responseFormat === 'object') {
        const format = payload.responseFormat;
        if (format.type === 'json_schema' && format.json_schema) {
            return {
                format: {
                    type: 'json_schema',
                    name: normalizeString(format.json_schema.name || 'ailis_response'),
                    schema: format.json_schema.schema || {},
                    strict: format.json_schema.strict !== false
                }
            };
        }
        if (format.type === 'json_object') {
            return {
                format: {
                    type: 'json_object'
                }
            };
        }
        return { format };
    }
    const jsonSchema = normalizeJsonSchema(payload);
    if (jsonSchema) {
        return {
            format: {
                type: 'json_schema',
                name: jsonSchema.name,
                schema: jsonSchema.schema,
                strict: jsonSchema.strict
            }
        };
    }
    if (shouldRequestJson(payload)) {
        return {
            format: {
                type: 'json_object'
            }
        };
    }
    return null;
}

function normalizeToolSpec(tool = {}) {
    const source = tool.type === 'function' && tool.function ? tool.function : tool;
    const name = normalizeString(source.name || tool.name);
    if (!name) {
        return null;
    }
    return {
        name,
        description: normalizeString(source.description || tool.description),
        parameters: source.parameters || source.input_schema || source.inputSchema || {
            type: 'object',
            properties: {}
        },
        strict: source.strict === true || tool.strict === true
    };
}

function normalizeToolSpecs(tools = []) {
    if (!Array.isArray(tools)) {
        return [];
    }
    return tools.map(normalizeToolSpec).filter(Boolean);
}

function resolveToolChoice(payload = {}) {
    const choice = payload.toolChoice || payload.tool_choice;
    if (!choice) {
        return null;
    }
    if (typeof choice === 'string') {
        const normalized = normalizeString(choice);
        if (normalized === 'auto' || normalized === 'none') {
            return { mode: normalized, required: false };
        }
        return { name: normalized, required: true };
    }
    if (choice.type === 'function' && choice.function?.name) {
        return {
            name: normalizeString(choice.function.name),
            required: true
        };
    }
    if (choice.name || choice.toolName || choice.tool_name) {
        return {
            name: normalizeString(choice.name || choice.toolName || choice.tool_name),
            required: choice.required !== false
        };
    }
    return null;
}

function mapToolsForChatCompletions(tools = []) {
    return normalizeToolSpecs(tools).map((tool) => ({
        type: 'function',
        function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
            ...(tool.strict ? { strict: true } : {})
        }
    }));
}

function mapToolsForResponses(tools = []) {
    return normalizeToolSpecs(tools).map((tool) => ({
        type: 'function',
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
        ...(tool.strict ? { strict: true } : {})
    }));
}

function mapToolsForAnthropic(tools = []) {
    return normalizeToolSpecs(tools).map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: tool.parameters
    }));
}

function mapToolsForGemini(tools = []) {
    const declarations = normalizeToolSpecs(tools).map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters
    }));
    return declarations.length ? [{ functionDeclarations: declarations }] : [];
}

function normalizeToolCallArguments(rawArguments) {
    if (!rawArguments) {
        return {};
    }
    if (typeof rawArguments === 'string') {
        return safeJsonParse(rawArguments) || {};
    }
    if (typeof rawArguments === 'object') {
        return rawArguments;
    }
    return {};
}

function normalizeToolCall({ id = '', name = '', arguments: rawArguments = {}, provider = '' } = {}) {
    const normalizedName = normalizeString(name);
    if (!normalizedName) {
        return null;
    }
    return {
        id: normalizeString(id),
        name: normalizedName,
        arguments: normalizeToolCallArguments(rawArguments),
        rawArguments,
        provider
    };
}

function extractChatToolCalls(message = {}, provider = OPENAI_COMPATIBLE_PROVIDER) {
    return (Array.isArray(message.tool_calls) ? message.tool_calls : [])
        .map((call) => normalizeToolCall({
            id: call.id,
            name: call.function?.name || call.name,
            arguments: call.function?.arguments || call.arguments,
            provider
        }))
        .filter(Boolean);
}

function extractContentTextFromOpenAiMessage(message = {}) {
    const content = message?.content;
    if (typeof content === 'string') {
        return normalizeString(content);
    }
    if (Array.isArray(content)) {
        return content
            .map((part) => normalizeString(part?.text || part?.content))
            .filter(Boolean)
            .join('\n');
    }
    return '';
}

function extractContentDeltaTextFromOpenAiMessage(message = {}) {
    const content = message?.content;
    if (typeof content === 'string') {
        return content;
    }
    if (Array.isArray(content)) {
        return content
            .map((part) => typeof part?.text === 'string'
                ? part.text
                : typeof part?.content === 'string'
                    ? part.content
                    : '')
            .join('');
    }
    return '';
}

function findReasoningContentField(message = {}) {
    const candidates = [
        [message, 'reasoning_content'],
        [message, 'reasoningContent'],
        [message?.provider_metadata, 'reasoning_content'],
        [message?.provider_metadata, 'reasoningContent'],
        [message?.providerMetadata, 'reasoning_content'],
        [message?.providerMetadata, 'reasoningContent']
    ];
    for (const [container, key] of candidates) {
        if (container && Object.prototype.hasOwnProperty.call(container, key)) {
            const value = container[key];
            return {
                present: true,
                value: value === null || value === undefined ? '' : String(value)
            };
        }
    }
    return { present: false, value: '' };
}

function buildAilisCloudSessionUrl(baseUrl) {
    let normalizedBaseUrl = normalizeBaseUrl(baseUrl);
    normalizedBaseUrl = normalizedBaseUrl.replace(/\/chat\/completions$/i, '');
    normalizedBaseUrl = normalizedBaseUrl.replace(/\/v1$/i, '');
    return normalizedBaseUrl ? `${normalizedBaseUrl}/session` : '';
}

function extractOpenAiCompatibleProviderMessage(message = {}, { preserveEmpty = false } = {}) {
    const reasoningContent = findReasoningContentField(message);
    if (!reasoningContent.present && !preserveEmpty) {
        return null;
    }
    if (!reasoningContent.value && !preserveEmpty) {
        return null;
    }
    return {
        reasoning_content: reasoningContent.value
    };
}

function getChatMessageReasoningContent(message = {}) {
    return findReasoningContentField(message);
}

function shouldRoundTripOpenAiCompatibleReasoningContent(settings = {}) {
    const normalizedProvider = normalizeProvider(settings.provider);
    if (
        normalizedProvider === AILIS_CLOUD_PROVIDER ||
        normalizedProvider === DEEPSEEK_PROVIDER ||
        normalizedProvider === QWEN_PROVIDER
    ) {
        return true;
    }
    const baseUrl = normalizeString(settings.baseUrl).toLowerCase();
    return normalizedProvider === OPENAI_COMPATIBLE_PROVIDER && /(deepseek|dashscope|qwen)/i.test(baseUrl);
}

function shouldPreserveEmptyToolCallReasoningContent(settings = {}, payload = {}, toolCalls = []) {
    if (
        !toolCalls.length ||
        ![AILIS_CLOUD_PROVIDER, DEEPSEEK_PROVIDER].includes(normalizeProvider(settings.provider))
    ) {
        return false;
    }
    const thinkingType = normalizeString(payload?.thinking?.type).toLowerCase();
    return ['disabled', 'disable', 'off', 'false', 'none'].includes(thinkingType);
}

const { projectChatRole } = require('./ailis-provider-role-policy.cjs');

function mapChatMessageForOpenAiCompatible(message = {}, settings = {}) {
    const mapped = {
        role: projectChatRole(message, settings),
        content: message.content,
        ...(message.toolCallId ? { tool_call_id: message.toolCallId } : {}),
        ...(message.name ? { name: message.name } : {}),
        ...(message.toolCalls?.length ? { tool_calls: message.toolCalls } : {})
    };
    const reasoningContent = getChatMessageReasoningContent(message);
    if (reasoningContent.present && shouldRoundTripOpenAiCompatibleReasoningContent(settings)) {
        mapped.reasoning_content = reasoningContent.value;
    }
    return mapped;
}

function getModelCapabilityHeuristics(provider, model) {
    const normalizedProvider = normalizeProvider(provider);
    const openAiCompatibleChatProvider = isOpenAiCompatibleChatProvider(normalizedProvider);
    const normalizedModel = normalizeString(model).toLowerCase();
    const visionModel =
        /(vision|vl|omni|gpt-4o|gpt-4\.1|gpt-5|o3|o4|claude-3|gemini|qwen.*vl|glm-4v|doubao.*vision|seed.*vision|kimi.*vision|llava|bakllava|moondream)/i
            .test(normalizedModel);
    const longContextModel =
        /(128k|200k|1m|long|gemini|claude|gpt-4\.1|gpt-5|qwen|doubao|deepseek|llama3\.1|llama3\.2|llama3\.3|mistral|mixtral)/i
            .test(normalizedModel);
    const lowLatencyModel =
        /(mini|flash|haiku|turbo|lite|fast|speed|doubao|deepseek-chat|llama3\.2|phi|gemma|qwen.*0\.5b|qwen.*1\.5b|qwen.*3b|qwen.*7b)/i
            .test(normalizedModel);

    return {
        vision: openAiCompatibleChatProvider ||
            normalizedProvider === OLLAMA_PROVIDER
            ? visionModel
            : PROVIDER_CAPABILITY_TABLE[normalizedProvider]?.vision === true && visionModel !== false,
        longContext: openAiCompatibleChatProvider ||
            normalizedProvider === OLLAMA_PROVIDER
            ? longContextModel
            : PROVIDER_CAPABILITY_TABLE[normalizedProvider]?.longContext === true,
        lowLatency: lowLatencyModel
    };
}

function getProviderCapabilities(settings = {}) {
    const provider = normalizeProvider(settings.provider);
    const base = PROVIDER_CAPABILITY_TABLE[provider] || PROVIDER_CAPABILITY_TABLE[DEFAULT_PROVIDER];
    if (provider === AILIS_CLOUD_PROVIDER) {
        // The public alias does not identify the server's underlying model.
        // A missing declaration is unknown, not evidence of no vision support.
        const session = ailisCloudSessionCache.get(normalizeBaseUrl(settings.baseUrl));
        const vision = session?.expiresAt > Date.now() + 60_000 && typeof session?.vision === 'boolean'
            ? session.vision : null;
        const hints = getModelCapabilityHeuristics(provider, settings.model);
        return { ...base, provider, model: normalizeString(settings.model), vision,
            longContext: base.longContext === 'model-dependent' ? hints.longContext : Boolean(base.longContext),
            lowLatency: base.lowLatency === 'model-dependent' ? hints.lowLatency : Boolean(base.lowLatency),
            visionRouting: 'server-managed',
            source: vision === null ? 'managed-server-unconfirmed' : 'managed-server-session' };
    }
    const modelHints = getModelCapabilityHeuristics(provider, settings.model);
    return {
        ...base,
        provider,
        model: normalizeString(settings.model),
        vision: base.vision === 'model-dependent' ? modelHints.vision : Boolean(base.vision && modelHints.vision !== false),
        longContext: base.longContext === 'model-dependent' ? modelHints.longContext : Boolean(base.longContext),
        lowLatency: base.lowLatency === 'model-dependent' ? modelHints.lowLatency : Boolean(base.lowLatency),
        source: 'static-provider-table+model-name-heuristics'
    };
}

function getResolvedSettings(settings = {}) {
    const provider = normalizeProvider(settings.provider);
    return {
        provider,
        baseUrl: normalizeBaseUrl(settings.baseUrl || getDefaultProviderBaseUrl(provider)),
        apiKey: normalizeString(settings.apiKey),
        model: normalizeString(settings.model || getDefaultProviderModel(provider)),
        timeoutMs: normalizeTimeoutMs(settings.timeoutMs),
        temperature: normalizeTemperature(settings.temperature),
        contextWindowTokens: settings.contextWindowTokens
    };
}

async function fetchJsonWithTimeout(url, requestOptions, timeoutMs, externalSignal = null) {
    const trace = createProviderRequestTrace(url, requestOptions, timeoutMs);
    const controller = new AbortController();
    let abortedByExternalSignal = false;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => {
        abortedByExternalSignal = true;
        controller.abort();
    };
    if (externalSignal?.aborted) {
        onExternalAbort();
    } else if (typeof externalSignal?.addEventListener === 'function') {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    try {
        await trace.emit('request_started');
        const response = await fetch(url, {
            ...requestOptions,
            signal: controller.signal
        });
        await trace.headers(response);
        trace.setPhase('response_body');
        await trace.emit('body_read_started');
        if (!response.ok) {
            const errorText = await readErrorBody(response);
            return {
                ok: false,
                status: response.status,
                error: errorText || `模型接口请求失败，状态码：${response.status}`,
                details: await trace.fail(null, 'http_error')
            };
        }
        const data = await response.json();
        trace.setPhase('completed');
        await trace.emit('request_completed');
        return {
            ok: true,
            data
        };
    } catch (error) {
        const aborted = error?.name === 'AbortError';
        const failure = aborted ? null : classifyFetchFailure(error);
        return {
            ok: false,
            code: aborted ? (abortedByExternalSignal ? 'aborted' : 'timeout') : failure.code,
            error: aborted
                ? abortedByExternalSignal
                    ? '模型请求已被用户中断。'
                    : `模型请求超时（${timeoutMs}ms）`
                : failure.error,
            details: await trace.fail(error, aborted ? (abortedByExternalSignal ? 'aborted' : 'timeout') : failure.code,
                controller.signal.aborted ? (abortedByExternalSignal ? 'external' : 'deadline') : '')
        };
    } finally {
        clearTimeout(timeoutId);
        if (typeof externalSignal?.removeEventListener === 'function') {
            externalSignal.removeEventListener('abort', onExternalAbort);
        }
    }
}

async function fetchSseWithTimeout(
    url,
    requestOptions,
    timeoutMs,
    externalSignal = null,
    onData = null
) {
    const trace = createProviderRequestTrace(url, requestOptions, timeoutMs);
    const controller = new AbortController();
    let abortedByExternalSignal = false;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => {
        abortedByExternalSignal = true;
        controller.abort();
    };
    if (externalSignal?.aborted) {
        onExternalAbort();
    } else if (typeof externalSignal?.addEventListener === 'function') {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
        await trace.emit('request_started');
        const response = await fetch(url, {
            ...requestOptions,
            signal: controller.signal
        });
        await trace.headers(response);
        trace.setPhase('response_body');
        await trace.emit('body_read_started');
        if (!response.ok) {
            const errorText = await readErrorBody(response);
            return {
                ok: false,
                status: response.status,
                error: errorText || `模型接口请求失败，状态码：${response.status}`,
                details: await trace.fail(null, 'http_error')
            };
        }
        const contentType = normalizeString(response.headers.get('content-type')).toLowerCase();
        if (contentType.includes('application/json')) {
            const rawJson = await response.text();
            const parsedJson = safeJsonParse(rawJson);
            if (!parsedJson) {
                return {
                    ok: false,
                    code: 'invalid_json_response',
                    error: '模型接口返回了无法解析的 JSON。',
                    details: await trace.fail(null, 'invalid_json_response')
                };
            }
            if (typeof onData === 'function') {
                await onData(JSON.stringify(parsedJson));
            }
            trace.setPhase('completed');
            await trace.emit('request_completed');
            return { ok: true, compatibilityMode: 'json' };
        }
        if (!response.body) {
            return {
                ok: false,
                code: 'stream_unavailable',
                error: '模型接口没有返回可读取的流。',
                details: await trace.fail(null, 'stream_unavailable')
            };
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let dataLines = [];
        const flushEvent = async () => {
            if (!dataLines.length) {
                return false;
            }
            const data = dataLines.join('\n');
            dataLines = [];
            if (data === '[DONE]') {
                return true;
            }
            if (typeof onData === 'function') {
                await onData(data);
            }
            return false;
        };
        const consumeLine = async (line) => {
            if (!line) {
                return await flushEvent();
            }
            if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).replace(/^ /, ''));
            }
            return false;
        };

        let finished = false;
        let firstChunk = true;
        while (!finished) {
            const { done, value } = await reader.read();
            if (done) {
                break;
            }
            trace.addBytes(value.byteLength);
            if (firstChunk) {
                firstChunk = false;
                await trace.emit('first_body_chunk');
            }
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || '';
            for (const line of lines) {
                if (await consumeLine(line)) {
                    finished = true;
                    break;
                }
            }
        }
        buffer += decoder.decode();
        if (!finished && buffer) {
            await consumeLine(buffer);
        }
        if (!finished) {
            await flushEvent();
        }
        trace.setPhase('completed');
        await trace.emit('request_completed');
        return { ok: true };
    } catch (error) {
        const aborted = error?.name === 'AbortError';
        const failure = aborted ? null : classifyFetchFailure(error);
        return {
            ok: false,
            code: aborted ? (abortedByExternalSignal ? 'aborted' : 'timeout') : failure.code,
            error: aborted
                ? abortedByExternalSignal
                    ? '模型请求已被用户中断。'
                    : `模型请求超时（${timeoutMs}ms）`
                : failure.error,
            details: await trace.fail(error, aborted ? (abortedByExternalSignal ? 'aborted' : 'timeout') : failure.code,
                controller.signal.aborted ? (abortedByExternalSignal ? 'external' : 'deadline') : '')
        };
    } finally {
        clearTimeout(timeoutId);
        if (typeof externalSignal?.removeEventListener === 'function') {
            externalSignal.removeEventListener('abort', onExternalAbort);
        }
    }
}

async function emitTextDelta(callback, delta, metadata = {}) {
    if (typeof callback !== 'function' || typeof delta !== 'string' || !delta) {
        return;
    }
    try {
        await callback(delta, metadata);
    } catch {
        // UI transport failures must not abort the provider response itself.
    }
}

function validateProviderInput(settings, messages) {
    if (!settings.model || !settings.baseUrl || (providerRequiresApiKey(settings.provider) && !settings.apiKey)) {
        return {
            ok: false,
            code: 'needs_config',
            error: providerRequiresApiKey(settings.provider)
                ? '请先在控制面板配置 API Base、模型和 API Key。'
                : '请先在控制面板配置本地模型服务地址和模型名。'
        };
    }

    if (!messages.length) {
        return {
            ok: false,
            code: 'empty_messages',
            error: '消息内容为空。'
        };
    }

    return null;
}

function providerRequiresApiKey(provider = DEFAULT_PROVIDER) {
    const normalizedProvider = normalizeProvider(provider);
    return normalizedProvider !== AILIS_CLOUD_PROVIDER &&
        normalizedProvider !== VLLM_PROVIDER &&
        normalizedProvider !== OLLAMA_PROVIDER &&
        normalizedProvider !== CODEX_MODEL_BRIDGE_PROVIDER;
}

function buildJsonHeaders({ apiKey = '', bearer = true, extra = {} } = {}) {
    const headers = {
        'Content-Type': 'application/json',
        ...extra
    };
    const normalizedApiKey = normalizeString(apiKey);
    if (normalizedApiKey) {
        if (bearer) {
            headers.Authorization = `Bearer ${normalizedApiKey}`;
        } else {
            headers['x-api-key'] = normalizedApiKey;
        }
    }
    return headers;
}

function buildProviderResult(settings, data, content, toolCalls = [], options = {}) {
    return {
        ok: true,
        provider: settings.provider,
        model: settings.model,
        content: normalizeString(content),
        toolCalls,
        nativeToolCalls: toolCalls.length > 0,
        usage: data?.usage || data?.usageMetadata || null,
        ...(options.providerMessage ? { providerMessage: options.providerMessage } : {}),
        capabilities: getProviderCapabilities(settings)
    };
}

async function callOpenAiCompatible(settings, payload, messages) {
    const invalid = validateProviderInput(settings, messages);
    if (invalid) {
        return invalid;
    }

    const tools = mapToolsForChatCompletions(payload.tools);
    const toolChoice = resolveToolChoice(payload);
    const responseFormat = resolveChatResponseFormat(payload);
    const streamText = typeof payload.onTextDelta === 'function';
    const body = {
        model: settings.model,
        messages: messages.map((message) => mapChatMessageForOpenAiCompatible(message, settings)),
        temperature: normalizeTemperature(payload.temperature ?? settings.temperature),
        stream: streamText
    };
    applyOpenAiCompatibleRequestControls(body, payload, { provider: settings.provider });

    if (responseFormat) {
        body.response_format = responseFormat;
    }
    if (tools.length) {
        body.tools = tools;
    }
    if (toolChoice?.name) {
        body.tool_choice = {
            type: 'function',
            function: { name: toolChoice.name }
        };
    } else if (toolChoice?.mode) {
        body.tool_choice = toolChoice.mode;
    }

    if (streamText) {
        body.stream_options = { include_usage: true };
        let content = '';
        let reasoningContent = '';
        let reasoningContentSeen = false;
        let usage = null;
        let finishReason = '';
        let streamError = '';
        const toolCallParts = new Map();
        const result = await fetchSseWithTimeout(
            buildChatCompletionsUrl(settings.baseUrl),
            {
                method: 'POST',
                headers: buildJsonHeaders({ apiKey: settings.apiKey }),
                body: JSON.stringify(body)
            },
            normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
            payload.abortSignal || payload.signal || null,
            async (rawData) => {
                const chunk = safeJsonParse(rawData);
                if (!chunk) {
                    return;
                }
                if (chunk.error) {
                    streamError = normalizeString(
                        chunk.error?.message || chunk.error?.error || chunk.error
                    );
                    return;
                }
                usage = chunk.usage || usage;
                const choice = chunk.choices?.[0] || {};
                const delta = choice.delta || choice.message || {};
                finishReason = choice.finish_reason || finishReason;
                const textDelta = extractContentDeltaTextFromOpenAiMessage(delta);
                if (textDelta) {
                    content += textDelta;
                    await emitTextDelta(payload.onTextDelta, textDelta, {
                        provider: settings.provider,
                        model: settings.model,
                        transport: 'chat-completions'
                    });
                }
                const reasoningDelta = findReasoningContentField(delta);
                if (reasoningDelta.present) {
                    reasoningContentSeen = true;
                    reasoningContent += reasoningDelta.value;
                }
                for (const callPart of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
                    const index = Number.isFinite(Number(callPart.index)) ? Number(callPart.index) : 0;
                    const current = toolCallParts.get(index) || {
                        id: '',
                        name: '',
                        arguments: ''
                    };
                    if (callPart.id) {
                        current.id = callPart.id;
                    }
                    if (callPart.function?.name) {
                        current.name += callPart.function.name;
                    }
                    if (callPart.function?.arguments) {
                        current.arguments += callPart.function.arguments;
                    }
                    toolCallParts.set(index, current);
                }
            }
        );

        if (!result.ok) {
            return {
                ok: false,
                code: result.code || 'provider_error',
                status: result.status,
                error: result.error,
                details: result.details
            };
        }
        if (streamError) {
            return {
                ok: false,
                code: 'provider_stream_error',
                error: streamError
            };
        }

        const toolCalls = [...toolCallParts.entries()]
            .sort(([left], [right]) => left - right)
            .map(([, call]) => normalizeToolCall({
                id: call.id,
                name: call.name,
                arguments: call.arguments,
                provider: settings.provider
            }))
            .filter(Boolean);
        const preserveEmptyReasoningContent = shouldPreserveEmptyToolCallReasoningContent(
            settings,
            payload,
            toolCalls
        );
        const providerMessage = extractOpenAiCompatibleProviderMessage(
            reasoningContentSeen ? { reasoning_content: reasoningContent } : {},
            { preserveEmpty: preserveEmptyReasoningContent }
        );
        if (!content && !toolCalls.length) {
            return {
                ok: false,
                code: 'empty_response',
                error: '模型接口返回为空。'
            };
        }
        return buildProviderResult(
            settings,
            { usage, finish_reason: finishReason },
            content,
            toolCalls,
            { providerMessage }
        );
    }

    const result = await fetchJsonWithTimeout(
        buildChatCompletionsUrl(settings.baseUrl),
        {
            method: 'POST',
            headers: buildJsonHeaders({ apiKey: settings.apiKey }),
            body: JSON.stringify(body)
        },
        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
        payload.abortSignal || payload.signal || null
    );

    if (!result.ok) {
        return {
            ok: false,
            code: result.code || 'provider_error',
            status: result.status,
            error: result.error,
            details: result.details
        };
    }

    const message = result.data?.choices?.[0]?.message || {};
    const content = extractContentTextFromOpenAiMessage(message) ||
        normalizeString(result.data?.choices?.[0]?.text || '');
    const toolCalls = extractChatToolCalls(message, settings.provider);
    const providerMessage = extractOpenAiCompatibleProviderMessage(message, {
        preserveEmpty: shouldPreserveEmptyToolCallReasoningContent(settings, payload, toolCalls)
    });

    if (!content && !toolCalls.length) {
        return {
            ok: false,
            code: 'empty_response',
            error: '模型接口返回为空。'
        };
    }

    return buildProviderResult(settings, result.data, content, toolCalls, { providerMessage });
}

const ailisCloudSessionCache = new Map();

async function resolveAilisCloudSession(settings, payload = {}, { forceRefresh = false } = {}) {
    const baseUrl = normalizeBaseUrl(settings.baseUrl);
    const sessionUrl = buildAilisCloudSessionUrl(baseUrl);
    if (!sessionUrl) {
        return {
            ok: false,
            code: 'needs_config',
            error: 'AILIS Cloud 中转地址未配置。'
        };
    }

    const now = Date.now();
    const cached = ailisCloudSessionCache.get(baseUrl);
    if (!forceRefresh && cached?.token && cached.expiresAt > now + 60_000) {
        return { ok: true, token: cached.token, vision: cached.vision };
    }
    if (!forceRefresh && cached?.pending) {
        return cached.pending;
    }

    const pending = (async () => {
        const result = await fetchJsonWithTimeout(
            sessionUrl,
            {
                method: 'GET',
                headers: { Accept: 'application/json' }
            },
            normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
            payload.abortSignal || payload.signal || null
        );
        const token = normalizeString(result.data?.token);
        if (!result.ok || !token) {
            return {
                ok: false,
                code: result.code || 'cloud_session_unavailable',
                status: result.status,
                error: result.error || 'AILIS Cloud 会话暂时不可用。',
                details: result.details
            };
        }
        const parsedExpiry = Date.parse(result.data?.expiresAt || '');
        const vision = typeof result.data?.capabilities?.vision === 'boolean'
            ? result.data.capabilities.vision : null;
        ailisCloudSessionCache.set(baseUrl, {
            token,
            vision,
            expiresAt: Number.isFinite(parsedExpiry) ? parsedExpiry : Date.now() + 6 * 60 * 60 * 1000,
            pending: null
        });
        return { ok: true, token, vision };
    })();

    ailisCloudSessionCache.set(baseUrl, {
        token: forceRefresh ? '' : cached?.token || '',
        expiresAt: forceRefresh ? 0 : cached?.expiresAt || 0,
        pending
    });
    const resolved = await pending;
    if (!resolved.ok) {
        ailisCloudSessionCache.delete(baseUrl);
    }
    return resolved;
}

async function callAilisCloud(settings, payload, messages) {
    const session = await resolveAilisCloudSession(settings, payload);
    if (!session.ok) {
        return session;
    }
    const hasImages = messages.some(message => Array.isArray(message.content) &&
        message.content.some(part => part?.type === 'image_url'));
    const unsupportedVision = () => ({ ok: false, code: 'vision_unsupported',
        error: 'AILIS 服务器声明当前模型不支持图片输入。' });
    if (hasImages && session.vision === false) return unsupportedVision();
    let result = await callOpenAiCompatible(
        { ...settings, apiKey: session.token },
        payload,
        messages
    );
    if (result.status === 401) {
        const refreshed = await resolveAilisCloudSession(settings, payload, { forceRefresh: true });
        if (!refreshed.ok) {
            return refreshed;
        }
        if (hasImages && refreshed.vision === false) return unsupportedVision();
        result = await callOpenAiCompatible(
            { ...settings, apiKey: refreshed.token },
            payload,
            messages
        );
    }
    return result;
}

function convertMessagesForOllama(messages = [], payload = {}) {
    const out = [];
    if (shouldRequestJson(payload)) {
        out.push({
            role: 'system',
            content: 'Return valid JSON only. Do not include Markdown fences or extra prose.'
        });
    }
    for (const message of messages) {
        const role = message.role === 'assistant'
            ? 'assistant'
            : message.role === 'system' || message.role === 'developer'
            ? 'system'
            : 'user';
        const content = contentToText(message.content);
        if (!content) {
            continue;
        }
        out.push({ role, content });
    }
    return out;
}

function extractOllamaOutput(data = {}) {
    return normalizeString(data.message?.content || data.response || '');
}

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

const OLLAMA_PROMPT_BUDGET_BYTES_PER_ESTIMATED_TOKEN = 3;
const OLLAMA_PROMPT_BUDGET_SAFETY_TOKENS = 256;

function resolveOllamaPromptBudget(settings = {}, payload = {}, numCtx = null, numPredict = null) {
    const contextWindowTokens = numCtx || normalizeOllamaNumCtx(
        payload.contextWindowTokens ?? payload.context_window_tokens ??
        settings.contextWindowTokens ?? settings.context_window_tokens
    ) || 4096;
    const defaultOutputReserve = Math.max(1, Math.min(
        1024,
        Math.floor(contextWindowTokens * 0.125),
        Math.max(1, Math.floor(contextWindowTokens / 4))
    ));
    const reservedOutputTokens = numPredict || defaultOutputReserve;
    const availableInputTokens = Math.max(
        0,
        contextWindowTokens - reservedOutputTokens - OLLAMA_PROMPT_BUDGET_SAFETY_TOKENS
    );
    const calculatedInputBudgetBytes = availableInputTokens * OLLAMA_PROMPT_BUDGET_BYTES_PER_ESTIMATED_TOKEN;
    const requestKind = normalizeString(payload.ailisOllamaRequestKind) || 'normal';
    const maxInputBytes = requestKind === 'portable_compaction'
        ? OLLAMA_PORTABLE_COMPACTION_MAX_INPUT_BYTES
        : Infinity;
    return {
        requestKind,
        estimation: 'utf8_bytes_per_3_estimated_tokens_not_model_tokenizer',
        contextWindowTokens,
        reservedOutputTokens,
        safetyTokens: OLLAMA_PROMPT_BUDGET_SAFETY_TOKENS,
        availableInputTokens,
        calculatedInputBudgetBytes,
        budgetLimitBytes: Math.min(calculatedInputBudgetBytes, maxInputBytes)
    };
}

async function callOllama(settings, payload, messages) {
    const invalid = validateProviderInput(settings, messages);
    if (invalid) {
        return invalid;
    }

    const body = {
        model: settings.model,
        messages: convertMessagesForOllama(messages, payload),
        stream: false,
        think: payload.think === true,
        options: {
            temperature: normalizeTemperature(payload.temperature ?? settings.temperature)
        }
    };
    const numPredict = normalizeOllamaNumPredict(
        payload.numPredict ??
            payload.num_predict ??
            payload.maxTokens ??
            payload.max_tokens ??
            payload.maxOutputTokens ??
            payload.max_output_tokens
    );
    if (numPredict) {
        body.options.num_predict = numPredict;
    }
    const numCtx = normalizeOllamaNumCtx(
        payload.numCtx ??
            payload.num_ctx ??
            payload.contextWindowTokens ??
            payload.context_window_tokens ??
            settings.contextWindowTokens ??
            settings.context_window_tokens
    );

    if (numCtx) {
        body.options.num_ctx = numCtx;
    }
    if (shouldRequestJson(payload)) {
        body.format = 'json';
    }

    const promptBudget = resolveOllamaPromptBudget(settings, payload, numCtx, numPredict);
    const messagesBytes = Buffer.byteLength(JSON.stringify(body.messages), 'utf8');
    const systemMessages = body.messages.filter((message) => message.role === 'system');
    const ollamaPromptStats = {
        request_kind: promptBudget.requestKind,
        model: body.model,
        instructions_bytes: Buffer.byteLength(normalizeString(payload.instructions), 'utf8'),
        wire_system_messages_bytes: Buffer.byteLength(JSON.stringify(systemMessages), 'utf8'),
        num_ctx: body.options.num_ctx ?? null,
        num_predict: body.options.num_predict ?? null,
        message_count: body.messages.length,
        total_chars: body.messages.reduce(
            (sum, message) => sum + String(message.content ?? '').length,
            0
        ),
        total_bytes: messagesBytes,
        budget: promptBudget
    };

    console.info('[AILIS Ollama Prompt Stats]', ollamaPromptStats);
    if (messagesBytes > promptBudget.budgetLimitBytes) {
        return {
            ok: false,
            code: 'ollama_input_budget_exceeded',
            status: 'context_budget_exceeded',
            error: `Ollama ${promptBudget.requestKind} request exceeds the safe input budget (${messagesBytes} > ${promptBudget.budgetLimitBytes} UTF-8 bytes). The request was not truncated or sent.`,
            details: {
                ...ollamaPromptStats,
                ordinaryRequestSkipped: promptBudget.requestKind === 'normal'
            }
        };
    }

    const result = await fetchJsonWithTimeout(
        buildOllamaChatUrl(settings.baseUrl),
        {
            method: 'POST',
            headers: buildJsonHeaders(),
            body: JSON.stringify(body)
        },
        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
        payload.abortSignal || payload.signal || null
    );

    if (!result.ok) {
        return {
            ok: false,
            code: result.code || 'provider_error',
            status: result.status,
            error: result.error,
            details: result.details
        };
    }

    const content = extractOllamaOutput(result.data);

    console.info('[AILIS Ollama Completion]', {
        request_kind: promptBudget.requestKind,
        instructions_bytes: ollamaPromptStats.instructions_bytes,
        messages_bytes: messagesBytes,
        budget_limit_bytes: promptBudget.budgetLimitBytes,
        done: result.data?.done ?? null,
        done_reason: result.data?.done_reason ?? null,
        prompt_eval_count: result.data?.prompt_eval_count ?? null,
        eval_count: result.data?.eval_count ?? null,
        response_chars: content.length,
        model: result.data?.model ?? settings.model
    });

    if (!content) {
        return {
            ok: false,
            code: 'empty_response',
            error: '模型接口返回为空。'
        };
    }
        // Ollama reports token usage at the top level.
    const promptTokens = Number.isFinite(result.data?.prompt_eval_count)
        ? result.data.prompt_eval_count
        : null;

    const completionTokens = Number.isFinite(result.data?.eval_count)
        ? result.data.eval_count
        : null;

    const ollamaUsage = promptTokens === null && completionTokens === null
        ? null
        : {
            promptTokens,
            completionTokens,
            totalTokens: promptTokens !== null && completionTokens !== null
                ? promptTokens + completionTokens
                : null,
            prompt_eval_count: promptTokens,
            eval_count: completionTokens
        };

    return buildProviderResult(settings, {
        ...result.data,
        ...(ollamaUsage ? { usage: ollamaUsage } : {})
    }, content, []);
}

function convertMessagesForResponses(messages = []) {
    const instructions = [];
    const input = [];
    for (const message of messages) {
        if (message.role === 'system' || message.role === 'developer') {
            instructions.push(contentToText(message.content));
            continue;
        }
        input.push({
            role: message.role === 'assistant' ? 'assistant' : 'user',
            content: convertContentForResponses(message.content)
        });
    }
    return {
        instructions: instructions.filter(Boolean).join('\n\n'),
        input
    };
}

function convertContentForResponses(content) {
    if (typeof content === 'string') {
        return content;
    }
    return (Array.isArray(content) ? content : [])
        .map((part) => {
            if (part.type === 'image_url') {
                return {
                    type: 'input_image',
                    image_url: part.image_url?.url || part.url || ''
                };
            }
            return {
                type: 'input_text',
                text: normalizeString(part.text || part.content)
            };
        })
        .filter((part) => part.image_url || part.text);
}

function extractResponsesOutput(data = {}) {
    const texts = [];
    const toolCalls = [];
    if (data.output_text) {
        texts.push(data.output_text);
    }
    for (const item of Array.isArray(data.output) ? data.output : []) {
        if (item?.type === 'function_call') {
            const call = normalizeToolCall({
                id: item.call_id || item.id,
                name: item.name,
                arguments: item.arguments,
                provider: OPENAI_RESPONSES_PROVIDER
            });
            if (call) {
                toolCalls.push(call);
            }
            continue;
        }
        for (const part of Array.isArray(item?.content) ? item.content : []) {
            const text = normalizeString(part?.text || part?.content || part?.value);
            if (text) {
                texts.push(text);
            }
        }
    }
    return {
        content: texts.join('\n').trim(),
        toolCalls
    };
}

async function callOpenAiResponses(settings, payload, messages) {
    const directInput = Array.isArray(payload.input) ? payload.input : null;
    const directInstructions = normalizeString(payload.instructions);
    const invalid = validateProviderInput(settings, directInput ? [{ role: 'user', content: 'responses_api_input' }] : messages);
    if (invalid) {
        return invalid;
    }

    const converted = directInput
        ? { input: responseItemsToWireItems(directInput), instructions: directInstructions }
        : convertMessagesForResponses(messages);
    const tools = mapToolsForResponses(payload.tools);
    const toolChoice = resolveToolChoice(payload);
    const text = resolveResponsesTextFormat(payload);
    const body = {
        model: settings.model,
        input: converted.input,
        temperature: normalizeTemperature(payload.temperature ?? settings.temperature)
    };
    applyOpenAiResponsesRequestControls(body, payload);
    const promptCacheKey = normalizeString(payload.prompt_cache_key || payload.promptCacheKey);
    if (promptCacheKey) {
        body.prompt_cache_key = promptCacheKey;
    }

    if (converted.instructions) {
        body.instructions = converted.instructions;
    }
    if (text) {
        body.text = text;
    }
    if (tools.length) {
        body.tools = tools;
    }
    if (toolChoice?.name) {
        body.tool_choice = {
            type: 'function',
            name: toolChoice.name
        };
    } else if (toolChoice?.mode) {
        body.tool_choice = toolChoice.mode;
    }

    const result = await fetchJsonWithTimeout(
        buildResponsesUrl(settings.baseUrl),
        {
            method: 'POST',
            headers: {
                ...buildJsonHeaders({ apiKey: settings.apiKey })
            },
            body: JSON.stringify(body)
        },
        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
        payload.abortSignal || payload.signal || null
    );

    if (!result.ok) {
        return {
            ok: false,
            code: result.code || 'provider_error',
            status: result.status,
            error: result.error,
            details: result.details
        };
    }

    const output = extractResponsesOutput(result.data);
    if (!output.content && !output.toolCalls.length) {
        return {
            ok: false,
            code: 'empty_response',
            error: '模型接口返回为空。'
        };
    }
    return buildProviderResult(settings, result.data, output.content, output.toolCalls);
}

async function compactOpenAiResponses(settings, payload = {}) {
    if (!Array.isArray(payload.input) || !payload.input.length) {
        return { ok: false, code: 'empty_compaction_input', error: 'AILIS compaction input is empty.' };
    }
    const body = {
        model: settings.model,
        input: responseItemsToWireItems(payload.input),
        tools: mapToolsForResponses(payload.tools),
        parallel_tool_calls: payload.parallel_tool_calls !== false
    };
    const instructions = normalizeString(payload.instructions);
    const promptCacheKey = normalizeString(payload.prompt_cache_key || payload.promptCacheKey);
    if (instructions) {
        body.instructions = instructions;
    }
    if (promptCacheKey) {
        body.prompt_cache_key = promptCacheKey;
    }
    const reasoningEffort = normalizeString(
        payload.reasoning_effort || payload.reasoningEffort || payload.reasoning?.effort || settings.reasoningEffort
    );
    if (reasoningEffort || (payload.reasoning && typeof payload.reasoning === 'object')) {
        body.reasoning = {
            ...(payload.reasoning && typeof payload.reasoning === 'object' ? payload.reasoning : {}),
            ...(reasoningEffort ? { effort: reasoningEffort } : {})
        };
    }
    const serviceTier = normalizeString(payload.service_tier || payload.serviceTier);
    if (serviceTier) {
        body.service_tier = serviceTier;
    }
    const text = resolveResponsesTextFormat(payload);
    if (text) {
        body.text = text;
    }
    const result = await fetchJsonWithTimeout(
        buildResponsesCompactUrl(settings.baseUrl),
        {
            method: 'POST',
            headers: buildJsonHeaders({ apiKey: settings.apiKey }),
            body: JSON.stringify(body)
        },
        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
        payload.abortSignal || payload.signal || null
    );
    if (!result.ok) {
        return {
            ok: false,
            code: result.code || 'provider_compaction_error',
            status: result.status,
            error: result.error,
            details: result.details
        };
    }
    const outputItems = Array.isArray(result.data?.output) ? result.data.output : [];
    if (!outputItems.some((item) => item?.type === 'compaction' && normalizeString(item.encrypted_content))) {
        return {
            ok: false,
            code: 'missing_compaction_item',
            error: 'Responses compaction returned no encrypted compaction item.'
        };
    }
    return {
        ok: true,
        provider: settings.provider,
        model: settings.model,
        outputItems,
        usage: result.data?.usage || null,
        responseId: normalizeString(result.data?.id),
        providerMessage: {
            transport: 'responses_compact',
            promptCacheKey
        }
    };
}

function convertMessagesForAnthropic(messages = [], payload = {}) {
    const system = [];
    const out = [];
    if (shouldRequestJson(payload)) {
        system.push('Return valid JSON only. Do not include Markdown fences or extra prose.');
    }
    for (const message of messages) {
        if (message.role === 'system' || message.role === 'developer') {
            system.push(contentToText(message.content));
            continue;
        }
        out.push({
            role: message.role === 'assistant' ? 'assistant' : 'user',
            content: convertContentForAnthropic(message.content)
        });
    }
    return {
        system: system.filter(Boolean).join('\n\n'),
        messages: out
    };
}

function convertContentForAnthropic(content) {
    if (typeof content === 'string') {
        return content;
    }
    return (Array.isArray(content) ? content : [])
        .map((part) => {
            if (part.type === 'image_url') {
                const dataUrl = parseDataUrl(part.image_url?.url || part.url);
                if (!dataUrl) {
                    return {
                        type: 'text',
                        text: '[Unsupported non-data image URL omitted for Anthropic adapter]'
                    };
                }
                return {
                    type: 'image',
                    source: {
                        type: 'base64',
                        media_type: dataUrl.mediaType,
                        data: dataUrl.data
                    }
                };
            }
            return {
                type: 'text',
                text: normalizeString(part.text || part.content)
            };
        })
        .filter((part) => part.text || part.source);
}

function extractAnthropicOutput(data = {}) {
    const texts = [];
    const toolCalls = [];
    for (const part of Array.isArray(data.content) ? data.content : []) {
        if (part?.type === 'text' && part.text) {
            texts.push(part.text);
        }
        if (part?.type === 'tool_use') {
            const call = normalizeToolCall({
                id: part.id,
                name: part.name,
                arguments: part.input || {},
                provider: ANTHROPIC_PROVIDER
            });
            if (call) {
                toolCalls.push(call);
            }
        }
    }
    return {
        content: texts.join('\n').trim(),
        toolCalls
    };
}

async function callAnthropic(settings, payload, messages) {
    const invalid = validateProviderInput(settings, messages);
    if (invalid) {
        return invalid;
    }

    const converted = convertMessagesForAnthropic(messages, payload);
    const tools = mapToolsForAnthropic(payload.tools);
    const toolChoice = resolveToolChoice(payload);
    const body = {
        model: settings.model,
        max_tokens: Number(payload.maxTokens || payload.max_tokens || 4096),
        messages: converted.messages,
        temperature: normalizeTemperature(payload.temperature ?? settings.temperature)
    };

    if (converted.system) {
        body.system = converted.system;
    }
    if (tools.length) {
        body.tools = tools;
    }
    if (toolChoice?.name) {
        body.tool_choice = {
            type: 'tool',
            name: toolChoice.name
        };
    } else if (toolChoice?.mode === 'none') {
        body.tool_choice = { type: 'none' };
    }

    const result = await fetchJsonWithTimeout(
        buildAnthropicMessagesUrl(settings.baseUrl),
        {
            method: 'POST',
            headers: {
                ...buildJsonHeaders({ apiKey: settings.apiKey, bearer: false }),
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify(body)
        },
        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
        payload.abortSignal || payload.signal || null
    );

    if (!result.ok) {
        return {
            ok: false,
            code: result.code || 'provider_error',
            status: result.status,
            error: result.error,
            details: result.details
        };
    }

    const output = extractAnthropicOutput(result.data);
    if (!output.content && !output.toolCalls.length) {
        return {
            ok: false,
            code: 'empty_response',
            error: '模型接口返回为空。'
        };
    }
    return buildProviderResult(settings, result.data, output.content, output.toolCalls);
}

function convertMessagesForGemini(messages = []) {
    const systemParts = [];
    const contents = [];
    for (const message of messages) {
        if (message.role === 'system' || message.role === 'developer') {
            const text = contentToText(message.content);
            if (text) {
                systemParts.push({ text });
            }
            continue;
        }
        contents.push({
            role: message.role === 'assistant' ? 'model' : 'user',
            parts: convertContentForGemini(message.content)
        });
    }
    return {
        systemInstruction: systemParts.length ? { parts: systemParts } : null,
        contents
    };
}

function convertContentForGemini(content) {
    if (typeof content === 'string') {
        return [{ text: content }];
    }
    return (Array.isArray(content) ? content : [])
        .map((part) => {
            if (part.type === 'image_url') {
                const dataUrl = parseDataUrl(part.image_url?.url || part.url);
                if (!dataUrl) {
                    return {
                        text: '[Unsupported non-data image URL omitted for Gemini adapter]'
                    };
                }
                return {
                    inlineData: {
                        mimeType: dataUrl.mediaType,
                        data: dataUrl.data
                    }
                };
            }
            return {
                text: normalizeString(part.text || part.content)
            };
        })
        .filter((part) => part.text || part.inlineData);
}

function extractGeminiOutput(data = {}) {
    const texts = [];
    const toolCalls = [];
    const candidate = Array.isArray(data.candidates) ? data.candidates[0] : null;
    for (const part of Array.isArray(candidate?.content?.parts) ? candidate.content.parts : []) {
        if (part.text) {
            texts.push(part.text);
        }
        if (part.functionCall?.name) {
            const call = normalizeToolCall({
                id: part.functionCall.id || '',
                name: part.functionCall.name,
                arguments: part.functionCall.args || {},
                provider: GEMINI_PROVIDER
            });
            if (call) {
                toolCalls.push(call);
            }
        }
    }
    return {
        content: texts.join('\n').trim(),
        toolCalls
    };
}

async function callGemini(settings, payload, messages) {
    const invalid = validateProviderInput(settings, messages);
    if (invalid) {
        return invalid;
    }

    const converted = convertMessagesForGemini(messages);
    const tools = mapToolsForGemini(payload.tools);
    const toolChoice = resolveToolChoice(payload);
    const generationConfig = {
        temperature: normalizeTemperature(payload.temperature ?? settings.temperature)
    };
    const jsonSchema = normalizeJsonSchema(payload);
    if (jsonSchema) {
        generationConfig.responseMimeType = 'application/json';
        generationConfig.responseSchema = jsonSchema.schema;
    } else if (shouldRequestJson(payload)) {
        generationConfig.responseMimeType = 'application/json';
    }

    const body = {
        contents: converted.contents,
        generationConfig
    };
    if (converted.systemInstruction) {
        body.systemInstruction = converted.systemInstruction;
    }
    if (tools.length) {
        body.tools = tools;
    }
    if (toolChoice?.name) {
        body.toolConfig = {
            functionCallingConfig: {
                mode: 'ANY',
                allowedFunctionNames: [toolChoice.name]
            }
        };
    } else if (toolChoice?.mode === 'none') {
        body.toolConfig = {
            functionCallingConfig: { mode: 'NONE' }
        };
    }

    const result = await fetchJsonWithTimeout(
        buildGeminiGenerateContentUrl(settings.baseUrl, settings.model, settings.apiKey),
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(body)
        },
        normalizeTimeoutMs(payload.timeoutMs ?? settings.timeoutMs),
        payload.abortSignal || payload.signal || null
    );

    if (!result.ok) {
        return {
            ok: false,
            code: result.code || 'provider_error',
            status: result.status,
            error: result.error,
            details: result.details
        };
    }

    const output = extractGeminiOutput(result.data);
    if (!output.content && !output.toolCalls.length) {
        return {
            ok: false,
            code: 'empty_response',
            error: '模型接口返回为空。'
        };
    }
    return buildProviderResult(settings, result.data, output.content, output.toolCalls);
}

async function callDesktopLlmProvider(settings = {}, payload = {}) {
    return withProviderDiagnostics(payload, () => callDesktopLlmProviderInternal(settings, payload));
}

async function callDesktopLlmProviderInternal(settings = {}, payload = {}) {
    const resolvedSettings = getResolvedSettings(settings);
    const responseInputMessages = Array.isArray(payload.input) &&
        resolvedSettings.provider !== CODEX_MODEL_BRIDGE_PROVIDER
        ? responseItemsToChatMessages({
              instructions: payload.instructions,
              input: payload.input
          })
        : null;
    const messages = normalizeMessages(responseInputMessages || payload.messages);
    if (resolvedSettings.provider === AILIS_CLOUD_PROVIDER) {
        return callAilisCloud(resolvedSettings, payload, messages);
    }
    if (resolvedSettings.provider === CODEX_MODEL_BRIDGE_PROVIDER) {
        const result = await callCodexModelBridge(
            {
                ...resolvedSettings,
                codexEntrypoint: settings.codexEntrypoint,
                reasoningEffort: settings.reasoningEffort,
                codexConnectTimeoutMs: settings.codexConnectTimeoutMs,
                codexStreamIdleTimeoutMs: settings.codexStreamIdleTimeoutMs,
                codexProtocolAuditPath: settings.codexProtocolAuditPath,
                codexProtocolAuditMode: settings.codexProtocolAuditMode
            },
            {
                ...payload,
                signal: payload.abortSignal || payload.signal || null
            },
            messages
        );
        return result.ok
            ? { ...result, capabilities: getProviderCapabilities(resolvedSettings) }
            : result;
    }
    if (resolvedSettings.provider === OLLAMA_PROVIDER) {
        return callOllama(resolvedSettings, payload, messages);
    }
    if (resolvedSettings.provider === OPENAI_RESPONSES_PROVIDER) {
        return callOpenAiResponses(resolvedSettings, payload, messages);
    }
    if (resolvedSettings.provider === ANTHROPIC_PROVIDER) {
        return callAnthropic(resolvedSettings, payload, messages);
    }
    if (resolvedSettings.provider === GEMINI_PROVIDER) {
        return callGemini(resolvedSettings, payload, messages);
    }
    return callOpenAiCompatible(resolvedSettings, payload, messages);
}

function cloneProviderValue(value) {
    try {
        return JSON.parse(JSON.stringify(value));
    } catch {
        return null;
    }
}

function extractPortableSemanticMemory(content = '') {
    const text = normalizeString(content);
    if (!text) {
        return '';
    }
    const tagged = text.match(new RegExp(
        `<${PORTABLE_COMPACTION_TAG}[^>]*>([\\s\\S]*?)<\\/${PORTABLE_COMPACTION_TAG}>`,
        'i'
    ));
    const memory = normalizeString(tagged?.[1]);
    return memory.length >= 80 ? memory : '';
}

function latestPortableCompactionUserItem(input = []) {
    for (let index = input.length - 1; index >= 0; index -= 1) {
        const item = input[index];
        if (item?.type !== 'message' || normalizeString(item.role).toLowerCase() !== 'user') {
            continue;
        }
        const cloned = cloneProviderValue(item);
        if (cloned) {
            return cloned;
        }
    }
    return null;
}

function buildPortableCompactionOutputItems(input = [], memory = '') {
    const memoryItem = {
        type: 'message',
        role: 'developer',
        content: [{
            type: 'input_text',
            text: [
                `<${PORTABLE_COMPACTION_TAG} schema="ailis.semantic_task_memory.v1">`,
                'This is generated continuation memory for the same task, not a new user request.',
                memory,
                `</${PORTABLE_COMPACTION_TAG}>`
            ].join('\n')
        }]
    };
    const latestUserItem = latestPortableCompactionUserItem(input);
    return [memoryItem, latestUserItem].filter(Boolean);
}

const OLLAMA_PORTABLE_COMPACTION_BYTES_PER_TOKEN = 3;
const OLLAMA_PORTABLE_COMPACTION_SAFETY_TOKENS = 256;
const OLLAMA_PORTABLE_COMPACTION_HISTORY_OMISSION = '[AILIS compaction: older task history omitted to fit the Ollama context budget.]';

function portableCompactionToolPairType(item = {}) {
    if (['function_call', 'custom_tool_call', 'tool_search_call', 'local_shell_call'].includes(item.type)) {
        return 'call';
    }
    if (['function_call_output', 'custom_tool_call_output', 'tool_search_output'].includes(item.type)) {
        return 'output';
    }
    return '';
}

function portableCompactionOllamaItem(item = {}) {
    if (portableCompactionToolPairType(item) === 'call') {
        const args = typeof item.arguments === 'string'
            ? item.arguments
            : JSON.stringify(item.arguments || {});
        return {
            type: 'message',
            role: 'assistant',
            content: [{
                type: 'input_text',
                text: `Previous tool call (${item.call_id || 'unknown'}): ${item.name || 'tool'}\nArguments: ${args}`
            }]
        };
    }
    return item;
}

const OLLAMA_SOURCE_SNAPSHOT_TYPES = new Set([
    'permissions_snapshot',
    'runtime_environment_snapshot',
    'memory_snapshot'
]);
const OLLAMA_CONTEXT_ENVELOPE_FIELDS = new Set([
    'attached_files',
    'runtime_environment',
    'capability_catalog',
    'external_tool_exposure'
]);
const OLLAMA_VALID_CHECKPOINT_SCHEMAS = new Set([
    'ailis.session_context_checkpoint.v2',
    'ailis.semantic_context_checkpoint.v1'
]);

function parseOllamaContextEnvelope(item = {}) {
    const text = (Array.isArray(item.content) ? item.content : [])
        .map((part) => normalizeString(part?.text || part?.content))
        .filter(Boolean)
        .join('\n');
    try {
        const value = JSON.parse(text);
        return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch {
        return null;
    }
}

function filterOllamaContextEnvelope(item = {}, activeCategories = []) {
    const envelope = parseOllamaContextEnvelope(item);
    if (!envelope) {
        return { item, unknown: true };
    }
    const active = new Set(activeCategories);
    const knownFields = [...OLLAMA_CONTEXT_ENVELOPE_FIELDS];
    for (const field of knownFields) {
        if (Object.hasOwn(envelope, field) && !active.has(field)) {
            delete envelope[field];
        }
    }
    const remainingCategories = knownFields.filter((field) => Object.hasOwn(envelope, field));
    const hasUnknownFields = Object.keys(envelope).some((key) => key !== 'type' && !OLLAMA_CONTEXT_ENVELOPE_FIELDS.has(key));
    if (!remainingCategories.length && !hasUnknownFields) {
        return { item: null, unknown: false };
    }
    const content = Array.isArray(item.content) ? item.content.map((part) => ({ ...part })) : [];
    const textPart = content.find((part) => part?.type === 'input_text' || typeof part?.text === 'string');
    if (!textPart) {
        return { item, unknown: true };
    }
    textPart.text = JSON.stringify(envelope);
    return {
        item: { ...item, content },
        unknown: hasUnknownFields
    };
}

function buildOllamaPortableCompactionInput(
    input = [],
    instructions = '',
    payload = {},
    budgetBytes = Infinity,
    currentTurnId = ''
) {
    const latestUser = latestPortableCompactionUserItem(input);
    const latestUserIndex = latestUser
        ? input.findLastIndex((item) => item?.type === 'message' && normalizeString(item.role).toLowerCase() === 'user')
        : -1;

    const latestBySource = new Map();
    const latestByEnvelopeCategory = new Map();
    let latestValidCheckpointIndex = -1;
    let latestByTurnSource = new Map();
    input.forEach((item, index) => {
        const source = contextSourceOf(item);
        if (source === 'unified_turn_context' || source === 'ephemeral_developer') {
            latestByTurnSource.set(source, index);
        }
        if (OLLAMA_SOURCE_SNAPSHOT_TYPES.has(source)) {
            latestBySource.set(source, index);
        }
        if (source === 'session_checkpoint') {
            const metadata = contextSourceMetadataOf(item);
            if (metadata.valid === true && OLLAMA_VALID_CHECKPOINT_SCHEMAS.has(metadata.schema)) {
                latestValidCheckpointIndex = index;
            }
        }
        if (source === 'context_envelope') {
            for (const category of contextSourceMetadataOf(item).categories || []) {
                if (typeof category === 'string') {
                    latestByEnvelopeCategory.set(category, index);
                }
            }
        }
    });
    const latestRuntimeIndex = Math.max(
        latestBySource.get('runtime_environment_snapshot') ?? -1,
        latestByEnvelopeCategory.get('runtime_environment') ?? -1
    );
    const sourceReasons = new Map();
    const preparedInput = input.map((item, index) => {
        const source = contextSourceOf(item);
        const metadata = contextSourceMetadataOf(item);
        if (OLLAMA_SOURCE_SNAPSHOT_TYPES.has(source)) {
            if (latestBySource.get(source) !== index) {
                sourceReasons.set(index, `superseded_${source}`);
                return null;
            }
            sourceReasons.set(index, `latest_${source}`);
            return item;
        }
        if (source === 'session_checkpoint') {
            if (metadata.valid !== true || !OLLAMA_VALID_CHECKPOINT_SCHEMAS.has(metadata.schema)) {
                sourceReasons.set(index, 'unclassified_checkpoint_preserved');
                return item;
            }
            if (latestValidCheckpointIndex !== index) {
                sourceReasons.set(index, 'superseded_session_checkpoint');
                return null;
            }
            sourceReasons.set(index, 'latest_valid_session_checkpoint');
            return item;
        }
        if (source === 'unified_turn_context' || source === 'ephemeral_developer') {
            const isCurrentTurn = currentTurnId
                ? metadata.turnId === currentTurnId
                : latestByTurnSource.get(source) === index;
            if (isCurrentTurn) {
                sourceReasons.set(index, `current_${source}`);
                return item;
            }
            sourceReasons.set(index, `stale_${source}_omitted`);
            return null;
        }
        if (source === 'context_envelope') {
            const categories = Array.isArray(metadata.categories) ? metadata.categories : [];
            const activeCategories = categories.filter((category) => {
                if (!OLLAMA_CONTEXT_ENVELOPE_FIELDS.has(category)) {
                    return true;
                }
                if (category === 'attached_files') {
                    if (!metadata.turnId) {
                        return true;
                    }
                    return currentTurnId
                        ? metadata.turnId === currentTurnId
                        : latestByEnvelopeCategory.get(category) === index;
                }
                if (category === 'runtime_environment') {
                    return latestRuntimeIndex === index;
                }
                return latestByEnvelopeCategory.get(category) === index;
            });
            const filtered = filterOllamaContextEnvelope(item, activeCategories);
            if (!filtered.item) {
                sourceReasons.set(index, 'stale_context_envelope_omitted');
                return null;
            }
            sourceReasons.set(index, activeCategories.length
                ? `current_context_envelope:${activeCategories.join(',')}`
                : 'unknown_context_fields_preserved');
            return filtered.item;
        }
        return item;
    });
    const validIndexes = new Set(preparedInput
        .map((item, index) => item ? index : -1)
        .filter((index) => index >= 0));
    const fixedIndexes = new Set();
    if (latestUserIndex >= 0) fixedIndexes.add(latestUserIndex);
    for (const index of validIndexes) {
        const item = input[index];
        const source = contextSourceOf(item);
        const metadata = contextSourceMetadataOf(item);
        if (source === 'permissions_snapshot' || source === 'runtime_environment_snapshot' ||
            source === 'memory_snapshot' || source === 'session_checkpoint') {
            fixedIndexes.add(index);
            continue;
        }
        if (source === 'context_envelope' && sourceReasons.get(index)?.startsWith('current_context_envelope:')) {
            fixedIndexes.add(index);
            continue;
        }
        if (['system', 'developer'].includes(normalizeString(item?.role).toLowerCase()) && source === 'unclassified') {
            fixedIndexes.add(index);
            sourceReasons.set(index, 'unclassified_system_or_developer_preserved');
            continue;
        }
        if (source === 'session_checkpoint' && metadata.valid !== true) {
            fixedIndexes.add(index);
        }
    }

    const outputsByCallId = new Map();
    input.forEach((item, index) => {
        if (!validIndexes.has(index) || portableCompactionToolPairType(item) !== 'output' || !callIdOf(item)) {
            return;
        }
        const callId = callIdOf(item);
        const indices = outputsByCallId.get(callId) || [];
        indices.push(index);
        outputsByCallId.set(callId, indices);
    });
    const pairedIndexes = new Set();
    const candidates = [];
    input.forEach((item, index) => {
        if (!validIndexes.has(index) || fixedIndexes.has(index)) {
            return;
        }
        const pairType = portableCompactionToolPairType(item);
        if (pairType === 'output') {
            return;
        }
        if (pairType === 'call') {
            const outputIndexes = outputsByCallId.get(callIdOf(item)) || [];
            const outputIndex = outputIndexes.find((candidate) => candidate > index && !pairedIndexes.has(candidate));
            if (outputIndex === undefined) {
                return;
            }
            pairedIndexes.add(index);
            pairedIndexes.add(outputIndex);
            candidates.push({ indexes: [index, outputIndex], lastIndex: outputIndex });
            return;
        }
        candidates.push({ indexes: [index], lastIndex: index });
    });
    candidates.sort((left, right) => right.lastIndex - left.lastIndex);

    const compactionRequest = {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: PORTABLE_COMPACTION_REQUEST }]
    };
    const fixedInput = [...fixedIndexes].sort((a, b) => a - b).map((index) => preparedInput[index]);
    const compactionPayload = {
        ...payload,
        jsonMode: false,
        expectJson: false,
        responseFormat: null
    };
    const transformedCandidate = (item) => convertMessagesForOllama(
        responseItemsToChatMessages({
            input: [portableCompactionOllamaItem(item)]
        }),
        compactionPayload
    );
    const transformedMessageBytes = (messages) => messages.reduce(
        (total, message) => total + Buffer.byteLength(JSON.stringify(message), 'utf8'),
        0
    );
    const instructionsMessages = convertMessagesForOllama(
        responseItemsToChatMessages({ instructions }),
        compactionPayload
    );
    const compactionRequestMessages = transformedCandidate(compactionRequest);
    const measure = (selectedIndexes, includeOmissionMarker) => {
        const selectedInput = preparedInput
            .filter((item, index) => item && (fixedIndexes.has(index) || selectedIndexes.has(index)))
            .map(portableCompactionOllamaItem);
        if (includeOmissionMarker) {
            selectedInput.push({
                type: 'message',
                role: 'developer',
                content: [{ type: 'input_text', text: OLLAMA_PORTABLE_COMPACTION_HISTORY_OMISSION }]
            });
        }
        const messages = convertMessagesForOllama(responseItemsToChatMessages({
            instructions,
            input: [...selectedInput, compactionRequest]
        }), compactionPayload);
        return Buffer.byteLength(JSON.stringify(messages), 'utf8');
    };
    const selectedIndexes = new Set();
    const historyIndexes = [...validIndexes].filter((index) => !fixedIndexes.has(index));
    const hasOmittedInput = (selected = selectedIndexes) =>
        input.some((_, index) => !validIndexes.has(index) ||
            (!fixedIndexes.has(index) && !selected.has(index)));
    let estimatedInputBytes = measure(selectedIndexes, hasOmittedInput());
    const buildDiagnostics = (requiredInputOverBudget = false) => {
        const candidateByIndex = new Map();
        for (const candidate of candidates) {
            for (const index of candidate.indexes) {
                candidateByIndex.set(index, candidate);
            }
        }
        const itemDiagnostics = input.map((item, index) => {
            const preparedItem = preparedInput[index];
            const messages = transformedCandidate(preparedItem || item);
            const pairType = portableCompactionToolPairType(item);
            const pairCandidate = candidateByIndex.get(index);
            const retained = fixedIndexes.has(index) || selectedIndexes.has(index);
            const retentionReason = sourceReasons.get(index) && !preparedItem
                ? sourceReasons.get(index)
                : index === latestUserIndex
                ? 'latest_user_request'
                : fixedIndexes.has(index)
                    ? sourceReasons.get(index) || 'unclassified_system_or_developer_preserved'
                    : pairType && !pairCandidate
                        ? pairType === 'call' ? 'omitted_unpaired_tool_call' : 'omitted_unpaired_tool_output'
                        : requiredInputOverBudget
                            ? 'omitted_required_input_already_exceeds_budget'
                            : retained
                                ? pairType ? 'retained_complete_tool_call_pair' : 'retained_recent_history'
                                : pairType ? 'omitted_complete_tool_pair_did_not_fit' : 'omitted_history_did_not_fit';
            return {
                index,
                role: normalizeString(item?.role, 'omitted'),
                ollamaRole: messages.map((message) => message.role).join(',') || 'omitted',
                type: normalizeString(item?.type, 'unknown'),
                source: contextSourceOf(item),
                sourceMetadata: contextSourceMetadataOf(item),
                transformedUtf8Bytes: transformedMessageBytes(messages),
                originalTransformedUtf8Bytes: preparedItem && preparedItem !== item
                    ? transformedMessageBytes(transformedCandidate(item))
                    : undefined,
                retained,
                retentionReason,
                ...(item?.call_id ? { callId: item.call_id } : {})
            };
        });
        const diagnostics = [{
            index: 'instructions',
            role: 'system',
            ollamaRole: instructionsMessages.map((message) => message.role).join(',') || 'omitted',
            type: 'instructions',
            transformedUtf8Bytes: transformedMessageBytes(instructionsMessages),
            retained: Boolean(instructionsMessages.length),
            retentionReason: instructionsMessages.length ? 'provider_instructions' : 'empty_instructions'
        }, ...itemDiagnostics];
        if (hasOmittedInput()) {
            diagnostics.push({
                index: 'history_omission_marker',
                role: 'developer',
                ollamaRole: 'system',
                type: 'history_omission_marker',
                transformedUtf8Bytes: Buffer.byteLength(JSON.stringify({
                    role: 'system',
                    content: OLLAMA_PORTABLE_COMPACTION_HISTORY_OMISSION
                }), 'utf8'),
                retained: true,
                retentionReason: 'explicit_omission_marker'
            });
        }
        diagnostics.push({
            index: 'compaction_request',
            role: 'user',
            ollamaRole: compactionRequestMessages.map((message) => message.role).join(',') || 'omitted',
            type: 'compaction_request',
            transformedUtf8Bytes: transformedMessageBytes(compactionRequestMessages),
            retained: true,
            retentionReason: 'required_compaction_instruction'
        });
        return diagnostics;
    };
    if (estimatedInputBytes > budgetBytes) {
        return {
            ok: false,
            code: 'portable_compaction_required_input_exceeds_budget',
            error: 'The current user request and required compaction instructions exceed the Ollama portable compaction input budget; the latest request was not truncated.',
            estimatedInputBytes,
            retainedInputCount: fixedInput.length,
            croppedInputCount: input.length - fixedInput.length,
            diagnostics: buildDiagnostics(true)
        };
    }
    for (const candidate of candidates) {
        const trialIndexes = new Set([...selectedIndexes, ...candidate.indexes]);
        const omitted = hasOmittedInput(trialIndexes);
        const trialBytes = measure(trialIndexes, omitted);
        if (trialBytes <= budgetBytes) {
            candidate.indexes.forEach((index) => selectedIndexes.add(index));
            estimatedInputBytes = trialBytes;
        }
    }
    const retainedInput = preparedInput
        .filter((item, index) => item && (fixedIndexes.has(index) || selectedIndexes.has(index)))
        .map(portableCompactionOllamaItem);
    const croppedInputCount = input.length - fixedIndexes.size - selectedIndexes.size;
    if (croppedInputCount > 0) {
        retainedInput.push({
            type: 'message',
            role: 'developer',
            content: [{ type: 'input_text', text: OLLAMA_PORTABLE_COMPACTION_HISTORY_OMISSION }]
        });
    }
    return {
        ok: true,
        input: [...retainedInput, compactionRequest],
        estimatedInputBytes,
        retainedInputCount: fixedIndexes.size + selectedIndexes.size,
        croppedInputCount,
        diagnostics: buildDiagnostics(false)
    };
}

async function compactPortableSemanticMemory(settings = {}, payload = {}) {
    if (!Array.isArray(payload.input) || !payload.input.length) {
        return { ok: false, code: 'empty_compaction_input', error: 'AILIS compaction input is empty.' };
    }
    const resolvedSettings = getResolvedSettings(settings);
    let compactionInput;
    let ollamaBudget = null;
    if (resolvedSettings.provider === OLLAMA_PROVIDER) {
        const contextWindowTokens = normalizeOllamaNumCtx(
            payload.numCtx ?? payload.num_ctx ?? payload.contextWindowTokens ?? payload.context_window_tokens ??
            resolvedSettings.contextWindowTokens ?? 4096
        ) || 4096;
        const outputTokens = normalizeOllamaNumPredict(
            payload.numPredict ?? payload.num_predict ?? payload.maxTokens ?? payload.max_tokens ?? 4096
        ) || 4096;
        const calculatedInputByteBudget = Math.max(
            0,
            Math.floor(contextWindowTokens) - outputTokens - OLLAMA_PORTABLE_COMPACTION_SAFETY_TOKENS
        ) * OLLAMA_PORTABLE_COMPACTION_BYTES_PER_TOKEN;
        const budgetBytes = Math.min(
            calculatedInputByteBudget,
            OLLAMA_PORTABLE_COMPACTION_MAX_INPUT_BYTES
        );
        const compactionInstructions = OLLAMA_PORTABLE_COMPACTION_INSTRUCTIONS;
        const budgetedInput = buildOllamaPortableCompactionInput(
            payload.input,
            compactionInstructions,
            payload,
            budgetBytes,
            normalizeString(payload.turnId || payload.turn_id)
        );
        ollamaBudget = {
            rawMessageCount: payload.input.length,
            retainedMessageCount: budgetedInput.retainedInputCount || 0,
            croppedMessageCount: budgetedInput.croppedInputCount || payload.input.length,
            estimatedInputBytes: budgetedInput.estimatedInputBytes || 0,
            budgetLimitBytes: budgetBytes,
            calculatedInputByteBudget,
            contextWindowTokens,
            reservedOutputTokens: outputTokens,
            candidates: budgetedInput.diagnostics || []
        };
        console.info('[AILIS Ollama Portable Compaction Budget]', ollamaBudget);
        if (!budgetedInput.ok) {
            return {
                ok: false,
                code: budgetedInput.code,
                error: budgetedInput.error,
                details: ollamaBudget
            };
        }
        compactionInput = budgetedInput.input;
    } else {
        compactionInput = [
            ...payload.input.map(cloneProviderValue).filter(Boolean),
            {
                type: 'message',
                role: 'user',
                content: [{ type: 'input_text', text: PORTABLE_COMPACTION_REQUEST }]
            }
        ];
    }
    const response = await callDesktopLlmProvider(settings, {
        ...payload,
        ...(resolvedSettings.provider === OLLAMA_PROVIDER
            ? {
                  instructions: OLLAMA_PORTABLE_COMPACTION_INSTRUCTIONS,
                  ailisOllamaRequestKind: 'portable_compaction'
              }
            : {}),
        input: compactionInput,
        messages: undefined,
        toolChoice: 'none',
        tool_choice: 'none',
        jsonMode: false,
        expectJson: false,
        responseFormat: null,
        onTextDelta: null,
        temperature: 0,
        maxTokens: payload.maxTokens || payload.max_tokens || 4096
    });
    if (!response.ok) {
        return {
            ...response,
            code: response.code || 'portable_compaction_error'
        };
    }
    if (Array.isArray(response.toolCalls) && response.toolCalls.length) {
        return {
            ok: false,
            code: 'portable_compaction_called_tool',
            error: 'Semantic compaction attempted a tool call instead of returning continuation memory.',
            provider: response.provider,
            model: response.model,
            usage: response.usage || null
        };
    }
    const memory = extractPortableSemanticMemory(response.content);
    if (!memory) {
        return {
            ok: false,
            code: 'invalid_portable_compaction_output',
            error: 'Semantic compaction returned no valid continuation-memory wrapper.',
            provider: response.provider,
            model: response.model,
            usage: response.usage || null
        };
    }
    const outputItems = buildPortableCompactionOutputItems(payload.input, memory);
    return {
        ok: true,
        provider: response.provider,
        model: response.model,
        outputItems,
        usage: response.usage || null,
        responseId: normalizeString(
            response.responseId || response.providerMessage?.responseId
        ),
        summary: memory,
        sourceInputItemCount: payload.input.length,
        retainedInputItemCount: outputItems.length,
        providerMessage: {
            ...(response.providerMessage || {}),
            transport: 'portable_semantic_summary',
            compactionSchema: 'ailis.semantic_task_memory.v1',
            opaque: false
        }
    };
}

async function compactDesktopLlmProvider(settings = {}, payload = {}) {
    const resolvedSettings = getResolvedSettings(settings);
    const requestedMode = normalizeString(
        payload.compactionMode ||
            payload.compaction_mode ||
            settings.compactionMode ||
            settings.compaction_mode ||
            process.env.AILIS_CONTEXT_COMPACTION_MODE,
        PORTABLE_COMPACTION_MODE
    ).toLowerCase();
    if (requestedMode !== NATIVE_COMPACTION_MODE) {
        return compactPortableSemanticMemory(settings, payload);
    }
    if (resolvedSettings.provider === CODEX_MODEL_BRIDGE_PROVIDER) {
        return compactCodexModelBridge(
            {
                ...resolvedSettings,
                codexEntrypoint: settings.codexEntrypoint,
                reasoningEffort: settings.reasoningEffort,
                codexHome: settings.codexHome,
                codexProxyUrl: settings.codexProxyUrl,
                codexConnectTimeoutMs: settings.codexConnectTimeoutMs,
                codexStreamIdleTimeoutMs: settings.codexStreamIdleTimeoutMs,
                codexProtocolAuditPath: settings.codexProtocolAuditPath,
                codexProtocolAuditMode: settings.codexProtocolAuditMode
            },
            payload
        );
    }
    if (resolvedSettings.provider === OPENAI_RESPONSES_PROVIDER) {
        return compactOpenAiResponses({
            ...resolvedSettings,
            reasoningEffort: settings.reasoningEffort
        }, payload);
    }
    return {
        ok: false,
        code: 'provider_compaction_unsupported',
        error: `Provider ${resolvedSettings.provider} does not expose native Responses compaction.`
    };
}

function buildHealthJsonMessages() {
    return [
        {
            role: 'system',
            content: 'You are a provider health checker. Return JSON only.'
        },
        {
            role: 'user',
            content: 'Return exactly {"ok":true,"kind":"json"} as JSON.'
        }
    ];
}

function buildHealthToolSpec() {
    return {
        name: 'ailis_health_echo',
        description: 'Echo a short health-check payload for tool-call verification.',
        parameters: {
            type: 'object',
            additionalProperties: false,
            properties: {
                ok: { type: 'boolean' },
                kind: { type: 'string' }
            },
            required: ['ok', 'kind']
        },
        strict: true
    };
}

function normalizeHealthCheck(ok, extra = {}) {
    return {
        ok: Boolean(ok),
        ...extra
    };
}

async function runHealthCheckStep(settings, payload) {
    const result = await callDesktopLlmProvider(settings, payload);
    if (!result.ok) {
        return normalizeHealthCheck(false, {
            code: result.code || 'provider_error',
            status: result.status,
            error: result.error || 'Provider check failed'
        });
    }
    return normalizeHealthCheck(true, {
        provider: result.provider,
        model: result.model,
        contentPreview: normalizeString(result.content).slice(0, 120),
        usage: result.usage || null,
        toolCalls: (result.toolCalls || []).map((call) => ({
            name: call.name,
            arguments: call.arguments
        }))
    });
}

async function checkDesktopLlmProvider(settings = {}, options = {}) {
    const resolvedSettings = getResolvedSettings(settings);
    const capabilities = getProviderCapabilities(resolvedSettings);
    const timeoutMs = normalizeTimeoutMs(options.timeoutMs || resolvedSettings.timeoutMs, 20000);
    const result = {
        ok: false,
        provider: resolvedSettings.provider,
        model: resolvedSettings.model,
        baseUrl: resolvedSettings.baseUrl,
        capabilities,
        checks: {}
    };

    result.checks.basic = await runHealthCheckStep(resolvedSettings, {
        timeoutMs,
        temperature: 0,
        maxTokens: resolvedSettings.provider === OLLAMA_PROVIDER ? 16 : undefined,
        messages: [
            { role: 'system', content: 'You are a health checker.' },
            { role: 'user', content: 'Reply with exactly OK.' }
        ]
    });

    result.checks.json = await runHealthCheckStep(resolvedSettings, {
        timeoutMs,
        temperature: 0,
        maxTokens: resolvedSettings.provider === OLLAMA_PROVIDER ? 48 : undefined,
        jsonMode: true,
        messages: buildHealthJsonMessages()
    });
    const parsedJson = safeJsonParse(result.checks.json.contentPreview || '');
    result.checks.json.parsed = Boolean(parsedJson?.ok === true);
    result.checks.json.ok = Boolean(result.checks.json.ok && result.checks.json.parsed);

    if (options.includeToolCall !== false && capabilities.nativeToolCalling) {
        result.checks.toolCalling = await runHealthCheckStep(resolvedSettings, {
            timeoutMs,
            temperature: 0,
            tools: [buildHealthToolSpec()],
            toolChoice: { name: 'ailis_health_echo', required: true },
            messages: [
                { role: 'system', content: 'Use the provided tool for this health check.' },
                { role: 'user', content: 'Call ailis_health_echo with {"ok":true,"kind":"tool"}.' }
            ]
        });
        result.checks.toolCalling.ok = Boolean(
            result.checks.toolCalling.ok &&
                result.checks.toolCalling.toolCalls?.some((call) => call.name === 'ailis_health_echo')
        );
    } else {
        result.checks.toolCalling = normalizeHealthCheck(false, {
            skipped: true,
            reason: 'provider_capability_table_marks_tool_calling_unavailable'
        });
    }

    if (options.includeVision !== false && (capabilities.vision ||
        (capabilities.visionRouting === 'server-managed' && capabilities.vision === null) || options.forceVision === true)) {
        result.checks.vision = await runHealthCheckStep(resolvedSettings, {
            timeoutMs,
            temperature: 0,
            jsonMode: true,
            messages: [
                {
                    role: 'system',
                    content: 'You are a vision model health checker. Return JSON only.'
                },
                {
                    role: 'user',
                    content: [
                        { type: 'text', text: 'This is a tiny PNG. Return {"ok":true,"kind":"vision"} as JSON.' },
                        {
                            type: 'image_url',
                            image_url: { url: ONE_PIXEL_PNG_DATA_URL }
                        }
                    ]
                }
            ]
        });
        const parsedVision = safeJsonParse(result.checks.vision.contentPreview || '');
        result.checks.vision.parsed = Boolean(parsedVision?.ok === true);
        result.checks.vision.ok = Boolean(result.checks.vision.ok && result.checks.vision.parsed);
    } else {
        result.checks.vision = normalizeHealthCheck(false, {
            skipped: true,
            reason: 'provider_or_model_capability_table_marks_vision_unavailable'
        });
    }

    result.ok = Boolean(result.checks.basic.ok && result.checks.json.ok);
    result.summary = [
        result.ok ? '模型基础调用与 JSON 输出可用' : '模型基础调用或 JSON 输出未通过',
        result.checks.toolCalling?.ok ? '原生 tool calling 可用' : '原生 tool calling 未确认',
        result.checks.vision?.ok ? '视觉输入可用' : '视觉输入未确认'
    ].join('；');
    return result;
}

module.exports = {
    AILIS_CLOUD_PROVIDER,
    ANTHROPIC_PROVIDER,
    CODEX_MODEL_BRIDGE_PROVIDER,
    DEFAULT_PROVIDER,
    DEFAULT_PROVIDER_BASE_URLS,
    DEFAULT_PROVIDER_MODELS,
    GEMINI_PROVIDER,
    OLLAMA_PROVIDER,
    OPENAI_COMPATIBLE_PROVIDER,
    OPENAI_RESPONSES_PROVIDER,
    PROVIDER_CAPABILITY_TABLE,
    PROVIDER_OPTIONS,
    VLLM_PROVIDER,
    buildAnthropicMessagesUrl,
    buildAilisCloudSessionUrl,
    buildChatCompletionsUrl,
    buildGeminiGenerateContentUrl,
    buildOllamaChatUrl,
    buildResponsesCompactUrl,
    buildResponsesUrl,
    callDesktopLlmProvider,
    compactDesktopLlmProvider,
    classifyFetchFailure,
    checkDesktopLlmProvider,
    getDefaultProviderBaseUrl,
    getDefaultProviderModel,
    getProviderCapabilities,
    normalizeBaseUrl,
    normalizeMessages,
    normalizeProvider,
    normalizeTemperature,
    normalizeTimeoutMs
};
