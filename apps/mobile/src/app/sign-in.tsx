import { APP_NAME } from "@/lib/brand";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PasswordReset } from "@/components/password-reset";
import { Button, Field, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import * as Linking from "expo-linking";
import { AUTH_SCHEME, authClient } from "@/lib/auth-client";
import { KeyboardLift } from "@/components/keyboard-lift";
import { API_URL } from "@/lib/config";

type Mode = "password" | "code" | "verify" | "reset" | "twofa";

/** Better Auth answers { twoFactorRedirect: true } when the person has two-step sign-in on (Phase 6). */
const needs2fa = (d: unknown) => Boolean(d && typeof d === "object" && "twoFactorRedirect" in d);

/** Sign in with email + password, or an email code (no password needed), or set / reset a password. */
export default function SignIn() {
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [totp, setTotp] = useState("");
  const [backup, setBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Google / Microsoft buttons only when the server has their keys (same rule as the website)
  const [providers, setProviders] = useState<{ google: boolean; microsoft: boolean }>({ google: false, microsoft: false });
  useEffect(() => {
    fetch(`${API_URL}/api/m/auth-providers`)
      .then((r) => (r.ok ? r.json() : null))
      // Not on iPhone: Apple rule 4.8 would then require "Sign in with Apple" too (decision 2026-12-12, docs/APP_STORE.md)
      .then((p) => p && Platform.OS !== "ios" && setProviders({ google: Boolean(p.google), microsoft: Boolean(p.microsoft) }))
      .catch(() => {});
  }, []);
  const social = async (provider: "google" | "microsoft") => {
    setBusy(true);
    setError(null);
    // Back into the app through its own scheme (in.jdconnect.app:// from build 1.1.0; lib/auth-client.ts)
    const r = await authClient.signIn.social({ provider, callbackURL: Linking.createURL("/", { scheme: AUTH_SCHEME }) });
    setBusy(false);
    if (r.error) setError(r.error.message ?? "Couldn't sign in — try your email instead.");
  };
  const clean = () => email.trim().toLowerCase();
  const validEmail = () => /^\S+@\S+\.\S+$/.test(clean());

  const signInPassword = async () => {
    if (!validEmail()) return setError("Enter your work email");
    if (!password) return setError("Enter your password, or use a code instead");
    setBusy(true);
    setError(null);
    const r = await authClient.signIn.email({ email: clean(), password });
    setBusy(false);
    if (r.error) return setError(r.error.status === 429 ? "Too many attempts — wait a minute." : "Wrong email or password. No password yet? Tap “Forgot password” to set one.");
    if (needs2fa(r.data)) go("twofa");
  };
  const sendCode = async () => {
    if (!validEmail()) return setError("Enter your work email");
    setBusy(true);
    setError(null);
    const r = await authClient.emailOtp.sendVerificationOtp({ email: clean(), type: "sign-in" });
    setBusy(false);
    if (r.error) return setError(r.error.status === 429 ? "Too many attempts — wait a minute." : (r.error.message ?? "Couldn't send the code"));
    setEmail(clean());
    setMode("verify");
  };
  const verify = async () => {
    setBusy(true);
    setError(null);
    const r = await authClient.signIn.emailOtp({ email, otp: code.trim() });
    setBusy(false);
    if (r.error) return setError(r.error.message ?? "That code didn't work");
    if (needs2fa(r.data)) go("twofa");
  };
  const verify2fa = async () => {
    setBusy(true);
    setError(null);
    const c = totp.trim();
    const r = backup ? await authClient.twoFactor.verifyBackupCode({ code: c, trustDevice: true }) : await authClient.twoFactor.verifyTotp({ code: c, trustDevice: true });
    setBusy(false);
    if (r.error) setError(r.error.status === 429 ? "Too many tries — wait a few seconds." : backup ? "That backup code didn't work (each works once)." : "That code isn't right — try the newest one from your app.");
  };
  const go = (m: Mode) => {
    setError(null);
    setMode(m);
  };

  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardLift>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: Spacing.five, gap: Spacing.four }} keyboardShouldPersistTaps="handled">
            <Image source={require("@/../assets/images/icon.png")} style={{ width: 56, height: 56, borderRadius: 16 }} accessibilityLabel={`${APP_NAME}`} />
            <T size={28} weight="700">{mode === "reset" ? "Forgot or set your password" : `Sign in to ${APP_NAME}`}</T>

            {mode === "password" && (
              <>
                <Field accessibilityLabel="Work email" placeholder="you@company.com" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" value={email} onChangeText={setEmail} returnKeyType="next" />
                <Field accessibilityLabel="Password" placeholder="Password" secureTextEntry autoComplete="current-password" textContentType="password" value={password} onChangeText={setPassword} onSubmitEditing={() => void signInPassword()} returnKeyType="go" />
                <Button label="Sign in" onPress={() => void signInPassword()} busy={busy} />
                <Pressable accessibilityRole="button" onPress={() => go("reset")} hitSlop={8}><T tone="brandText" weight="600" style={{ textAlign: "center" }}>Forgot password?</T></Pressable>
                <Button kind="secondary" label="Email me a code instead" onPress={() => go("code")} />
                {providers.google ? <Button kind="secondary" label="Continue with Google" onPress={() => void social("google")} disabled={busy} /> : null}
                {providers.microsoft ? <Button kind="secondary" label="Continue with Microsoft" onPress={() => void social("microsoft")} disabled={busy} /> : null}
                <T tone="text2" style={{ textAlign: "center" }}>New to {APP_NAME}? Tap “Email me a code” and use your work email — we’ll set up your account.</T>
              </>
            )}
            {mode === "code" && (
              <>
                <T tone="text2">We’ll email you a 6-digit code — no password needed.</T>
                <Field accessibilityLabel="Work email" placeholder="you@company.com" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" value={email} onChangeText={setEmail} onSubmitEditing={() => void sendCode()} returnKeyType="send" />
                <Button label="Email me a code" onPress={() => void sendCode()} busy={busy} />
                <Button kind="secondary" label="Use my password" onPress={() => go("password")} />
              </>
            )}
            {mode === "verify" && (
              <>
                <T tone="text2">Enter the code we sent to {email}.</T>
                <Field accessibilityLabel="Sign-in code" placeholder="123456" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} value={code} onChangeText={setCode} onSubmitEditing={() => void verify()} style={{ letterSpacing: 6, fontSize: 22 }} />
                <Button label="Sign in" onPress={() => void verify()} busy={busy} disabled={code.trim().length < 6} />
                <Button kind="secondary" label="Use a different email" onPress={() => { setCode(""); go("code"); }} />
              </>
            )}
            {mode === "twofa" && (
              <>
                <T tone="text2">{backup ? "Enter one of the backup codes you saved." : "Two-step sign-in is on. Enter the 6-digit code from your authenticator app."}</T>
                <Field accessibilityLabel={backup ? "Backup code" : "Authenticator code"} placeholder={backup ? "Backup code" : "123456"} keyboardType={backup ? "default" : "number-pad"} autoCapitalize="none" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={backup ? 20 : 6} value={totp} onChangeText={setTotp} onSubmitEditing={() => void verify2fa()} style={{ letterSpacing: 6, fontSize: 22 }} />
                <Button label="Sign in" onPress={() => void verify2fa()} busy={busy} disabled={totp.trim().length < 6} />
                <Button kind="secondary" label={backup ? "Use my authenticator app" : "Lost your phone? Use a backup code"} onPress={() => { setTotp(""); setBackup((b) => !b); setError(null); }} />
                <Button kind="secondary" label="Start again" onPress={() => { setTotp(""); setBackup(false); go("password"); }} />
              </>
            )}
            {mode === "reset" && (
              <>
                <T tone="text2">We’ll email you a code, then you choose a new password. Use this the first time too.</T>
                <PasswordReset
                  initialEmail={email}
                  onCancel={() => go("password")}
                  onDone={async (e, pw) => {
                    const r = await authClient.signIn.email({ email: e, password: pw });
                    if (r.error) {
                      setEmail(e);
                      go("password");
                    } else if (needs2fa(r.data)) go("twofa");
                  }}
                />
              </>
            )}
            {error ? <T tone="danger" accessibilityRole="alert">{error}</T> : null}
            {/* App Store 1.2: everyone who signs in or registers here accepts the Terms (no offensive content, no abuse) */}
            <T tone="muted" size={12} style={{ textAlign: "center" }}>
              By continuing you agree to the{" "}
              <T tone="brandText" size={12} weight="600" accessibilityRole="link" onPress={() => void Linking.openURL(`${API_URL}/terms`)}>Terms of Service</T>
              {" "}— no offensive content and no abusive behaviour — and the{" "}
              <T tone="brandText" size={12} weight="600" accessibilityRole="link" onPress={() => void Linking.openURL(`${API_URL}/privacy`)}>Privacy Policy</T>.
            </T>
          </ScrollView>
        </KeyboardLift>
      </SafeAreaView>
    </Screen>
  );
}
