/** Server the app talks to. Simulator dev: local Next.js; real phones: the live site (or EXPO_PUBLIC_API_URL). */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? "http://localhost:3000" : "https://app.jdconnect.in")).replace(/\/$/, "");
