"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Browser tab title (QA round 3, bug 10): "(3) #sales · Connect" like Slack / Teams — the section or chat name
 * plus unread direct messages and mentions. Chat sets the name of the open conversation and the count.
 */
let base = "";
let badge = 0;
const wanted = () => `${badge ? `(${badge}) ` : ""}${base ? `${base} · ` : ""}JD Connect`;
const apply = () => {
  if (typeof document === "undefined") return;
  if (document.title !== wanted()) document.title = wanted();
};
export function setTitleBase(b: string) { base = b; apply(); }
export function setTitleBadge(n: number) { badge = n; apply(); }

const SECTIONS: [RegExp, string][] = [
  [/^\/chat\/?$/, "Chat"],
  [/^\/tasks/, "Tasks"],
  [/^\/leads\/dashboard/, "Lead dashboard"],
  [/^\/leads/, "Leads"],
  [/^\/activity/, "Activity"],
  [/^\/search/, "Search"],
  [/^\/team/, "Team"],
  [/^\/settings/, "Settings"],
  [/^\/people/, "People"],
  [/^\/$/, "Home"],
];

/** In the app layout: section name from the address (open chats set their own name). */
export function DocTitle() {
  const path = usePathname();
  useEffect(() => {
    if (/^\/chat\/[^/]+/.test(path)) return; // the chat screen names the conversation
    setTitleBase(SECTIONS.find(([re]) => re.test(path))?.[1] ?? "");
  }, [path]);
  // Next.js writes the page's own <title> ("Connect") after navigating: put ours back whenever that happens
  useEffect(() => {
    const obs = new MutationObserver(apply);
    obs.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => obs.disconnect();
  }, []);
  return null;
}
