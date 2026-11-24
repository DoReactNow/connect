import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Field, Screen, T } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { authClient } from "@/lib/auth-client";
import { useTheme } from "@/hooks/use-theme";

/** Same email-code sign-in as app.jdconnect.in (no passwords). */
export default function SignIn() {
  const c = useTheme();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return setError("Enter your work email");
    setBusy(true);
    setError(null);
    const r = await authClient.emailOtp.sendVerificationOtp({ email: e, type: "sign-in" });
    setBusy(false);
    if (r.error) return setError(r.error.message ?? "Couldn't send the code");
    setEmail(e);
    setStep("code");
  };
  const verify = async () => {
    setBusy(true);
    setError(null);
    const r = await authClient.signIn.emailOtp({ email, otp: code.trim() });
    setBusy(false);
    if (r.error) setError(r.error.message ?? "That code didn't work");
  };

  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "center", padding: Spacing.five, gap: Spacing.four }}>
          <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" }}>
            <T size={28} weight="700" style={{ color: c.onBrand }}>C</T>
          </View>
          <T size={28} weight="700">Sign in to Connect</T>
          {step === "email" ? (
            <>
              <T tone="text2">We’ll email you a 6-digit code.</T>
              <Field accessibilityLabel="Work email" placeholder="you@company.com" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" value={email} onChangeText={setEmail} onSubmitEditing={send} returnKeyType="send" />
              <Button label="Email me a code" onPress={send} busy={busy} />
            </>
          ) : (
            <>
              <T tone="text2">Enter the code we sent to {email}.</T>
              <Field accessibilityLabel="Sign-in code" placeholder="123456" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} value={code} onChangeText={setCode} onSubmitEditing={verify} style={{ letterSpacing: 6, fontSize: 22 }} />
              <Button label="Sign in" onPress={verify} busy={busy} disabled={code.trim().length < 6} />
              <Button kind="secondary" label="Use a different email" onPress={() => { setStep("email"); setCode(""); setError(null); }} />
            </>
          )}
          {error ? <T tone="danger" accessibilityRole="alert">{error}</T> : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Screen>
  );
}
