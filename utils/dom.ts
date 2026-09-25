import { SELECTORS } from './selectors';
import type { ConversationRow } from './types';

const UUID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function extractConversationId(href: string | null): string | null {
  if (!href) return null;
  const match = href.match(/\/c\/([0-9a-f-]{36})/i);
  return match ? match[1] : null;
}

/** Sidebar URLs may include slug; PATCH uses short `g-p-{hex}` id. */
export function normalizeGizmoId(gizmoId: string | null | undefined): string | null | undefined {
  if (!gizmoId || typeof gizmoId !== 'string') return gizmoId;
  const trimmed = gizmoId.trim();
  const match = trimmed.match(/^g-p-([a-f0-9]+)(?:-.+)?$/i);
  return match ? `g-p-${match[1]}` : trimmed;
}

export function extractGizmoIdFromProjectHref(href: string | null): string | null {
  if (!href) return null;
  const match = href.match(/^\/g\/(g-p-[^/]+)\/project$/i);
  return match ? (normalizeGizmoId(match[1]) ?? null) : null;
}

const CONVERSATION_KEY_RE = /conversation:([0-9a-f-]{36})/i;
const ROW_ID_ATTR = 'data-gpt-organizer-row';

type ReactFiber = {
  return?: ReactFiber | null;
  memoizedProps?: {
    item?: { conversation?: { id?: unknown } };
    conversation?: { id?: unknown };
  };
};

/** Project chats keep their id on a React prop, not a DOM attribute. */
function conversationIdFromFiber(node: Element): string | null {
  const key = Object.keys(node).find((name) => name.startsWith('__reactFiber$'));
  if (!key) return null;
  let fiber = (node as unknown as Record<string, ReactFiber | undefined>)[key] ?? null;
  for (let depth = 0; depth < 8 && fiber; depth += 1) {
    const id =
      fiber.memoizedProps?.item?.conversation?.id ??
      fiber.memoizedProps?.conversation?.id;
    if (typeof id === 'string' && UUID_RE.test(id)) return id;
    fiber = fiber.return ?? null;
  }
  return null;
}

export function findConversationElement(conversationId: string): HTMLElement | null {
  const escaped = CSS.escape(conversationId);
  const marked =
    document.querySelector(`[${SELECTORS.conversationKey}="chatgpt:conversation:${escaped}"]`) ??
    document.querySelector(`[${ROW_ID_ATTR}="${escaped}"]`) ??
    document.querySelector(`a[data-sidebar-item="true"][href*="/c/${escaped}"]`);
  if (marked instanceof HTMLElement) return marked;

  for (const node of document.querySelectorAll(SELECTORS.conversationLink)) {
    if (!(node instanceof HTMLElement)) continue;
    if (conversationIdFromFiber(node) === conversationId) return node;
  }
  return null;
}

function titleFromRow(row: Element, fallback: string): string {
  return (
    row.querySelector('[role="button"]')?.getAttribute('aria-label')?.trim() ||
    row.getAttribute('aria-label')?.trim() ||
    row.querySelector('[data-thread-title]')?.textContent?.trim() ||
    row.querySelector('.truncate span')?.textContent?.trim() ||
    row.textContent?.trim() ||
    fallback
  );
}

export function parseConversationLink(node: Element): ConversationRow | null {
  if (!(node instanceof HTMLElement)) return null;
  if (!node.matches(SELECTORS.conversationLink)) return null;

  const key = node.getAttribute(SELECTORS.conversationKey);
  let id = key?.match(CONVERSATION_KEY_RE)?.[1] ?? null;
  if (!id && node instanceof HTMLAnchorElement) {
    id = extractConversationId(node.getAttribute('href'));
  }
  if (!id) {
    const trigger = node.querySelector('[data-conversation-options-trigger]');
    id = trigger?.getAttribute('data-conversation-options-trigger') ?? null;
  }
  if (!id) id = node.getAttribute(SELECTORS.rowId);
  if (!id) id = conversationIdFromFiber(node);
  if (!id || !UUID_RE.test(id)) return null;

  node.setAttribute(ROW_ID_ATTR, id);
  return { id, title: titleFromRow(node, id), element: node };
}

/** Conversation rows in sidebar DOM order (top → bottom). */
export function findVisibleConversations(root: ParentNode = document): ConversationRow[] {
  const links = root.querySelectorAll(SELECTORS.conversationLink);
  const byId = new Map<string, ConversationRow>();
  const order: string[] = [];

  for (const link of links) {
    const parsed = parseConversationLink(link);
    if (!parsed || byId.has(parsed.id)) continue;
    byId.set(parsed.id, parsed);
    order.push(parsed.id);
  }

  return order.map((id) => byId.get(id)!);
}

export function findProjectsInSidebar(
  root: ParentNode = document,
): Array<{ id: string; title: string }> {
  const links = root.querySelectorAll(SELECTORS.projectLink);
  const projects: Array<{ id: string; title: string }> = [];

  for (const link of links) {
    if (!(link instanceof HTMLElement)) continue;
    const containerId = link.getAttribute('data-sidebar-project-container-id');
    const fromContainer = containerId?.match(/project:(g-p-[a-f0-9]+)/i)?.[1] ?? null;
    const id =
      (fromContainer ? normalizeGizmoId(fromContainer) : null) ??
      (link instanceof HTMLAnchorElement
        ? extractGizmoIdFromProjectHref(link.getAttribute('href'))
        : null);
    if (!id) continue;
    const title =
      link.querySelector('[data-thread-title], [data-sidebar-item-title]')?.textContent?.trim() ||
      link.getAttribute('aria-label')?.trim() ||
      link.querySelector('.truncate span')?.textContent?.trim() ||
      link.textContent?.split('\n')[0]?.trim() ||
      id;
    projects.push({ id, title });
  }

  return projects;
}

export function findSidebarContainer(): Element | null {
  const projectMarker = document.querySelector('[data-testid="sidebar-item-projects"]');
  if (projectMarker) {
    const nav = projectMarker.closest('nav, aside');
    if (nav) return nav;
  }

  const firstConv = document.querySelector(SELECTORS.conversationLink);
  if (firstConv) {
    const nav = firstConv.closest('nav, aside');
    if (nav) return nav;
    return firstConv.parentElement;
  }

  return document.querySelector('nav, aside');
}

/** Drop a conversation row from the sidebar. ChatGPT does not do this after an API delete. */
export function removeSidebarConversation(conversationId: string): boolean {
  const row = findConversationElement(conversationId);
  if (!row) return false;
  row.remove();
  return true;
}

/** Leave the open chat when it was just deleted, so the main view is not a removed thread. */
export function leaveConversationIfOpen(conversationIds: readonly string[]): void {
  const path = location.pathname;
  if (!conversationIds.some((id) => path.includes(`/c/${id}`))) return;
  location.assign('/');
}

export function findOptionsButton(conversationId: string): Element | null {
  const legacy = document.querySelector(
    `[data-conversation-options-trigger="${conversationId}"]`,
  );
  if (legacy) return legacy;

  const row = findConversationElement(conversationId);
  return row?.querySelector('button[aria-haspopup="menu"]') ?? null;
}

function normalizeLabel(text: string | null | undefined): string {
  return (text || '').trim().toLowerCase();
}

export function findOpenMenuItem(labelHints: readonly string[]): Element | null {
  const menus = document.querySelectorAll('[role="menu"]');
  for (const menu of menus) {
    const items = menu.querySelectorAll('[role="menuitem"], [role="menuitemradio"]');
    for (const item of items) {
      const label = normalizeLabel(item.textContent);
      if (labelHints.some((hint) => label.includes(hint))) return item;
    }
  }
  return null;
}
