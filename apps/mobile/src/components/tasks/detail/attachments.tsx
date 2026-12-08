import { fetch as expoFetch } from "expo/fetch";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, Share, View } from "react-native";
import { Icon } from "@/components/icon";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { authClient } from "@/lib/auth-client";
import { API_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { t } from "@/lib/i18n/core";
import { showSheet } from "@/lib/sheet";
import { authedSource } from "@/lib/upload";
import { fileExt, fileSize, type Attachment } from "./shared";

/**
 * Task attachments on the phone (phone parity B4, 2026-12-09): the list (pictures show a small preview), tap opens the
 * file, "+ Attach" → Photo library / Take photo / File. Same server rules as the website: up to 2 MB, chat's file types.
 * Task files need the session, which the in-app browser can't send, so a file is downloaded with the session first
 * and then opened in the phone's own preview (Quick Look on iPhone, a viewer app on Android).
 */
const MAX = 2 * 1024 * 1024;

/** Pick a photo / take one / pick a file and attach it to the task (POST /api/tasks/files, like chat's upload). */
async function pickAndAttach(kind: "photo" | "camera" | "file", taskId: string): Promise<boolean> {
  let file: { uri: string; name: string; size?: number } | null = null;
  if (kind === "file") {
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (r.canceled) return false;
    const a = r.assets[0]!;
    file = { uri: a.uri, name: a.name, size: a.size };
  } else {
    if (kind === "camera") {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) throw new Error(t("taskExtras.cameraAccess"));
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7 };
    const r = kind === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled) return false;
    const a = r.assets[0]!;
    // Phone photos are 2–5 MB (often HEIC): shrink to max 1600 px JPEG, like chat
    const ctx = ImageManipulator.manipulate(a.uri);
    if (Math.max(a.width, a.height) > 1600) ctx.resize(a.width >= a.height ? { width: 1600 } : { height: 1600 });
    const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
    file = { uri: img.uri, name: `${(a.fileName ?? `photo-${Date.now()}`).replace(/\.[^.]+$/, "")}.jpg` };
  }
  if (file.size && file.size > MAX) throw new Error(t("taskExtras.tooBig", { name: file.name, size: fileSize(file.size) }));
  const form = new FormData();
  form.append("file", new File(file.uri), file.name);
  form.append("taskId", taskId);
  const cookie = await authClient.getCookie();
  const res = await expoFetch(`${API_URL}/api/tasks/files`, { method: "POST", body: form, credentials: "omit", headers: cookie ? { Cookie: cookie } : {} });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? t("taskExtras.uploadFailed"));
  return true;
}

/** Download the file with the session into the app's cache (kept, so a second tap opens at once). */
async function download(a: Attachment) {
  const root = new Directory(Paths.cache, "task-files", a.id);
  if (!root.exists) root.create({ intermediates: true, idempotent: true });
  const dest = new File(root, a.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_") || "file");
  if (dest.exists && dest.size === a.size) return dest;
  const cookie = await authClient.getCookie();
  return File.downloadFileAsync(`${API_URL}/api/tasks/files/${a.id}?download=1`, dest, { headers: cookie ? { Cookie: cookie } : {}, idempotent: true });
}

/** No preview on this phone (or an older app build): share sheet on iPhone, "save to a folder" on Android. */
async function shareOrSave(f: File, a: Attachment) {
  if (Platform.OS === "ios") {
    await Share.share({ url: f.uri, title: a.name });
    return;
  }
  const dir = await Directory.pickDirectoryAsync();
  const out = dir.createFile(a.name, a.mime);
  await out.write(await f.bytes());
  Alert.alert(t("taskExtras.savedTo", { name: a.name }));
}

async function openAttachment(a: Attachment) {
  const f = await download(a);
  try {
    if (typeof f.preview === "function" && (await f.canPreview({ mimeType: a.mime }))) return await f.preview({ mimeType: a.mime, title: a.name });
  } catch {
    // fall through to share / save
  }
  await shareOrSave(f, a);
}

function Thumb({ id }: { id: string }) {
  const [src, setSrc] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  useEffect(() => {
    let live = true;
    void authedSource(`/api/tasks/files/${id}`).then((s) => live && setSrc(s));
    return () => {
      live = false;
    };
  }, [id]);
  return <Image source={src ?? undefined} style={{ width: 40, height: 40, borderRadius: 10 }} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />;
}

export function AttachmentsSection({ taskId, attachments, onChanged }: { taskId: string; attachments: Attachment[]; onChanged: () => void }) {
  const c = useTheme();
  const tr = useT();
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const attach = (kind: "photo" | "camera" | "file") =>
    void (async () => {
      try {
        setBusy(true);
        if (await pickAndAttach(kind, taskId)) onChanged();
      } catch (e) {
        Alert.alert(tr("taskExtras.couldntAttach"), e instanceof Error ? e.message : tr("common.tryAgain"));
      } finally {
        setBusy(false);
      }
    })();
  const openMenu = () =>
    showSheet(tr("taskExtras.attachA11y"), [
      { label: tr("taskExtras.photoLibrary"), icon: "image", onPress: () => attach("photo") },
      { label: tr("taskExtras.takePhoto"), icon: "camera", onPress: () => attach("camera") },
      { label: tr("taskExtras.file"), icon: "file", onPress: () => attach("file") },
    ]);
  const open = (a: Attachment) => {
    if (opening) return;
    setOpening(a.id);
    void openAttachment(a)
      .catch((e: unknown) => {
        // Closing the Android folder picker without choosing is not an error
        if (e instanceof Error && /cancel/i.test(e.message)) return;
        Alert.alert(tr("taskExtras.couldntOpen"), e instanceof Error ? e.message : tr("common.tryAgain"));
      })
      .finally(() => setOpening(null));
  };
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 18, marginBottom: 6 }}>
        <T size={15} weight="700" style={{ flex: 1 }}>{tr("taskExtras.attachments")}</T>
        {busy ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={c.brandText} />
            <T size={13} tone="text2">{tr("taskExtras.uploading")}</T>
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel={tr("taskExtras.attachA11y")} onPress={openMenu} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="plus" size={16} color={c.brandText} />
            <T size={14} tone="brandText" weight="600">{tr("taskExtras.attach")}</T>
          </Pressable>
        )}
      </View>
      {attachments.map((a) => {
        const img = a.mime.startsWith("image/");
        return (
          <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={tr("taskExtras.openFileA11y", { name: a.name })} onPress={() => open(a)}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, marginBottom: 8, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.hover : c.surface })}>
            {img ? (
              <Thumb id={a.id} />
            ) : (
              <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
                <Icon name="file" size={18} color={c.brandText} />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={14} weight="600" numberOfLines={1}>{a.name}</T>
              <T size={12} tone="text2">{fileExt(a.name)} · {fileSize(a.size)}</T>
            </View>
            {opening === a.id ? <ActivityIndicator size="small" color={c.text2} accessibilityLabel={tr("taskExtras.opening")} /> : <Icon name="download" size={18} color={c.text2} />}
          </Pressable>
        );
      })}
      {!attachments.length && <T tone="muted" size={14}>{tr("taskExtras.noFiles")}</T>}
    </>
  );
}
