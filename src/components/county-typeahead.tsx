"use client";

import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { countyOptionLabel } from "@/lib/counties";
import { filterCountiesForState, resolveTypedCounty } from "@/lib/county-typeahead";

function optionDomId(listId: string, name: string): string {
  return `${listId}-${name.replace(/[^A-Za-z0-9_-]/g, "-")}`;
}

export type CountyTypeaheadHandle = {
  /** Read the input and resolve it now, before form validation. */
  resolveTyped: () => { county: string; query: string; unresolved: boolean };
  openSuggestions: () => void;
  reveal: () => void;
};

export const CountyTypeahead = forwardRef<
  CountyTypeaheadHandle,
  {
    id?: string;
    state: string;
    value: string;
    disabled?: boolean;
    error?: string;
    onChange: (county: string) => void;
  }
>(function CountyTypeahead(
  { id = "draft-county", state, value, disabled = false, error, onChange },
  ref,
) {
  const listId = useId();
  const statusId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(() => (value ? countyOptionLabel(value) : ""));
  const [activeIndex, setActiveIndex] = useState(0);
  const locked = disabled || !state;
  const matches = useMemo(() => filterCountiesForState(state, query), [state, query]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  function choose(name: string) {
    onChange(name);
    setQuery(countyOptionLabel(name));
    setOpen(false);
  }

  function typedText(): string {
    return inputRef.current?.value ?? query;
  }

  function resolveTyped(): { county: string; query: string; unresolved: boolean } {
    const typed = typedText();
    if (value && (!typed.trim() || typed === countyOptionLabel(value) || typed === value)) {
      return { county: value, query: typed, unresolved: false };
    }
    const resolved = resolveTypedCounty(state, typed);
    if (resolved) {
      choose(resolved);
      return { county: resolved, query: countyOptionLabel(resolved), unresolved: false };
    }
    if (typed !== query) setQuery(typed);
    return { county: "", query: typed, unresolved: Boolean(typed.trim()) };
  }

  useImperativeHandle(ref, () => ({
    resolveTyped,
    openSuggestions: () => {
      if (!locked) setOpen(true);
    },
    reveal: () => {
      inputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      inputRef.current?.focus({ preventScroll: true });
    },
  }));

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (locked) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => Math.min(current + 1, Math.max(matches.length - 1, 0)));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => Math.max(current - 1, 0));
      return;
    }
    if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === "End" && open) {
      event.preventDefault();
      setActiveIndex(Math.max(matches.length - 1, 0));
      return;
    }
    if (event.key === "Enter") {
      if (!open) return;
      event.preventDefault();
      const picked = matches[activeIndex];
      if (picked) choose(picked);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    }
  }

  const activeId = open && matches[activeIndex] ? optionDomId(listId, matches[activeIndex] ?? "") : undefined;
  const status = locked
    ? "Choose a state first"
    : matches.length === 1
      ? "1 county"
      : `${matches.length} counties`;

  return (
    <div className="county-typeahead" ref={rootRef}>
      <input
        ref={inputRef}
        id={id}
        name="county"
        type="text"
        role="combobox"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        inputMode="text"
        aria-autocomplete="list"
        aria-expanded={open && !locked}
        aria-controls={listId}
        aria-activedescendant={activeId}
        aria-describedby={statusId}
        disabled={locked}
        placeholder={locked ? "Choose a state first" : "Type a county"}
        value={locked ? "" : query}
        onChange={(event) => {
          const next = event.target.value;
          setQuery(next);
          setOpen(true);
          setActiveIndex(0);
          if (value) onChange("");
        }}
        onFocus={() => {
          if (!locked) setOpen(true);
        }}
        onBlur={() => {
          if (!rootRef.current?.contains(document.activeElement)) {
            const result = resolveTyped();
            if (result.unresolved) {
              setQuery(result.query);
              setOpen(true);
              return;
            }
            setOpen(false);
          }
        }}
        onKeyDown={onKeyDown}
      />
      <p id={statusId} className="sr-only" aria-live="polite">
        {status}
      </p>
      {error ? <p className="field-error">{error}</p> : null}
      {open && !locked ? (
        <ul id={listId} className="county-typeahead-list" role="listbox" aria-label="Counties">
          {matches.length === 0 ? (
            <li className="county-typeahead-empty" role="presentation">
              No matching county in this state. County only, no town or address.
            </li>
          ) : (
            matches.map((name, index) => {
              const optionId = optionDomId(listId, name);
              return (
                <li
                  key={name}
                  id={optionId}
                  role="option"
                  aria-selected={name === value}
                  className={index === activeIndex ? "is-active" : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(name)}
                >
                  {countyOptionLabel(name)}
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
});
