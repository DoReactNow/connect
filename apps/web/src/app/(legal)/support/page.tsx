import type { Metadata } from "next";
import { legal } from "../legal";

export const metadata: Metadata = { title: "Support · JD Connect" };

export default function Support() {
  return (
    <>
      <h1>JD Connect support</h1>
      <p>JD Connect is team chat, tasks and leads for your organisation.</p>
      <h2>Common questions</h2>
      <ul>
        <li><strong>Can’t sign in?</strong> Use “Forgot password?” to get a code by email and set a new password, or choose “Email me a code”.</li>
        <li><strong>“Not available on this network”?</strong> Your organisation only allows JD Connect from the office network. JD Connect to the office Wi-Fi or ask your admin.</li>
        <li><strong>No notifications on the phone?</strong> Open the app → You → Notifications on this phone. On Xiaomi, Oppo, Vivo and Realme, allow JD Connect to run in the background.</li>
      </ul>
      <h2>Contact</h2>
      <p>{legal.email ? <>Email <a className="text-brand-text" href={`mailto:${legal.email}`}>{legal.email}</a> — we reply within one working day.</> : "Contact your organisation’s JD Connect admin."}</p>
    </>
  );
}
