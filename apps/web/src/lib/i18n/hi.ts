/**
 * Hindi (हिन्दी) — same keys as en.ts. Natural workplace Hindi in Devanagari; product words people say in English
 * (Chat, Task, Lead, Admin, Email, Online, …) are written in Devanagari as they're spoken (चैट, टास्क, लीड, एडमिन).
 * Names, channel names, message text and the brand "Connect" are never translated.
 */
import type { Shape } from "./core";
import type { en } from "./en";
import { commonHi, errorsHi, timeHi } from "./parts/common";
import { navHi } from "./parts/nav";
import { homeHi } from "./parts/home";
import { activityHi } from "./parts/activity";
import { searchHi } from "./parts/search";
import { paletteHi } from "./parts/palette";
import { chatHi } from "./parts/chat";
import { messageHi } from "./parts/message";
import { tasksHi } from "./parts/tasks";
import { leadsHi } from "./parts/leads";
import { settingsHi } from "./parts/settings";
import { authHi } from "./parts/auth";
import { adminHi } from "./parts/admin";

export const hi: Shape<typeof en> = {
  common: commonHi,
  errors: errorsHi,
  time: timeHi,
  nav: navHi,
  home: homeHi,
  activity: activityHi,
  search: searchHi,
  palette: paletteHi,
  chat: chatHi,
  message: messageHi,
  tasks: tasksHi,
  leads: leadsHi,
  settings: settingsHi,
  auth: authHi,
  admin: adminHi,
};
