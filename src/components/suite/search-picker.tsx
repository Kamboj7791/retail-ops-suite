"use client";

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import styles from "./search-picker.module.scss";

const TYPING_PAUSE_MS = 200;

type Option = { id: string; title: string; detail: string };
type Props<Item extends Option> = {
  id?: string;
  label?: string;
  placeholder: string;
  invalid?: boolean;
  search: (text: string, signal: AbortSignal) => Promise<Item[]>;
  onPick: (item: Item) => void;
};

/** Finds a record on the server as the user types. Works with arrow keys, Enter and Escape. */
export function SearchPicker<Item extends Option>({ id, label, placeholder, invalid, search, onPick }: Props<Item>) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ items: Item[]; message: string }>({ items: [], message: "" });
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const request = useRef<AbortController>(undefined);
  const listId = useId();

  function stop() {
    clearTimeout(timer.current);
    request.current?.abort();
  }
  useEffect(() => stop, []);

  function find(value: string, pause: number) {
    stop();
    const controller = new AbortController();
    request.current = controller;
    timer.current = setTimeout(async () => {
      try {
        const items = await search(value, controller.signal);
        // An older answer must not replace a newer one.
        if (controller.signal.aborted) return;
        setResult({ items, message: items.length === 0 ? "Nothing found." : "" });
      } catch {
        if (controller.signal.aborted) return;
        setResult({ items: [], message: "The search failed. Type again to retry." });
      }
      setActive(0);
      setOpen(true);
    }, pause);
  }

  function pick(item: Item) {
    stop();
    onPick(item);
    setText("");
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    const { items } = result;
    if (event.key === "Enter") {
      // Never submits the form around it.
      event.preventDefault();
      const item = items[active];
      if (open && item) pick(item);
    } else if (event.key === "Escape") {
      setOpen(false);
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && items.length > 0) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setOpen(true);
      setActive((active + (open ? step : 0) + items.length) % items.length);
    }
  }

  const { items, message } = result;
  return (
    <div className={styles.picker}>
      <Input
        id={id}
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        autoComplete="off"
        maxLength={80}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          find(event.target.value, TYPING_PAUSE_MS);
        }}
        onFocus={() => find(text, 0)}
        onBlur={() => {
          stop();
          setOpen(false);
        }}
        onKeyDown={onKeyDown}
      />
      <ul id={listId} role="listbox" aria-label={label ?? placeholder} className={styles.list} hidden={!open || items.length === 0}>
        {items.map((item, index) => (
          <li
            key={item.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            onMouseEnter={() => setActive(index)}
            // Before the input loses focus, which would close the list.
            onMouseDown={(event) => {
              event.preventDefault();
              pick(item);
            }}
          >
            <span>{item.title}</span>
            <span>{item.detail}</span>
          </li>
        ))}
      </ul>
      <p role="status" className={styles.message} hidden={!open || message === ""}>
        {message}
      </p>
    </div>
  );
}
