import type { Metadata } from "next";
import { legal } from "../legal";

export const metadata: Metadata = { title: "Privacy · JD Connect" };

export default function Privacy() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p>Last updated {legal.updated}. JD Connect (app.jdconnect.in and the JD Connect apps for iPhone and Android) is operated by {legal.entity}. On Google Play the Android app is called “Connect — Team Chat &amp; Leads”. JD Connect is a work tool: your organisation invites you and decides who can see what.</p>

      <h2>What we store</h2>
      <ul>
        <li><strong>Account:</strong> your name, work email, job title, time zone, theme and notification choices, and — if you set one — a password (stored only as a one-way hash).</li>
        <li><strong>Work content:</strong> messages, files (up to 2 MB each), tasks, comments and leads that you and your colleagues add.</li>
        <li><strong>Customer leads</strong> sent to your organisation by its websites (name, phone, email, vehicle, message), so your team can reply.</li>
        <li><strong>Security records:</strong> sign-ins, important changes and the network address (IP) used, to protect accounts and apply your organisation’s office-network rules.</li>
        <li><strong>Phone app:</strong> a push-notification token for your device, its name and app version. Camera, photos and files are used only when you choose to attach something; Face ID / fingerprint stays on your phone (JD Connect only learns “unlocked”).</li>
      </ul>

      <h2>What we don’t do</h2>
      <ul>
        <li>No advertising, no selling or renting of data, no tracking across other apps or websites.</li>
        <li>No phone or SMS access: “Call” and “Text” open your phone’s own apps.</li>
      </ul>

      <h2>Who it’s shared with</h2>
      <ul>
        <li>People in your organisation, according to their role (for example, sales agents see only the leads assigned to them).</li>
        <li>Services that run JD Connect for us: our server host (a private server), email delivery for sign-in codes, and Apple / Google / Expo to deliver push notifications (they receive the notification title and text).</li>
        <li>Your organisation’s own websites, when a lead’s status is synced back to them.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>Chat history and tasks are kept while your organisation uses JD Connect. When your organisation removes you, you lose access; your organisation decides whether your past messages stay. Ask your organisation’s admin to export or delete data.</p>

      <h2>Your choices</h2>
      <ul>
        <li>Change your notifications, theme, time zone and password any time (My profile / You).</li>
        <li>Ask your admin, or us, to see, correct or delete your personal data. You can also delete your account yourself at any time: in the app, You → Delete my account; on the website, Settings → Profile → Delete my account.</li>
      </ul>

      <h2>Contact</h2>
      <p>{legal.email ? <>Email <a className="text-brand-text" href={`mailto:${legal.email}`}>{legal.email}</a>.</> : "Contact your organisation’s JD Connect admin."}</p>
    </>
  );
}
