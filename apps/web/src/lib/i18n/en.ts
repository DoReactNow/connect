/**
 * English — the source strings for every interface language (R2-11). Grouped by area; each area lives in
 * parts/<area>.ts next to its Hindi. Add a key there in both `…En` and `…Hi` (TypeScript fails if Hindi lacks one).
 */
import { commonEn, errorsEn, timeEn } from "./parts/common";
import { navEn } from "./parts/nav";
import { homeEn } from "./parts/home";
import { activityEn } from "./parts/activity";
import { searchEn } from "./parts/search";
import { paletteEn } from "./parts/palette";
import { chatEn } from "./parts/chat";
import { messageEn } from "./parts/message";
import { tasksEn } from "./parts/tasks";
import { leadsEn } from "./parts/leads";
import { settingsEn } from "./parts/settings";
import { authEn } from "./parts/auth";
import { adminEn } from "./parts/admin";

export const en = {
  common: commonEn,
  errors: errorsEn,
  time: timeEn,
  nav: navEn,
  home: homeEn,
  activity: activityEn,
  search: searchEn,
  palette: paletteEn,
  chat: chatEn,
  message: messageEn,
  tasks: tasksEn,
  leads: leadsEn,
  settings: settingsEn,
  auth: authEn,
  admin: adminEn,
};
