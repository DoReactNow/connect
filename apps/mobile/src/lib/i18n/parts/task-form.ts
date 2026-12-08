/**
 * Full New task form, templates, automations — phone parity B5 + B6 — English + Hindi in one file so each area can be added on its own. Merged into en.ts / hi.ts as
 * t("taskForm.…"). Hindi must have every English key (TypeScript checks).
 */
export const taskFormEn = {
  title: "New task",
};

export const taskFormHi: typeof taskFormEn = {
  title: "नया Task",
};
