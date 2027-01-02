"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";

/**
 * Header chrome. Desktop keeps the inline nav. Below 800px the links sit in a
 * menu opened from the button, for signed-out and signed-in links alike.
 */
export function SiteHeaderFrame({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const navId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const header = navRef.current?.closest("header");
    const place = () => {
      if (!(header instanceof HTMLElement)) return;
      header.style.setProperty("--menu-top", `${Math.round(header.getBoundingClientRect().bottom)}px`);
    };
    place();
    window.addEventListener("resize", place);
    navRef.current?.querySelector("a")?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    }
    function onPopState() {
      setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    window.addEventListener("popstate", onPopState);
    const narrow = window.matchMedia("(max-width: 800px)").matches;
    const previous = document.body.style.overflowY;
    if (narrow) document.body.style.overflowY = "hidden";
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPopState);
      document.body.style.overflowY = previous;
    };
  }, [open]);

  function onNavClick(event: MouseEvent<HTMLElement>) {
    const target = event.target;
    if (target instanceof Element && target.closest("a")) setOpen(false);
  }

  return (
    <header className={open ? "site-header nav-open" : "site-header"}>
      <Link className="logo" href="/" onClick={() => setOpen(false)}>
        <Image className="logo-badge" src="/player-pool-logo.png" alt="" width={40} height={40} sizes="40px" />
        Player Pool
      </Link>
      <button
        type="button"
        ref={toggleRef}
        className="nav-toggle"
        aria-expanded={open}
        aria-controls={navId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="nav-toggle-icon" aria-hidden="true" />
        <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
      </button>
      {open ? (
        <button type="button" className="nav-backdrop" aria-label="Close menu" onClick={() => setOpen(false)} />
      ) : null}
      <nav ref={navRef} id={navId} aria-label="Primary" onClick={onNavClick}>
        {children}
      </nav>
      <noscript>
        <style>{`
          @media (max-width: 800px) {
            .nav-toggle, .nav-backdrop { display: none !important; }
            .site-header nav {
              display: flex !important;
              position: static !important;
              flex-direction: row !important;
              flex-wrap: wrap !important;
              max-height: none !important;
              overflow: visible !important;
              background: transparent !important;
            }
          }
        `}</style>
      </noscript>
    </header>
  );
}
