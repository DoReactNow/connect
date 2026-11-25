import { router } from "expo-router";
import type { ReactNode } from "react";
import { Alert, Linking, Platform, Text, View } from "react-native";
import { useTheme } from "@/hooks/use-theme";
import { t as tr } from "@/lib/i18n/core";
import { CustomEmojiImage, useChatExtras } from "./round2";

/**
 * Message text on the phone, same rules as the website (apps/web/src/components/chat/message-text.tsx):
 * ```code blocks```, `code`, **bold**, _italic_, ~strike~, tappable links, <@userId> mentions (mine highlighted),
 * @channel / @here, :custom_emoji: (the team's own pictures), line breaks. Plain Text only — nothing in a message can run as code.
 */
const TOKEN = /(`[^`\n]+`)|(<@[A-Za-z0-9_-]+>|<!team:[0-9a-f-]{36}\|[^>\n]{1,80}>)|(https?:\/\/[^\s<>()"']+)|(\*\*[^*\n]+\*\*)|(\b_[^_\n]+_\b)|(~[^~\n]+~)|((?:^|(?<=\s))@(?:channel|here|everyone)\b)|(:[a-z0-9_-]{2,32}:)/g;
export const MONO = Platform.OS === "ios" ? "Menlo" : "monospace";

export function openLink(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert(tr("chat.couldntOpenLink"), url)
);
}

export function MessageText({ body, name, me, own }: { body: string; name: (id: string) => string; me?: string; own: boolean }) {
  const c = useTheme();
  const { emojiMap } = useChatExtras();
  const color = own ? c.onBrand : c.text;
  const parts = body.split(/```/);
  // Text before/after code blocks is inline; odd parts are the blocks themselves
  return (
    <View style={{ gap: 4 }}>
      {parts.map((part, i) => {
        if (i % 2 === 1)
          return (
            <View key={i} style={{ borderRadius: 8, backgroundColor: own ? "rgba(255,255,255,0.16)" : c.code, paddingHorizontal: 10, paddingVertical: 8 }}>
              <Text selectable style={{ fontFamily: MONO, fontSize: 13, lineHeight: 19, color }}>{part.replace(/^\w*\n/, "").replace(/\n$/, "")}</Text>
            </View>
          );
        // Around a code block the line breaks belong to the block, not to the text
        const text = parts.length > 1 ? part.replace(/^\n+|\n+$/g, "") : part;
        if (!text) return null;
        return (
          <Text key={i} style={{ color, fontSize: 15, lineHeight: 21 }}>
            {inline(text, { c, own, me, name, emoji: emojiMap })}
          </Text>
        );
      })}
    </View>
  );
}

function inline(text: string, o: { c: ReturnType<typeof useTheme>; own: boolean; me?: string; name: (id: string) => string; emoji: Map<string, string> }): ReactNode[] {
  const big = /^(\s*:[a-z0-9_-]{2,32}:\s*){1,5}$/.test(text) && [...text.matchAll(/:([a-z0-9_-]{2,32}):/g)].every((x) => o.emoji.has(x[1]!));
  const { c, own } = o;
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(TOKEN)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const t = m[0];
    // Non-breaking padding: a plain space let iOS wrap it and paint the code background on the line above
    if (m[1]) out.push(<Text key={k++} style={{ fontFamily: MONO, fontSize: 13, backgroundColor: own ? "rgba(255,255,255,0.16)" : c.code }}>{`\u00A0${t.slice(1, -1)}\u00A0`}</Text>);
    else if (m[2] && t.startsWith("<!team:")) {
      // @group (a Team)
      out.push(<Text key={k++} style={{ fontWeight: "700", color: own ? c.onBrand : c.brandText, backgroundColor: own ? undefined : c.tint }}>@{t.slice(t.indexOf("|") + 1, -1)}</Text>);
    } else if (m[2]) {
      const id = t.slice(2, -1);
      const mine = id === o.me;
      out.push(
        <Text key={k++} accessibilityRole="link" onPress={() => router.push({ pathname: "/person/[id]" as never, params: { id, name: o.name(id) } as never })} style={{ fontWeight: "700", color: own ? c.onBrand : mine ? c.warning : c.brandText, backgroundColor: own ? undefined : mine ? c.warnTint : c.tint }}>
          @{o.name(id)}
        </Text>,
      );
    } else if (m[3]) {
      const url = t.replace(/[.,;:!?]+$/, "");
      out.push(
        <Text key={k++} accessibilityRole="link" onPress={() => openLink(url)} suppressHighlighting={false} style={{ color: own ? c.onBrand : c.brandText, textDecorationLine: "underline" }}>
          {url}
        </Text>,
      );
      if (url.length < t.length) out.push(t.slice(url.length));
    } else if (m[4]) out.push(<Text key={k++} style={{ fontWeight: "700" }}>{t.slice(2, -2)}</Text>);
    else if (m[5]) out.push(<Text key={k++} style={{ fontStyle: "italic" }}>{t.slice(1, -1)}</Text>);
    else if (m[6]) out.push(<Text key={k++} style={{ textDecorationLine: "line-through" }}>{t.slice(1, -1)}</Text>);
    else if (m[7]) out.push(<Text key={k++} style={{ fontWeight: "700", color: own ? c.onBrand : c.warning, backgroundColor: own ? undefined : c.warnTint }}>{t}</Text>);
    else if (m[8]) {
      const url = o.emoji.get(t.slice(1, -1));
      out.push(url ? <CustomEmojiImage key={k++} url={url} name={t.slice(1, -1)} size={big ? 34 : 19} /> : t); // not ours (e.g. "10:30:45") → text
    }
    last = idx + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** One line, no formatting marks (quotes, previews, notifications). Same as the website's plainLine. */
export function plainLine(body: string, name: (id: string) => string) {
  return body
    .replace(/```[\s\S]*?```/g, "[code]")
    .replace(/<!team:[0-9a-f-]{36}\|([^>\n]{1,80})>/g, "@$1")
    .replace(/<@([A-Za-z0-9_-]+)>/g, (_, id: string) => `@${name(id)}`)
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
