import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { fullNameProblem, joinName } from "@connect/shared";
import { Button, Field, Screen, T } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { endSession } from "@/lib/session";
import { rpc } from "@/lib/rpc";

/**
 * Shown instead of the app until the person has a first AND last name (Amit 2026-11-26) — new accounts, and
 * older ones that only have one word. Same rule as the website (@connect/shared fullNameProblem).
 */
export default function YourName() {
  const { data: session, refetch } = authClient.useSession();
  const [first0 = "", ...rest] = (session?.user.name ?? "").trim().split(/\s+/);
  const [first, setFirst] = useState(first0);
  const [last, setLast] = useState(rest.join(" "));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const name = joinName(first, last);
    const problem = !first.trim() ? "Enter your first name." : !last.trim() ? "Enter your last name." : fullNameProblem(name);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await rpc("me.name", { name });
      await refetch(); // the app opens once the session has the full name
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save — try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
            <T size={26} weight="700" style={{ marginTop: 16 }}>What’s your name?</T>
            <T tone="text2">Your first and last name. Your team sees it in chats, on tasks and on leads.</T>
            <View style={{ gap: 6 }}>
              <T size={13} weight="600">First name</T>
              <Field value={first} onChangeText={(v) => { setFirst(v); setError(null); }} placeholder="e.g. Ravi" autoFocus autoCapitalize="words" textContentType="givenName" autoComplete="name-given" maxLength={30} returnKeyType="next" />
            </View>
            <View style={{ gap: 6 }}>
              <T size={13} weight="600">Last name</T>
              <Field value={last} onChangeText={(v) => { setLast(v); setError(null); }} placeholder="e.g. Kumar" autoCapitalize="words" textContentType="familyName" autoComplete="name-family" maxLength={30} returnKeyType="done" onSubmitEditing={() => void save()} />
            </View>
            {error ? <T tone="danger" accessibilityRole="alert">{error}</T> : null}
            <Button label={busy ? "Saving…" : "Continue"} busy={busy} onPress={() => void save()} />
            <Button kind="secondary" label="Sign out" onPress={() => void endSession()} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Screen>
  );
}
