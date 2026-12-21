// Translate prose only. Examples, links and article identifiers must stay byte-for-byte stable.
const structuralKeys = new Set(['code', 'id', 'lang', 'to', 'tone', 'type']);

export function translator(messages) {
    return function translate(value) {
        if (typeof value === 'string') return messages.get(value) ?? value;
        if (Array.isArray(value)) return value.map(translate);
        if (!value || typeof value !== 'object') return value;
        return Object.fromEntries(Object.entries(value).map(([key, child]) => [
            key,
            structuralKeys.has(key) ? child : translate(child),
        ]));
    };
}
