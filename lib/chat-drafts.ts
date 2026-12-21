import { isCommunityUuid } from './community-security.ts';

export const CHAT_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const CHAT_DRAFT_MAX_CODE_POINTS = 4000;
export const CHAT_DRAFT_MAX_PER_CONVERSATION = 5;
export const CHAT_DRAFT_TAB_SESSION_KEY = 'dx.chat.draft.tab.v1';
const PREFIX = 'dx.chat.draft.v1.';

export const CHAT_DRAFT_TAB_CHANNEL = 'dx.chat.draft.tab.channel.v1';

type SessionStorageLike = Pick<Storage, 'getItem' | 'setItem'>;
type DraftTabChannel = {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  close(): void;
};

export type ChatDraftTabIdentity = { tabId: string; close(): void };

/**
 * sessionStorage can be cloned when a tab is duplicated or opened with an opener.
 * A short BroadcastChannel handshake detects another live page using the same id.
 * The channel remains open for the page lifetime so later tabs can detect it too.
 */
export async function claimChatDraftTabIdentity(
  session: SessionStorageLike,
  channelFactory: (name: string) => DraftTabChannel,
  randomId: () => string,
  probeWaitMs = 60,
  signal?: AbortSignal,
): Promise<ChatDraftTabIdentity> {
  signal?.throwIfAborted();
  let tabId = session.getItem(CHAT_DRAFT_TAB_SESSION_KEY) || '';
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(tabId)) tabId = randomId();
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(tabId)) throw new Error('Unable to create a valid chat draft tab id');

  let channel: DraftTabChannel;
  try { channel = channelFactory(CHAT_DRAFT_TAB_CHANNEL); }
  catch {
    // Keep draft recovery available in browsers where BroadcastChannel is blocked.
    session.setItem(CHAT_DRAFT_TAB_SESSION_KEY, tabId);
    return { tabId, close() {} };
  }
  const nonce = randomId();
  let collision = false;
  const listener = (event: MessageEvent) => {
    const message = event.data as { type?: string; tabId?: string; nonce?: string; targetNonce?: string } | null;
    if (!message || typeof message !== 'object') return;
    if (message.type === 'probe' && message.tabId === tabId && message.nonce !== nonce) {
      channel.postMessage({ type: 'collision', tabId, targetNonce: message.nonce, nonce });
    } else if (message.type === 'collision' && message.tabId === tabId && message.targetNonce === nonce) {
      collision = true;
    }
  };
  // Strict Mode and fast room switches can dispose a probe before the timer.
  // Never let a retired probe claim or rotate this tab's identity.
  const close=()=>{
    channel.removeEventListener('message', listener);
    channel.close();
  };
  signal?.addEventListener('abort',close,{once:true});
  channel.addEventListener('message', listener);
  channel.postMessage({ type: 'probe', tabId, nonce });
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, Math.min(probeWaitMs, 500))));

  signal?.removeEventListener('abort',close);
  signal?.throwIfAborted();
  if (collision) {
    const previous = tabId;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const candidate = randomId();
      if (/^[a-zA-Z0-9_-]{8,80}$/.test(candidate) && candidate !== previous) {
        tabId = candidate;
        break;
      }
    }
    if (tabId === previous) {
      channel.removeEventListener('message', listener);
      channel.close();
      throw new Error('Unable to separate duplicated chat draft tabs');
    }
  }
  session.setItem(CHAT_DRAFT_TAB_SESSION_KEY, tabId);
  return {
    tabId,
    close() {
      channel.removeEventListener('message', listener);
      channel.close();
    },
  };
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export type ChatDraftRecord = {
  version: 1;
  userId: string;
  conversationId: string;
  tabId: string;
  body: string;
  updatedAt: number;
  clientMessageId?: string;
  awaitingReceipt?: boolean;
  replyTo?: string | null;
};

export function chatDraftPrefix(userId: string, conversationId: string) {
  if (!isCommunityUuid(userId) || !isCommunityUuid(conversationId)) return null;
  return `${PREFIX}${userId}.${conversationId}.`;
}

export function chatDraftKey(userId: string, conversationId: string, tabId: string) {
  const prefix = chatDraftPrefix(userId, conversationId);
  if (!prefix || typeof tabId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(tabId)) return null;
  return prefix + tabId;
}

export function parseChatDraft(raw: string | null, userId: string, conversationId: string, now = Date.now()): ChatDraftRecord | null {
  if (!raw || !isCommunityUuid(userId) || !isCommunityUuid(conversationId)) return null;
  try {
    const value = JSON.parse(raw) as Partial<ChatDraftRecord>;
    if (value.version !== 1 || value.userId !== userId || value.conversationId !== conversationId) return null;
    if (typeof value.tabId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(value.tabId)) return null;
    if (typeof value.body !== 'string' || !value.body.trim() || [...value.body].length > CHAT_DRAFT_MAX_CODE_POINTS) return null;
    if (value.clientMessageId !== undefined && !isCommunityUuid(value.clientMessageId)) return null;
    if (value.replyTo !== undefined && value.replyTo !== null && !isCommunityUuid(value.replyTo)) return null;
    if (!Number.isSafeInteger(value.updatedAt) || (value.updatedAt as number) > now + 5 * 60_000) return null;
    if (now - (value.updatedAt as number) > CHAT_DRAFT_TTL_MS) return null;
    return {
      version: 1,
      userId,
      conversationId,
      tabId: value.tabId,
      body: value.body,
      updatedAt: value.updatedAt as number,
      ...(value.awaitingReceipt===true ? {awaitingReceipt:true} : {}),
      ...(value.clientMessageId ? { clientMessageId: value.clientMessageId } : {}),
      ...(value.replyTo !== undefined ? { replyTo: value.replyTo } : {}),
    };
  } catch {
    return null;
  }
}

export function readChatDraft(storage: StorageLike, key: string, userId: string, conversationId: string, now = Date.now()) {
  const record = parseChatDraft(storage.getItem(key), userId, conversationId, now);
  if (!record) {
    try { storage.removeItem(key); } catch { /* Storage may be disabled. */ }
  }
  return record;
}

export function listChatDrafts(storage: StorageLike, userId: string, conversationId: string, excludeTabId?: string, now = Date.now()) {
  const prefix = chatDraftPrefix(userId, conversationId);
  if (!prefix) return [];
  const records: ChatDraftRecord[] = [];
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  for (const key of keys) {
    const record = readChatDraft(storage, key, userId, conversationId, now);
    if (record && record.tabId !== excludeTabId) records.push(record);
  }
  return records.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, CHAT_DRAFT_MAX_PER_CONVERSATION);
}

export function saveChatDraft(storage: StorageLike, key: string, record: ChatDraftRecord, now = Date.now()) {
  if (!isCommunityUuid(record.userId) || !isCommunityUuid(record.conversationId) ||
      !/^[a-zA-Z0-9_-]{8,80}$/.test(record.tabId) || key !== chatDraftKey(record.userId,record.conversationId,record.tabId) ||
      typeof record.body !== 'string' || [...record.body].length > CHAT_DRAFT_MAX_CODE_POINTS ||
      (record.clientMessageId !== undefined && !isCommunityUuid(record.clientMessageId)) ||
      (record.replyTo !== undefined && record.replyTo !== null && !isCommunityUuid(record.replyTo))) return false;
  if (!record.body.trim()) {
    storage.removeItem(key);
    return true;
  }
  const normalized: ChatDraftRecord = { ...record, version: 1, updatedAt: now };
  storage.setItem(key, JSON.stringify(normalized));
  const drafts = listChatDrafts(storage, record.userId, record.conversationId, undefined, now);
  const keep = new Set(drafts.slice(0, CHAT_DRAFT_MAX_PER_CONVERSATION).map(item => chatDraftKey(item.userId, item.conversationId, item.tabId)));
  const prefix = chatDraftPrefix(record.userId, record.conversationId);
  if (prefix) {
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const candidate = storage.key(index);
      if (candidate?.startsWith(prefix) && !keep.has(candidate)) storage.removeItem(candidate);
    }
  }
  return true;
}

export function restoreChatDraft(storage: StorageLike, source: ChatDraftRecord, destinationKey: string, destinationTabId: string, now = Date.now()) {
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(destinationTabId) || source.tabId === destinationTabId) return false;
  const sourceKey = chatDraftKey(source.userId, source.conversationId, source.tabId);
  if (!sourceKey) return false;
  const current = parseChatDraft(storage.getItem(sourceKey),source.userId,source.conversationId,now);
  if (!current || current.updatedAt !== source.updatedAt || current.body !== source.body) return false;
  const existingDestination = parseChatDraft(storage.getItem(destinationKey),source.userId,source.conversationId,now);
  if (existingDestination?.body.trim()) return false;
  const destination: ChatDraftRecord = { ...source, tabId: destinationTabId, updatedAt: now };
  if (destinationKey !== chatDraftKey(source.userId,source.conversationId,destinationTabId) ||
      !saveChatDraft(storage, destinationKey, destination, now)) return false;
  const latest = parseChatDraft(storage.getItem(sourceKey),source.userId,source.conversationId,now);
  if (latest?.updatedAt === source.updatedAt && latest.body === source.body) storage.removeItem(sourceKey);
  return true;
}
