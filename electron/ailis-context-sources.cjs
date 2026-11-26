'use strict';

const CONTEXT_SOURCE_FIELD = 'ailis_context_source';
const CONTEXT_SOURCE_METADATA_FIELD = 'ailis_context_source_metadata';
const KNOWN_CONTEXT_ENVELOPE_FIELDS = new Set([
    'attached_files',
    'runtime_environment',
    'capability_catalog',
    'external_tool_exposure'
]);
const KNOWN_CHECKPOINT_SCHEMAS = new Set([
    'ailis.session_context_checkpoint.v2',
    'ailis.semantic_context_checkpoint.v1'
]);

function itemText(item = {}) {
    return (Array.isArray(item?.content) ? item.content : [])
        .map((part) => typeof part?.text === 'string' ? part.text : '')
        .filter(Boolean)
        .join('\n');
}

function describeContextSource(item = {}) {
    if (typeof item?.[CONTEXT_SOURCE_FIELD] === 'string') {
        return {
            source: item[CONTEXT_SOURCE_FIELD],
            metadata: contextSourceMetadataOf(item)
        };
    }
    if (item?.type !== 'message') {
        return { source: 'unclassified', metadata: {} };
    }
    const text = itemText(item);
    if (text.startsWith('<memory_context>')) {
        return { source: 'memory_snapshot', metadata: { legacy: true } };
    }
    if (text.startsWith('<permissions instructions>\n') && text.endsWith('</permissions instructions>')) {
        return { source: 'permissions_snapshot', metadata: { legacy: true } };
    }
    const checkpointMatch = text.match(/<ailis_(context|session)_checkpoint>\s*([\s\S]*?)\s*<\/ailis_\1_checkpoint>/i);
    if (checkpointMatch) {
        try {
            const checkpoint = JSON.parse(checkpointMatch[2]);
            if (KNOWN_CHECKPOINT_SCHEMAS.has(checkpoint?.schema)) {
                return {
                    source: 'session_checkpoint',
                    metadata: { schema: checkpoint.schema, valid: true, legacy: true }
                };
            }
        } catch {
            return { source: 'unclassified', metadata: {} };
        }
        return { source: 'unclassified', metadata: {} };
    }
    try {
        const envelope = JSON.parse(text);
        if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
            return { source: 'unclassified', metadata: {} };
        }
        if (
            ['runtime_environment', 'runtime_environment_update'].includes(envelope.type) &&
            envelope.runtime_environment && typeof envelope.runtime_environment === 'object'
        ) {
            return { source: 'runtime_environment_snapshot', metadata: { legacy: true } };
        }
        if (envelope.type === 'unified_turn_context' &&
            typeof envelope.turn_id === 'string' && typeof envelope.text === 'string') {
            return {
                source: 'unified_turn_context',
                metadata: { turnId: envelope.turn_id, legacy: true }
            };
        }
        const categories = [...KNOWN_CONTEXT_ENVELOPE_FIELDS].filter((field) =>
            Object.prototype.hasOwnProperty.call(envelope, field)
        );
        if (envelope.type === 'context' && categories.length) {
            return { source: 'context_envelope', metadata: { categories, legacy: true } };
        }
    } catch {
        return { source: 'unclassified', metadata: {} };
    }
    return { source: 'unclassified', metadata: {} };
}

function markContextSource(item, source, metadata = {}) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return item;
    }
    return {
        ...item,
        [CONTEXT_SOURCE_FIELD]: String(source || 'unclassified'),
        ...(metadata && Object.keys(metadata).length
            ? { [CONTEXT_SOURCE_METADATA_FIELD]: { ...metadata } }
            : {})
    };
}

function contextSourceOf(item = {}) {
    return describeContextSource(item).source;
}

function contextSourceMetadataOf(item = {}) {
    if (typeof item?.[CONTEXT_SOURCE_FIELD] !== 'string') {
        return describeContextSource(item).metadata;
    }
    const metadata = item?.[CONTEXT_SOURCE_METADATA_FIELD];
    return metadata && typeof metadata === 'object' && !Array.isArray(metadata)
        ? metadata
        : {};
}

function stripContextSourceMetadata(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return item;
    }
    const {
        [CONTEXT_SOURCE_FIELD]: _source,
        [CONTEXT_SOURCE_METADATA_FIELD]: _metadata,
        ...wireItem
    } = item;
    return wireItem;
}

module.exports = {
    CONTEXT_SOURCE_FIELD,
    CONTEXT_SOURCE_METADATA_FIELD,
    markContextSource,
    describeContextSource,
    contextSourceOf,
    contextSourceMetadataOf,
    stripContextSourceMetadata
};
