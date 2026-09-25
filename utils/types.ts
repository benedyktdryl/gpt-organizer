export type GptProject = { id: string; title: string };

export type ConversationRow = {
  id: string;
  title: string;
  element: HTMLElement;
};

export type BatchResult = {
  id: string;
  ok: boolean;
  error?: string;
};
