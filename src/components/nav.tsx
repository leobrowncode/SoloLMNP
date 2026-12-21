"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cx, pillItemClass } from "./ui";

const ITEMS = [
  { href: "/", label: "Tableau de bord" },
  { href: "/transactions", label: "Transactions" },
  { href: "/immobilisations", label: "Immobilisations" },
  { href: "/liasse", label: "Liasse" },
  { href: "/export", label: "Export" },
  { href: "/parametres", label: "Paramètres" },
];

export function Nav() {
  const pathname = usePathname();
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = scroller.current;
    const current = node?.querySelector<HTMLElement>("[aria-current='page']");
    if (!node || !current || node.scrollWidth <= node.clientWidth) return;
    node.scrollTo({ left: Math.max(0, current.offsetLeft - (node.clientWidth - current.offsetWidth) / 2) });
  }, [pathname]);

  return (
    <nav aria-label="Navigation principale" className="flex max-w-full min-w-0 rounded-full bg-card p-1 shadow-soft">
      <div
        ref={scroller}
        className="flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] max-lg:[mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] [&::-webkit-scrollbar]:hidden"
      >
        {ITEMS.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cx(pillItemClass(active), "h-9 shrink-0 px-4")}>
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
