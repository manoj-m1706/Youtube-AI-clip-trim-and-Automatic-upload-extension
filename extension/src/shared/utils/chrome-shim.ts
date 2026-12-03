/**
 * Chrome API type shim for TypeScript
 * Provides proper typing for chrome.* APIs used in the extension
 */

// Export global chrome reference if available
const _chrome = typeof globalThis !== 'undefined' && 'chrome' in globalThis ? (globalThis as any).chrome : {};
export { _chrome as chrome };