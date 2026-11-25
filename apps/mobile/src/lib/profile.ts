import { fetch as expoFetch } from "expo/fetch";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { api, friendlyText } from "./api";
import { authClient } from "./auth-client";
import { API_URL } from "./config";
import { fmtDate } from "./dates";
import { t } from "./i18n/core";

/** Who can see a contact field (same three choices as the website's Settings → Profile). */
export type Visibility = "everyone" | "admins" | "me";
export const VISIBILITIES: Visibility[] = ["everyone", "admins", "me"];

/** GET /api/me/profile — my own office profile. */
export type MyProfile = {
  name: string;
  email: string;
  image: string | null;
  title: string | null;
  department: string | null;
  locationId: string | null;
  workPhone: string | null;
  workPhoneVisibility: Visibility;
  mobilePhone: string | null;
  mobilePhoneVisibility: Visibility;
  emailVisibility: Visibility;
  pronouns: string | null;
  about: string | null;
  birthday: string | null; // "MM-DD"
  birthdayVisibility: Visibility;
  locations: { id: string; name: string }[];
  departments: string[];
};

/** GET /api/chat/people/[id] — someone's profile (fields they hide come back null). */
export type PersonProfile = {
  role: string;
  deactivated: boolean;
  title: string | null;
  teams: string[];
  location: string | null;
  timezone: string | null;
  sharedChannels: { id: string; name: string | null; kind: string }[];
  department: string | null;
  pronouns: string | null;
  about: string | null;
  image: string | null;
  email: string | null;
  workPhone: string | null;
  mobilePhone: string | null;
  birthday: string | null;
};

/** Save the fields that changed (POST /api/me/profile). Throws with the server's sentence on failure. */
export const saveProfile = (changes: Record<string, unknown>) => api<{ ok?: boolean }>("/api/me/profile", { method: "POST", body: JSON.stringify(changes) });

/** "MM-DD" → "14 March" in the person's language. */
export function birthdayLabel(b: string | null | undefined) {
  const m = /^(\d{2})-(\d{2})$/.exec(b ?? "");
  if (!m) return null;
  return fmtDate(new Date(2000, Number(m[1]) - 1, Number(m[2]), 12), { day: "numeric", month: "long" });
}

/**
 * Take or choose a square photo, shrink it to 512 px JPEG and upload it as my profile photo.
 * Returns the new photo link, or null when the person cancelled.
 */
export async function pickProfilePhoto(kind: "camera" | "library"): Promise<string | null> {
  if (kind === "camera") {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error(t("profile.cameraAccess"));
  } else {
    const p = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!p.granted && p.accessPrivileges !== "limited") throw new Error(t("profile.libraryAccess"));
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.9 };
  const r = kind === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (r.canceled) return null;
  const a = r.assets[0]!;
  const ctx = ImageManipulator.manipulate(a.uri);
  // Square crop already done by the picker on most phones; make sure of it (centre) for the ones that skip it
  const side = Math.min(a.width, a.height);
  if (a.width && a.height && a.width !== a.height) ctx.crop({ originX: Math.round((a.width - side) / 2), originY: Math.round((a.height - side) / 2), width: side, height: side });
  ctx.resize({ width: 512, height: 512 });
  const img = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  const form = new FormData();
  form.append("photo", new File(img.uri), "photo.jpg");
  const cookie = await authClient.getCookie();
  let res: Response;
  try {
    res = await expoFetch(`${API_URL}/api/me/photo`, { method: "POST", body: form, credentials: "omit", headers: cookie ? { Cookie: cookie } : {} });
  } catch {
    throw new Error(friendlyText(0));
  }
  const data = (await res.json().catch(() => ({}))) as { image?: string; error?: string };
  if (!res.ok || !data.image) throw new Error(friendlyText(res.status, data.error));
  return data.image;
}

/** Remove my profile photo (back to initials). */
export const removeProfilePhoto = () => api<{ ok?: boolean }>("/api/me/photo", { method: "DELETE" });
