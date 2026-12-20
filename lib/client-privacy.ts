export const SESSION_ENDED_EVENT = 'dx:session-ended';

const PRIVATE_SESSION_KEYS = [
  'dx:coin-transfer:pending:v1',
  'dx:store:checkout:v1',
  'dx.chat.draft.tab.v1',
] as const;

const PRIVATE_LOCAL_PREFIXES = [
  'dx.chat.draft.v1.',
  'dx.chat.paper.v1.',
] as const;

// Accessing the storage property itself may throw before any method is called.
export function browserStorage(name: 'sessionStorage' | 'localStorage'): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window[name];
  } catch {
    return undefined;
  }
}

/**
 * Remove account-scoped drafts, paper choices, and payment/transfer idempotency
 * keys from browser storage. Public appearance preferences are preserved.
 */
export function clearPrivateClientState(
  sessionStore: Storage | undefined = browserStorage('sessionStorage'),
  localStore: Storage | undefined = browserStorage('localStorage'),
): void {
  try {
    if (sessionStore) {
      for (const key of PRIVATE_SESSION_KEYS) sessionStore.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted browsing modes.
  }

  try {
    if (localStore) {
      const toRemove: string[] = [];
      for (let i = 0; i < localStore.length; i += 1) {
        const key = localStore.key(i);
        if (key && PRIVATE_LOCAL_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          toRemove.push(key);
        }
      }
      for (const key of toRemove) localStore.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted browsing modes.
  }
}

export function notifySessionEnded(): void {
  clearPrivateClientState();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
  }
}
