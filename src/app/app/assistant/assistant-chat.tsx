"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiError, streamJson } from "@/lib/api-client";
import { type AssistantEvent, MAX_HISTORY, MAX_QUESTION_LENGTH } from "@/lib/assistant";
import styles from "./assistant-chat.module.scss";

type Exchange = { question: string; answer: string; sources: string[]; state: "asking" | "answered" | "stopped" | "failed"; error?: string };

/** The conversation lives in this page only: leaving it forgets everything. */
export function AssistantChat({ questions }: { questions: string[] }) {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [draft, setDraft] = useState("");
  const running = useRef<AbortController>(undefined);
  const end = useRef<HTMLDivElement>(null);
  const last = exchanges.at(-1);
  const busy = last?.state === "asking";

  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => {
    // Braces, because newer browsers return a promise here and React would take it for a cleanup function.
    end.current?.scrollIntoView({ block: "nearest" });
  }, [last?.answer, last?.sources.length, last?.state]);

  async function ask(question: string, earlier = exchanges) {
    if (busy || !question.trim()) return;
    const controller = new AbortController();
    running.current = controller;
    let exchange: Exchange = { question: question.trim(), answer: "", sources: [], state: "asking" };
    const show = (changes: Partial<Exchange>) => {
      exchange = { ...exchange, ...changes };
      setExchanges([...earlier, exchange]);
    };
    show({});
    setDraft("");

    const history = earlier
      .filter(({ state }) => state === "answered")
      .flatMap(({ question: asked, answer }) => [{ role: "user", content: asked }, { role: "assistant", content: answer }]);
    const messages = [...history.slice(1 - MAX_HISTORY), { role: "user", content: exchange.question }];
    try {
      for await (const event of streamJson<AssistantEvent>("/api/v1/assistant", { messages }, controller.signal)) {
        if (event.type === "text") show({ answer: exchange.answer + event.text });
        if (event.type === "reading") show({ sources: [...new Set([...exchange.sources, event.label])] });
        if (event.type === "done") show({ state: "answered" });
        if (event.type === "error") show({ state: "failed", error: event.message });
      }
      if (exchange.state === "asking") show({ state: "failed", error: "The answer was cut off. Please try again." });
    } catch (error) {
      if (controller.signal.aborted) show({ state: "stopped" });
      else show({ state: "failed", error: error instanceof ApiError ? error.message : "The connection was lost. Please try again." });
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter also confirms a word in some keyboards, which must not send the question.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void ask(draft);
  }

  return (
    <div className={styles.chat}>
      {exchanges.length === 0 ? (
        <ul className={styles.suggestions}>
          {questions.map((question) => (
            <li key={question}>
              <button type="button" onClick={() => ask(question)}>
                {question}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ol className={styles.exchanges}>
          {exchanges.map(({ question, answer, sources, state, error }, index) => (
            <li key={index}>
              <p className={styles.question}>{question}</p>
              {sources.length > 0 ? <p className={styles.sources}>Read: {sources.join(", ")}</p> : null}
              {answer ? <Answer text={answer} /> : null}
              {state === "asking" && !answer ? <p className={styles.waiting}>Looking it up…</p> : null}
              {state === "stopped" ? <p className={styles.sources}>Stopped.</p> : null}
              {error ? <p className={styles.error}>{error}</p> : null}
              {state !== "asking" && state !== "answered" && index === exchanges.length - 1 ? (
                <Button variant="outline" size="sm" onClick={() => ask(question, exchanges.slice(0, -1))}>
                  Ask again
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {/* Announced once, when the answer is complete, and not for every piece of it. */}
      <p role="status" className="sr-only">
        {last && !busy ? `${last.answer} ${last.error ?? ""}` : ""}
      </p>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void ask(draft);
        }}
      >
        <textarea
          aria-label="Your question"
          placeholder="Ask a question"
          rows={2}
          maxLength={MAX_QUESTION_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {busy ? (
          <Button type="button" variant="outline" onClick={() => running.current?.abort()}>
            Stop
          </Button>
        ) : (
          <Button type="submit" disabled={!draft.trim()}>
            Ask
          </Button>
        )}
      </form>
      <p className={styles.hint}>AI can make mistakes. Check important numbers on the page they come from.</p>
      <div ref={end} />
    </div>
  );
}

/** Plain text, as React elements and never as HTML. Models like to write **bold**, so that is shown. */
function Answer({ text }: { text: string }) {
  return (
    <p className={styles.answer}>
      {text.split(/\*\*([^*\n]+)\*\*/).map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))}
    </p>
  );
}
