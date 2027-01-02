"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LONGEST_MS = 450; // stop holding the old picture if the next page is slow
let arrived = null;

/** Put once in the dashboard frame: tells a running transition that the next page is there. */
export function Arrival() {
  const path = usePathname();
  useEffect(() => { arrived?.(); arrived = null; }, [path]);
  return null;
}

/**
 * A link between dashboard pages. The browser fades from one page to the next,
 * and a cover (data-cover) travels from the card into the page header. Browsers
 * without view transitions just open the page.
 */
export default function Go({ href, onClick, children, ...rest }) {
  const router = useRouter();
  const open = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    event.preventDefault();
    const cover = event.currentTarget.closest("[data-card]")?.querySelector("[data-cover]");
    if (cover) {
      document.querySelectorAll("[data-cover]").forEach((el) => { el.style.viewTransitionName = "none"; });
      cover.style.viewTransitionName = "cover";
    }
    const change = document.startViewTransition(() => new Promise((done) => {
      arrived = done;
      router.push(href);
      setTimeout(done, LONGEST_MS);
    }));
    change.ready.catch(() => {});
    change.finished.catch(() => {});
  };
  return <Link href={href} prefetch onClick={open} {...rest}>{children}</Link>;
}
