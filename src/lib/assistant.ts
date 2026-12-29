/** What the assistant sends to the browser, one JSON object per line. */
export type AssistantEvent =
  /** It is reading data. The label says which. */
  | { type: "reading"; label: string }
  /** The next piece of the answer. */
  | { type: "text"; text: string }
  /** The last line: everything went well, or the reason why not. */
  | { type: "done" }
  | { type: "error"; message: string };

export const MAX_QUESTION_LENGTH = 1000;
/** Messages sent along, so that a follow-up question makes sense. */
export const MAX_HISTORY = 11;
