import { CHATGPT_MATCHES } from '../utils/chatgptHosts';
import { SELECTORS } from '../utils/selectors';

const UUID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

type ReactFiber = {
  return?: ReactFiber | null;
  memoizedProps?: {
    item?: { conversation?: { id?: unknown } };
    conversation?: { id?: unknown };
  };
};

/**
 * Runs in the page world. Content scripts cannot see React fibers, and project
 * chats store their id only there.
 */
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

function stampProjectConversationIds(root: ParentNode = document): void {
  for (const node of root.querySelectorAll(SELECTORS.projectConversation)) {
    if (!(node instanceof HTMLElement)) continue;
    if (node.getAttribute(SELECTORS.rowId)) continue;
    const id = conversationIdFromFiber(node);
    if (id) node.setAttribute(SELECTORS.rowId, id);
  }
}

export default defineContentScript({
  matches: [...CHATGPT_MATCHES],
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    stampProjectConversationIds();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => stampProjectConversationIds(), 50);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  },
});
