"use client";

import { useScheduled } from "./extras";
import { ScheduledList } from "./schedule";

/** Chat list "Scheduled" filter (shown while I have scheduled messages): the list with edit / send now / cancel. */
export function ScheduledFilter({ onOpen }: { onOpen: (url: string) => void }) {
  return (
    <div className="px-0.5 pt-1">
      <ScheduledList onOpen={onOpen} />
    </div>
  );
}

/** How many of my scheduled messages are waiting (or failed and need a look). */
export function useScheduledCount() {
  return useScheduled().items.length;
}
