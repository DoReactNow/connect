import { APP_NAME } from "@/lib/brand";
import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, Pressable, Share, View } from "react-native";
import { Button, Card, Field, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";

type Info = { enabled: boolean; hasPassword: boolean; required: boolean };
type Step = { kind: "idle" } | { kind: "scan"; uri: string; secret: string; codes: string[] } | { kind: "codes"; codes: string[] };

// Turning it on refreshes the sign-in session, which re-draws the app; keep the new backup codes here (memory only)
// so the screen comes back showing them instead of skipping straight past.
let unsavedCodes: string[] | null = null;
export const hasUnsavedBackupCodes = () => Boolean(unsavedCodes);

const secretOf = (uri: string) => uri.match(/[?&]secret=([^&]+)/)?.[1] ?? "";
const errText = (e: { message?: string; status?: number } | null | undefined, fallback: string) => (e?.status === 429 ? "Too many tries — wait a few seconds." : e?.message || fallback);

/**
 * Two-step sign-in on the phone (same as Settings → Security on the website): turn on with an authenticator app,
 * see backup codes, make new ones, turn off. On a phone you can't scan your own screen, so it offers
 * "Open in authenticator app" and a copyable key instead of a QR code.
 */
export function TwoFactorPanel({ onEnabled }: { onEnabled?: () => void }) {
  const c = useTheme();
  const [info, setInfo] = useState<Info | null>(null);
  const [step, setStep] = useState<Step>(unsavedCodes ? { kind: "codes", codes: unsavedCodes } : { kind: "idle" });
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => api<Info>("/api/m/security").then(setInfo).catch((e: Error) => setError(e.message)), []);
  useEffect(() => void load(), [load]);
  const pw = info?.hasPassword ? { password } : {};
  const needPw = () => (info?.hasPassword && !password ? (setError(`Enter your ${APP_NAME} password first.`), true) : false);
  const record = () => api("/api/m/security", { method: "POST", body: "{}" }).catch(() => {});

  async function start() {
    setError(null);
    if (needPw()) return;
    setBusy(true);
    const { data, error } = await authClient.twoFactor.enable({ ...(pw as { password: string }), method: "totp" } as never);
    setBusy(false);
    const d = data as { totpURI?: string; backupCodes?: string[] } | null;
    if (error || !d?.totpURI) return setError(errText(error, "Couldn’t start set-up"));
    setStep({ kind: "scan", uri: d.totpURI, secret: secretOf(d.totpURI), codes: d.backupCodes ?? [] });
  }

  async function verify() {
    if (step.kind !== "scan") return;
    setError(null);
    setBusy(true);
    const { error } = await authClient.twoFactor.verifyTotp({ code: code.trim() });
    if (error) {
      setBusy(false);
      return setError(errText(error, "That code didn’t work — check the time on your phone and try again."));
    }
    unsavedCodes = step.codes;
    await record();
    setBusy(false);
    setCode("");
    setStep({ kind: "codes", codes: step.codes });
  }

  async function newCodes() {
    setError(null);
    if (needPw()) return;
    setBusy(true);
    const { data, error } = await authClient.twoFactor.generateBackupCodes(pw as { password: string });
    setBusy(false);
    if (error || !data) return setError(errText(error, "Couldn’t make new codes"));
    setStep({ kind: "codes", codes: data.backupCodes });
  }

  function turnOff() {
    setError(null);
    if (needPw()) return;
    Alert.alert("Turn off two-step sign-in?", "Signing in will only need your password or email code.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Turn off",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          const { error } = await authClient.twoFactor.disable(pw as { password: string });
          if (error) {
            setBusy(false);
            return setError(errText(error, "Couldn’t turn it off"));
          }
          await record();
          setBusy(false);
          setPassword("");
          void load();
        },
      },
    ]);
  }

  const errorLine = error ? <T tone="danger" size={14}>{error}</T> : null;
  const pwField = info?.hasPassword ? (
    <Field secureTextEntry autoComplete="current-password" textContentType="password" accessibilityLabel="Your password" placeholder={`Your ${APP_NAME} password`} value={password} onChangeText={setPassword} />
  ) : null;

  if (step.kind === "codes")
    return (
      <Card style={{ gap: 12 }}>
        <T size={17} weight="700">Save your backup codes</T>
        <T tone="text2" size={14}>Each code works once if you lose this phone. Keep them somewhere safe — a password manager or a note only you can open.</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {step.codes.map((x) => (
            <View key={x} style={{ width: "47%", borderRadius: 8, backgroundColor: c.well, paddingVertical: 6, alignItems: "center" }}>
              <T size={15} style={{ fontFamily: "Menlo" }}>{x}</T>
            </View>
          ))}
        </View>
        <Button kind="secondary" label="Share or save…" onPress={() => void Share.share({ message: `${APP_NAME} backup codes — each works once.\n\n${step.codes.join("\n")}` })} />
        <Button
          label="I’ve saved them"
          onPress={() => {
            unsavedCodes = null;
            setStep({ kind: "idle" });
            setPassword("");
            void load();
            onEnabled?.();
          }}
        />
      </Card>
    );

  if (step.kind === "scan")
    return (
      <Card style={{ gap: 12 }}>
        <T size={17} weight="700">Add {APP_NAME} to your authenticator app</T>
        <T tone="text2" size={14}>Use Google Authenticator, Microsoft Authenticator, 1Password or similar.</T>
        <Button label="Open in authenticator app" onPress={() => void Linking.openURL(step.uri).catch(() => setError("No authenticator app found — install one, or type the key below into it."))} />
        <T tone="text2" size={14}>Or add an account → “Enter a setup key” (time-based) and type this key:</T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Copy setup key"
          onPress={() => void Clipboard.setStringAsync(step.secret).then(() => Alert.alert("Copied", "Paste the key into your authenticator app."))}
          style={{ borderRadius: 10, backgroundColor: c.well, padding: 12, alignItems: "center", gap: 4 }}
        >
          <T size={17} weight="600" selectable style={{ fontFamily: "Menlo", letterSpacing: 1 }}>{step.secret.match(/.{1,4}/g)?.join(" ")}</T>
          <T size={12} tone="brandText" weight="600">Tap to copy</T>
        </Pressable>
        <T size={14} weight="600">Then enter the 6-digit code it shows</T>
        <Field
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
          accessibilityLabel="Authenticator code"
          placeholder="123456"
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, ""))}
          onSubmitEditing={() => void verify()}
          style={{ letterSpacing: 6, fontSize: 22, textAlign: "center" }}
        />
        {errorLine}
        <Button label="Turn on" busy={busy} disabled={code.length < 6} onPress={() => void verify()} />
        <Button kind="secondary" label="Cancel" onPress={() => setStep({ kind: "idle" })} />
      </Card>
    );

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T size={17} weight="700" style={{ flex: 1 }}>Two-step sign-in</T>
        {info && (
          <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: info.enabled ? c.successTint : c.hover }}>
            <T size={13} weight="600" style={{ color: info.enabled ? c.success : c.text2 }}>{info.enabled ? "On" : "Off"}</T>
          </View>
        )}
      </View>
      <T tone="text2" size={14}>
        {info?.enabled
          ? `After your password or email code, ${APP_NAME} asks for a code from your authenticator app.`
          : "Add a code from an authenticator app after your password or email code — so a stolen password or inbox isn’t enough."}
      </T>
      {info && pwField}
      {errorLine}
      {info &&
        (info.enabled ? (
          <>
            <Button kind="secondary" label="New backup codes" busy={busy} onPress={() => void newCodes()} />
            <Button kind="secondary" label="Turn off" busy={busy} onPress={turnOff} />
          </>
        ) : (
          <Button label="Set up two-step sign-in" busy={busy} onPress={() => void start()} />
        ))}
    </Card>
  );
}
