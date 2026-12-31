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

/** Where a file goes. `maxPhoto`: photos are made smaller until they fit. */
type Target = { path: string; fields?: Record<string, string>; fileTypes?: string[]; maxPhoto?: number };

/** Pick a photo / take one / pick a file, then upload it to a chat (≤ 2 MB, same rules as the web). */
export const pickAndUpload = (kind: "photo" | "camera" | "file", conversationId: string) => pickAndSendTo(kind, { path: "/api/chat/files", fields: { conversationId } });

/** For a text to a customer: photos and PDFs, small enough for three in one text. */
export const pickForText = (kind: "photo" | "camera" | "file", leadId: string) => pickAndSendTo(kind, { path: `/api/leads/${leadId}/texts/files`, fileTypes: ["application/pdf"], maxPhoto: 480_000 });

async function pickAndSendTo(kind: "photo" | "camera" | "file", target: Target): Promise<Uploaded | null> {
  let file: { uri: string; name: string; type: string; size?: number } | null = null;
  if (kind === "file") {
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, ...(target.fileTypes ? { type: target.fileTypes } : {}) });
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
    const save = async (side: number, compress: number) => {
      const ctx = ImageManipulator.manipulate(a.uri);
      if (Math.max(a.width, a.height) > side) ctx.resize(a.width >= a.height ? { width: side } : { height: side });
      return (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress });
    };
    let img = await save(1600, 0.75);
    for (const [side, compress] of [[1280, 0.7], [1024, 0.6]] as const) if (target.maxPhoto && new File(img.uri).size > target.maxPhoto) img = await save(side, compress);
    const base = (a.fileName ?? `photo-${Date.now()}`).replace(/\.[^.]+$/, "");
    file = { uri: img.uri, name: `${base}.jpg`, type: "image/jpeg" };
  }
  if (file.size && file.size > MAX) throw new Error(`“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB — files can be up to 2 MB`);
  const cookie = await authClient.getCookie();
  const url = `${API_URL}${target.path}`;
  // A lost connection must end in "couldn't reach", not a spinner that never stops (2 MB on a weak signal ≈ 1 min)
  const noAnswer = () => {
    throw new Error(offlineText());
  };
  let status: number;
  let text: string;
  if (canSendFiles) {
    const headers: Record<string, string> = { Accept: "application/json", ...(cookie ? { Cookie: cookie } : {}) };
    transport.renew(); // asked once and waits long: start on a connection that can't be a dead one
    const r = await transport.write({ url, method: "POST", headers, file: { uri: file.uri, name: file.name, type: file.type, fields: target.fields ?? {} } }, null, UPLOAD_TIMEOUT_MS).catch(noAnswer);
    status = r.status;
    text = r.text;
  } else {
    // expo-file-system's File is a real Blob — the form upload the phone supports (no {uri,name,type} objects).
    const form = new FormData();
    form.append("file", new File(file.uri), file.name);
    for (const [k, v] of Object.entries(target.fields ?? {})) form.append(k, v);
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
