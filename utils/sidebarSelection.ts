import { findVisibleConversations, removeSidebarConversation } from './dom';
import type { ConversationRow } from './types';

const WRAP_CLASS = 'gpt-organizer-checkbox-wrap';
const INPUT_CLASS = 'gpt-organizer-checkbox';
const ID_ATTR = 'data-conversation-id';

/**
 * Sidebar checkbox selection. State lives in `selected` only; inputs mirror it.
 */
export class SidebarSelection {
  readonly selected = new Set<string>();
  private rangeAnchorId: string | null = null;
  /** Deleted in this page session. React may redraw the row from a stale list. */
  private readonly hiddenIds = new Set<string>();
  private readonly checkboxById = new Map<string, HTMLInputElement>();
  private readonly onChange: () => void;

  constructor(onChange: () => void) {
    this.onChange = onChange;
  }

  clear(): void {
    this.selected.clear();
    this.rangeAnchorId = null;
    this.applyAllVisuals();
    this.onChange();
  }

  selectAllVisible(): void {
    const convs = findVisibleConversations();
    for (const conv of convs) {
      this.selected.add(conv.id);
    }
    this.rangeAnchorId = convs[0]?.id ?? null;
    this.sync(true);
    this.onChange();
  }

  /** Remove successfully deleted chats from the sidebar and keep them out if React redraws them. */
  hideDeleted(ids: readonly string[]): void {
    for (const id of ids) {
      this.hiddenIds.add(id);
      this.selected.delete(id);
      this.checkboxById.get(id)?.closest(`.${WRAP_CLASS}`)?.remove();
      this.checkboxById.delete(id);
      removeSidebarConversation(id);
    }
    if (this.rangeAnchorId && this.hiddenIds.has(this.rangeAnchorId)) {
      this.rangeAnchorId = null;
    }
    this.onChange();
  }

  sync(enabled: boolean): void {
    if (!enabled) {
      this.removeAllCheckboxDom();
      return;
    }

    for (const [id, input] of this.checkboxById.entries()) {
      if (!input.isConnected) this.checkboxById.delete(id);
    }

    const convs = findVisibleConversations();
    const visibleIds = new Set(convs.map((c) => c.id));

    for (const conv of convs) {
      if (!this.hiddenIds.has(conv.id)) continue;
      removeSidebarConversation(conv.id);
      visibleIds.delete(conv.id);
    }

    for (const conv of convs) {
      if (this.hiddenIds.has(conv.id)) continue;
      this.mountCheckbox(conv);
    }

    for (const [id, input] of this.checkboxById.entries()) {
      if (visibleIds.has(id)) continue;
      input.closest(`.${WRAP_CLASS}`)?.remove();
      this.checkboxById.delete(id);
    }

    this.applyAllVisuals();
  }

  removeAllCheckboxDom(): void {
    document.querySelectorAll(`.${WRAP_CLASS}`).forEach((el) => el.remove());
    this.checkboxById.clear();
  }

  private applyAllVisuals(): void {
    for (const [id, input] of this.checkboxById.entries()) {
      if (input.isConnected) input.checked = this.selected.has(id);
    }
  }

  private findLiveWrap(conversationId: string): HTMLElement | null {
    return document.querySelector<HTMLElement>(
      `.${WRAP_CLASS}[${ID_ATTR}="${CSS.escape(conversationId)}"]`,
    );
  }

  private isMounted(conversationId: string, input: HTMLInputElement): boolean {
    if (!input.isConnected) return false;
    const wrap = input.closest(`.${WRAP_CLASS}`);
    if (wrap?.getAttribute(ID_ATTR) !== conversationId) return false;
    // Row must still be a live sidebar conversation link (React may replace the <a>)
    return findVisibleConversations().some(
      (c) => c.id === conversationId && c.element.contains(wrap),
    );
  }

  private mountCheckbox(conv: ConversationRow): void {
    const existing = this.checkboxById.get(conv.id);
    if (existing && this.isMounted(conv.id, existing)) {
      existing.checked = this.selected.has(conv.id);
      return;
    }

    existing?.closest(`.${WRAP_CLASS}`)?.remove();
    this.checkboxById.delete(conv.id);

    const wrap = document.createElement('div');
    wrap.className = WRAP_CLASS;
    wrap.title = conv.title;
    wrap.setAttribute(ID_ATTR, conv.id);
    wrap.setAttribute('role', 'presentation');

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = INPUT_CLASS;
    input.checked = this.selected.has(conv.id);
    input.tabIndex = -1;
    input.setAttribute('aria-label', `Select ${conv.title}`);
    wrap.appendChild(input);

    this.guardRowClicks(conv.element);

    const title = conv.element.querySelector('[data-thread-title]');
    const trigger = title?.closest('[data-thread-title-trigger]');
    if (trigger) trigger.prepend(wrap);
    else if (title?.parentElement) title.parentElement.insertBefore(wrap, title);
    else conv.element.prepend(wrap);

    this.checkboxById.set(conv.id, input);
  }

  /** The row is a button and navigates on pointerdown. Stop that when the press is on the checkbox. */
  private guardRowClicks(row: HTMLElement): void {
    if (row.dataset.gptOrganizerGuard === '1') return;
    row.dataset.gptOrganizerGuard = '1';
    const guard = (event: Event) => this.onRowPointer(event);
    row.addEventListener('pointerdown', guard, true);
    row.addEventListener('mousedown', guard, true);
    row.addEventListener('pointerup', guard, true);
    row.addEventListener('mouseup', guard, true);
    row.addEventListener('click', guard, true);
  }

  private onRowPointer(event: Event): void {
    if (!(event instanceof MouseEvent) || event.button !== 0) return;
    const row = event.currentTarget;
    if (!(row instanceof Element)) return;
    const wrap = row.querySelector<HTMLElement>(`.${WRAP_CLASS}`);
    if (!wrap) return;

    const target = event.target;
    const onWrap = target instanceof Node && wrap.contains(target);
    const rect = wrap.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!onWrap && !inside) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (event.type !== 'pointerdown') return;
    const id = wrap.getAttribute(ID_ATTR);
    if (id) this.onRowActivate(id, event);
  }

  private onRowActivate(conversationId: string, event: MouseEvent): void {
    if (event.shiftKey && this.rangeAnchorId) {
      const targetChecked = !this.selected.has(conversationId);
      this.applyRangeInclusive(this.rangeAnchorId, conversationId, targetChecked);
      this.rangeAnchorId = conversationId;
    } else {
      if (this.selected.has(conversationId)) this.selected.delete(conversationId);
      else this.selected.add(conversationId);
      this.rangeAnchorId = conversationId;
    }

    this.applyAllVisuals();
    this.onChange();
  }

  /** All visible rows from anchor through endpoint (inclusive), in sidebar order. */
  private applyRangeInclusive(fromId: string, toId: string, checked: boolean): void {
    const order = findVisibleConversations().map((c) => c.id);
    const startIdx = order.indexOf(fromId);
    const endIdx = order.indexOf(toId);

    const ids = new Set<string>();
    if (startIdx !== -1 && endIdx !== -1) {
      const lo = Math.min(startIdx, endIdx);
      const hi = Math.max(startIdx, endIdx);
      for (let i = lo; i <= hi; i += 1) ids.add(order[i]);
    }

    // Always include endpoints even if index lookup failed (stale anchor)
    ids.add(fromId);
    ids.add(toId);

    for (const id of ids) {
      if (checked) this.selected.add(id);
      else this.selected.delete(id);
    }
  }

  titleFor(id: string): string | undefined {
    for (const conv of findVisibleConversations()) {
      if (conv.id === id) return conv.title;
    }
    return this.findLiveWrap(id)?.getAttribute('title')?.trim() || undefined;
  }

  titleMap(ids: string[]): Map<string, string> {
    const map = new Map<string, string>();
    for (const id of ids) {
      const title = this.titleFor(id);
      if (title) map.set(id, title);
    }
    return map;
  }
}
