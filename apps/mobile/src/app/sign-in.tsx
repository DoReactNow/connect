import { Image } from "expo-image";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PasswordReset } from "@/components/password-reset";
import { Button, Field, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { authClient } from "@/lib/auth-client";

type Mode = "password" | "code" | "verify" | "reset";

/** Sign in with email + password, or an email code (no password needed), or set / reset a password. */
export default function SignIn() {
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clean = () => email.trim().toLowerCase();
  const validEmail = () => /^\S+@\S+\.\S+$/.test(clean());

  const signInPassword = async () => {
    if (!validEmail()) return setError("Enter your work email");
    if (!password) return setError("Enter your password, or use a code instead");
    setBusy(true);
    setError(null);
    const r = await authClient.signIn.email({ email: clean(), password });
    setBusy(false);
    if (r.error) setError(r.error.status === 429 ? "Too many attempts — wait a minute." : "Wrong email or password. No password yet? Tap “Forgot password” to set one.");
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
    if (r.error) setError(r.error.message ?? "That code didn't work");
  };
  const go = (m: Mode) => {
    setError(null);
    setMode(m);
  };

  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: Spacing.five, gap: Spacing.four }} keyboardShouldPersistTaps="handled">
            <Image source={require("@/../assets/images/icon.png")} style={{ width: 56, height: 56, borderRadius: 16 }} accessibilityLabel="Connect" />
            <T size={28} weight="700">{mode === "reset" ? "Forgot or set your password" : "Sign in to Connect"}</T>

            {mode === "password" && (
              <>
                <Field accessibilityLabel="Work email" placeholder="you@company.com" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" value={email} onChangeText={setEmail} returnKeyType="next" />
                <Field accessibilityLabel="Password" placeholder="Password" secureTextEntry autoComplete="current-password" textContentType="password" value={password} onChangeText={setPassword} onSubmitEditing={() => void signInPassword()} returnKeyType="go" />
                <Button label="Sign in" onPress={() => void signInPassword()} busy={busy} />
                <Pressable accessibilityRole="button" onPress={() => go("reset")} hitSlop={8}><T tone="brandText" weight="600" style={{ textAlign: "center" }}>Forgot password?</T></Pressable>
                <Button kind="secondary" label="Email me a code instead" onPress={() => go("code")} />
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
                    }
                  }}
                />
              </>
            )}
            {error ? <T tone="danger" accessibilityRole="alert">{error}</T> : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Screen>
  );
}
