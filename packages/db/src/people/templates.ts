/** Starting templates for a new organisation (wizard step 2). Pure data — safe to import in the browser. */
export const ORG_TEMPLATES = {
  sales: { label: "Sales", description: "Pipeline, wins and incoming leads", channels: ["general", "sales-pipeline", "deals-won", "leads"], projects: ["Pipeline follow-ups"] },
  support: { label: "Support", description: "Escalations and customer feedback", channels: ["general", "support-escalations", "customer-feedback"], projects: ["Ticket queue"] },
  engineering: { label: "Engineering", description: "Code, incidents and releases", channels: ["general", "frontend", "backend", "incidents", "releases"], projects: ["Sprint board", "Bugs"] },
  hr: { label: "HR", description: "Announcements, hiring and people ops", channels: ["general", "announcements", "hiring", "people-ops"], projects: ["Hiring pipeline", "Onboarding"] },
  general: { label: "General", description: "A simple start for any team", channels: ["general", "random", "announcements"], projects: ["Team to-dos"] },
  empty: { label: "Start empty", description: "Just #general — build the rest yourself", channels: ["general"], projects: [] },
} as const satisfies Record<string, { label: string; description: string; channels: readonly string[]; projects: readonly string[] }>;
export type OrgTemplate = keyof typeof ORG_TEMPLATES;

export const TEAM_SIZES = ["1–10", "11–50", "51–200", "201–1000", "1000+"] as const;

const RESERVED_SLUGS = new Set(["admin", "api", "app", "www", "hrm", "join", "invite", "sign-in", "settings", "chat", "tasks", "leads", "help", "support", "connect", "static", "_next"]);

export function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

export function slugProblem(slug: string): string | null {
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug)) return "Use 3–40 lower-case letters, numbers or dashes";
  if (RESERVED_SLUGS.has(slug)) return "That address is reserved";
  return null;
}
