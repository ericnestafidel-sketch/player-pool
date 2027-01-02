"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { canonicalCounty, countyOptionLabel } from "@/lib/counties";
import { filterCountiesForState } from "@/lib/county-typeahead";

function optionDomId(listId: string, name: string): string {
  return `${listId}-${name.replace(/[^A-Za-z0-9_-]/g, "-")}`;
}

export function CountyTypeahead({
  id = "draft-county",
  state,
  value,
  disabled = false,
  onChange,
}: {
  id?: string;
  state: string;
  value: string;
  disabled?: boolean;
  onChange: (county: string) => void;
}) {
  const listId = useId();
  const statusId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const blurTimer = useRef<number | null>(null);
  const alive = useRef(true);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(() => (value ? countyOptionLabel(value) : ""));
  const [activeIndex, setActiveIndex] = useState(0);
  const locked = disabled || !state;
  const matches = useMemo(() => filterCountiesForState(state, query), [state, query]);

  useEffect(() => {
    alive.current = true;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      alive.current = false;
      if (blurTimer.current != null) window.clearTimeout(blurTimer.current);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  function choose(name: string) {
    onChange(name);
    setQuery(countyOptionLabel(name));
    setOpen(false);
  }

  function commitTyped() {
    if (!alive.current) return;
    const canonical = canonicalCounty(state, query);
    if (canonical) {
      choose(canonical);
      return;
    }
    if (value) {
      setQuery(countyOptionLabel(value));
      return;
    }
    setQuery("");
    onChange("");
  }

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
      setQuery(value ? countyOptionLabel(value) : "");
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
        value={locked ? "" : !open && value ? countyOptionLabel(value) : query}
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
          if (blurTimer.current != null) window.clearTimeout(blurTimer.current);
          blurTimer.current = window.setTimeout(() => {
            if (!alive.current) return;
            if (!rootRef.current?.contains(document.activeElement)) {
              commitTyped();
              setOpen(false);
            }
          }, 0);
        }}
        onKeyDown={onKeyDown}
      />
      <p id={statusId} className="sr-only" aria-live="polite">
        {status}
      </p>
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
}
