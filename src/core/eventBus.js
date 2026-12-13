/**
 * Minimal publish/subscribe hub. The simulation emits events (a log entry, a
 * birth, a possessed character dying...) and any number of listeners — the
 * UI, tests, a headless reporter — can react without the engine knowing
 * about them.
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();
  }

  /** Subscribe. Use '*' to receive every event. Returns an unsubscribe fn. */
  on(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
    return () => this.off(type, handler);
  }

  off(type, handler) {
    this.listeners.get(type)?.delete(handler);
  }

  emit(type, payload) {
    for (const handler of this.listeners.get(type) ?? []) handler(payload);
    for (const handler of this.listeners.get('*') ?? []) handler(type, payload);
  }
}
