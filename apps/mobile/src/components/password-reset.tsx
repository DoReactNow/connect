import { useState } from "react";
import { View } from "react-native";
import { Button, Field, T } from "./ui";
import { Spacing } from "@/constants/theme";
import { authClient } from "@/lib/auth-client";

/** Forgot / set password: email a 6-digit code, then choose a new password (also works the first time). */
export function PasswordReset({ initialEmail = "", lockEmail = false, onDone, onCancel }: { initialEmail?: string; lockEmail?: boolean; onDone: (email: string, password: string) => Promise<void> | void; onCancel?: () => void }) {
  const [email, setEmail] = useState(initialEmail);
  const [step, setStep] = useState<"email" | "code">("email");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return setError("Enter your work email");
    setBusy(true);
    setError(null);
    const r = await authClient.emailOtp.requestPasswordReset({ email: e });
    setBusy(false);
    if (r.error) return setError(r.error.status === 429 ? "Too many attempts — wait a minute." : (r.error.message ?? "Couldn't send the code"));
    setEmail(e);
    setStep("code");
  };
  const save = async () => {
    if (!/^\d{6}$/.test(code.trim())) return setError("Enter the 6-digit code from the email");
    if (password.length < 8) return setError("Use at least 8 characters");
    if (password !== confirm) return setError("The two passwords don't match");
    setBusy(true);
    setError(null);
    const r = await authClient.emailOtp.resetPassword({ email, otp: code.trim(), password });
    if (r.error) {
      setBusy(false);
      return setError(r.error.status === 429 ? "Too many attempts — wait a minute." : (r.error.message ?? "That code didn't work"));
    }
    await onDone(email, password);
    setBusy(false);
  };

  return (
    <View style={{ gap: Spacing.three }}>
      {step === "email" ? (
        <>
          <Field accessibilityLabel="Work email" placeholder="you@company.com" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" value={email} onChangeText={setEmail} editable={!lockEmail} onSubmitEditing={() => void send()} />
          <Button label="Email me a code" busy={busy} onPress={() => void send()} />
        </>
      ) : (
        <>
          <T tone="text2">We sent a 6-digit code to {email}.</T>
          <Field accessibilityLabel="Code from the email" placeholder="123456" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} value={code} onChangeText={setCode} style={{ letterSpacing: 6, fontSize: 20 }} />
          <Field accessibilityLabel="New password" placeholder="New password (at least 8 characters)" secureTextEntry textContentType="newPassword" autoComplete="new-password" value={password} onChangeText={setPassword} />
          <Field accessibilityLabel="Type the password again" placeholder="Type it again" secureTextEntry textContentType="newPassword" autoComplete="new-password" value={confirm} onChangeText={setConfirm} onSubmitEditing={() => void save()} />
          <Button label="Save password" busy={busy} onPress={() => void save()} />
          <Button kind="secondary" label="Send a new code" onPress={() => { setStep("email"); setCode(""); setError(null); }} />
        </>
      )}
      {onCancel && <Button kind="secondary" label="Cancel" onPress={onCancel} />}
      {error ? <T tone="danger" accessibilityRole="alert">{error}</T> : null}
    </View>
  );
}
