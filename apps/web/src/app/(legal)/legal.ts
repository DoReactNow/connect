/** Who runs Connect and how to reach them — set on the server (.env) so the pages never show a made-up name. */
export const legal = {
  entity: process.env.LEGAL_ENTITY_NAME?.trim() || "the company that runs your JD Connect workspace",
  email: process.env.SUPPORT_EMAIL?.trim() || null,
  updated: "24 November 2026",
};
