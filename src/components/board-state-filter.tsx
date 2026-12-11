import Link from "next/link";
import { BOARD_STATES, BOARD_STATE_NAMES } from "@/lib/counties";

/** All / Indiana / Illinois / Ohio. Plain links, so it works signed out and without JavaScript. */
export function BoardStateFilter({ selected }: { selected: "" | (typeof BOARD_STATES)[number] }) {
  const options: { code: "" | (typeof BOARD_STATES)[number]; label: string; href: string }[] = [
    { code: "", label: "All states", href: "/board" },
    ...BOARD_STATES.map((code) => ({ code, label: BOARD_STATE_NAMES[code], href: "/board?state=" + code })),
  ];
  return (
    <nav className="need-filter" aria-label="Filter by state">
      {options.map((option) => (
        <Link
          key={option.label}
          href={option.href}
          className={option.code === selected ? "night-filter on" : "night-filter"}
          aria-current={option.code === selected ? "page" : undefined}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}
