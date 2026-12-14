import { fetch as expoFetch } from "expo/fetch";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { offlineText } from "./api";
import { authClient } from "./auth-client";
import { API_URL } from "./config";
import { t } from "./i18n/core";
import { canSendFiles, transport } from "./net";

export type Uploaded = { id: string; name: string; mime: string; size: number };
const MAX = 2 * 1024 * 1024;
const UPLOAD_TIMEOUT_MS = 120_000;

/** Pick a photo / take one / pick a file, then upload it (≤ 2 MB, same rules as the web). */
export async function pickAndUpload(kind: "photo" | "camera" | "file", conversationId: string): Promise<Uploaded | null> {
  let file: { uri: string; name: string; type: string; size?: number } | null = null;
  if (kind === "file") {
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (r.canceled) return null;
    const a = r.assets[0]!;
    file = { uri: a.uri, name: a.name, type: a.mimeType ?? "application/octet-stream", size: a.size };
  } else {
    if (kind === "camera") {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) throw new Error(t("composer.cameraAccess"));
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7 };
    const r = kind === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled) return null;
    const a = r.assets[0]!;
    // Phone photos are 2–5 MB (often HEIC): shrink to max 1600 px JPEG, like other chat apps (~200–600 KB).
    const ctx = ImageManipulator.manipulate(a.uri);
    if (Math.max(a.width, a.height) > 1600) ctx.resize(a.width >= a.height ? { width: 1600 } : { height: 1600 });
    const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
    const base = (a.fileName ?? `photo-${Date.now()}`).replace(/\.[^.]+$/, "");
    file = { uri: img.uri, name: `${base}.jpg`, type: "image/jpeg" };
  }
  if (file.size && file.size > MAX) throw new Error(`“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB — files can be up to 2 MB`);
  const cookie = await authClient.getCookie();
  const url = `${API_URL}/api/chat/files`;
  // A lost connection must end in "couldn't reach", not a spinner that never stops (2 MB on a weak signal ≈ 1 min)
  const noAnswer = () => {
    throw new Error(offlineText());
  };
  let status: number;
  let text: string;
  if (canSendFiles) {
    const headers: Record<string, string> = { Accept: "application/json", ...(cookie ? { Cookie: cookie } : {}) };
    transport.renew(); // asked once and waits long: start on a connection that can't be a dead one
    const r = await transport.write({ url, method: "POST", headers, file: { uri: file.uri, name: file.name, type: file.type, fields: { conversationId } } }, null, UPLOAD_TIMEOUT_MS).catch(noAnswer);
    status = r.status;
    text = r.text;
  } else {
    // expo-file-system's File is a real Blob — the form upload the phone supports (no {uri,name,type} objects).
    const form = new FormData();
    form.append("file", new File(file.uri), file.name);
    form.append("conversationId", conversationId);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), UPLOAD_TIMEOUT_MS);
    try {
      const r = await expoFetch(url, { signal: ctl.signal, method: "POST", body: form, credentials: "omit", headers: cookie ? { Cookie: cookie } : {} });
      status = r.status;
      text = await r.text();
    } catch {
      return noAnswer();
    } finally {
      clearTimeout(timer);
    }
  }
  let data = {} as Uploaded & { error?: string };
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    /* not our answer: "Upload failed" below */
  }
  if (status < 200 || status >= 300 || !data.id) throw new Error(data.error ?? t("composer.uploadFailed"));

  return data;
}

/** Image source with the session, for attachment thumbnails. */
export async function authedSource(path: string) {
  const cookie = await authClient.getCookie();
  return { uri: `${API_URL}${path}`, headers: cookie ? { Cookie: cookie } : undefined };
}
