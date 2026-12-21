import type { Metadata } from "next";
import Link from "next/link";
import { legal } from "../legal";

export const metadata: Metadata = { title: "Terms · JD Connect" };

/** Terms of Service — DRAFT, to be reviewed by a lawyer before Connect is sold to other organisations. */
export default function Terms() {
  return (
    <>
      <h1>Terms of Service</h1>
      <p>
        Last updated {legal.updated}. JD Connect (app.jdconnect.in and the JD Connect apps for desktop, iPhone and Android; on Google Play the Android app is called “Connect — Team Chat &amp; Leads”) is provided by {legal.entity} (“we”). These terms
        are between us and the organisation that uses JD Connect (“your organisation”, the customer). By signing in you agree to them on your organisation’s behalf
        or as one of its users.
      </p>

      <h2>1. Accounts</h2>
      <ul>
        <li>Your organisation’s owners and admins decide who joins, what role each person has, and can switch anyone off.</li>
        <li>Keep your sign-in safe. Use your own work email; don’t share accounts. Tell your admin or us straight away if you think someone else used your account.</li>
        <li>You must be allowed to accept these terms for your organisation (for example, you work there and are 18 or older).</li>
      </ul>

      <h2>2. Acceptable use</h2>
      <p>Use JD Connect for lawful work. Don’t:</p>
      <ul>
        <li>send spam, malware, or content that is illegal, abusive, or infringes someone else’s rights;</li>
        <li>try to get into other organisations’ data, test our security without written permission, or overload the service;</li>
        <li>copy, resell, or build a competing product from JD Connect itself.</li>
      </ul>
      <p>We may pause an account or organisation that breaks these rules, and we’ll tell the organisation’s owners why unless the law stops us.</p>
      <p>
        <strong>Zero tolerance for objectionable content and abusive users.</strong> Harassment, threats, hate speech, sexual or violent content, and
        bullying are not allowed anywhere in JD Connect. Offensive words are hidden automatically when they are posted. Anyone can report a message or a
        person (hold a message, or open their profile, and choose Report) and block a person so they can no longer contact them. Reports go to the
        organisation’s owners and admins and to us. We review every report within 24 hours, remove content that breaks these terms, and remove the
        person who posted it from the service.
      </p>

      <h2>3. Your data belongs to you</h2>
      <ul>
        <li>Messages, files, tasks, leads and everything else your organisation puts into JD Connect (“customer data”) belong to your organisation.</li>
        <li>We use customer data only to run, secure and support JD Connect for you — never for advertising, and we don’t sell it. See the <Link href="/privacy" className="text-brand-text">Privacy Policy</Link>.</li>
        <li>Your organisation is responsible for having the right to put personal data (for example, customer leads) into JD Connect.</li>
        <li>Owners can ask us for an export of their data at any time. After your organisation leaves, we delete its data within 90 days unless the law requires us to keep it.</li>
      </ul>

      <h2>4. Price</h2>
      <p>
        JD Connect is free. If we ever offer paid plans, we’ll tell owners at least 30 days before, and nothing is charged unless the owner agrees to it.
      </p>

      <h2>5. Ending</h2>
      <ul>
        <li>Your organisation can stop using JD Connect at any time.</li>
        <li>We can end the service for an organisation with 30 days’ notice, or straight away for a serious breach of these terms (such as misuse).</li>
        <li>After it ends, owners have 30 days to ask for an export before the data is deleted.</li>
      </ul>

      <h2>6. The service</h2>
      <p>
        We work to keep JD Connect available and secure, and we fix problems as fast as we can, but we can’t promise it will never be interrupted. Features may change;
        we’ll give notice before removing a major feature.
      </p>

      <h2>7. Liability</h2>
      <ul>
        <li>JD Connect is provided “as is” to the extent the law allows.</li>
        <li>Neither side is liable for indirect or consequential losses (such as lost profits or lost business).</li>
        <li>Our total liability for any claim is limited to the fees your organisation paid us in the 12 months before the claim (or ₹10,000 if it paid nothing).</li>
        <li>Nothing here limits liability that can’t be limited by law.</li>
      </ul>

      <h2>8. Changes to these terms</h2>
      <p>We may update these terms. For important changes we’ll tell owners by email or in the app at least 30 days before they apply.</p>

      <h2>9. Governing law</h2>
      <p>These terms are governed by the laws of India. Courts in India will have jurisdiction <em>(exact city — to be confirmed)</em>.</p>

      <h2>Contact</h2>
      <p>{legal.email ? <>Email <a className="text-brand-text" href={`mailto:${legal.email}`}>{legal.email}</a>.</> : "Contact your organisation’s JD Connect admin."}</p>
    </>
  );
}
