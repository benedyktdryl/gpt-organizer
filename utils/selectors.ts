export const SELECTORS = {
  /** Current sidebar row, plus the pre-redesign anchor row. */
  conversationLink:
    '[data-sidebar-chatgpt-conversation-key^="chatgpt:conversation:"], a[data-sidebar-item="true"][href*="/c/"], [data-sidebar-project-kind="local"] [role="listitem"]:has([data-thread-title])',
  projectLink:
    '[data-sidebar-project-kind="local"][data-sidebar-project-container-id^="project:"], a[data-sidebar-item="true"][href^="/g/g-p-"][href$="/project"]',
  optionsButton:
    'button[aria-haspopup="menu"], [data-conversation-options-trigger]',
  conversationKey: 'data-sidebar-chatgpt-conversation-key',
  /** Chats nested under an expanded project. Their id is not a DOM attribute. */
  projectConversation:
    '[data-sidebar-project-kind="local"] [role="listitem"]:has([data-thread-title])',
  rowId: 'data-gpt-organizer-row',
} as const;
