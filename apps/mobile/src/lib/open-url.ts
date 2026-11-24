import { router } from "expo-router";

/** Open a link from the server (`/chat/<id>?m=…`, `/tasks?t=JD-12`, `/leads?id=…`) in the matching phone screen. */
export function openUrl(url: string) {
  const chat = url.match(/^\/chat\/([0-9a-f-]{36})/i);
  if (chat) return router.push({ pathname: "/chat/[id]", params: { id: chat[1]! } });
  const task = url.match(/[?&]t=([A-Za-z]+-\d+)/);
  if (task) return router.push({ pathname: "/task/[key]", params: { key: task[1]! } });
  const lead = url.match(/[?&]id=([0-9a-f-]{36})/i);
  if (url.startsWith("/leads") && lead) return router.push({ pathname: "/lead/[id]", params: { id: lead[1]! } });
  router.push("/notifications" as never);
}

