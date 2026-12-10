/**
 * Create / refresh the "App Review" organisation and the reviewer login for Apple / Google (store/PUBLISH-CHECKLIST.md).
 *
 *   On the server:  docker exec -e REVIEW_EMAIL=… -e REVIEW_PASSWORD=… connect-app-web node db/review-account.js
 *   Locally:        REVIEW_EMAIL=… REVIEW_PASSWORD=… pnpm --filter @connect/db review-account
 *   Remove it:      … node db/review-account.js --remove
 *
 * The password is never stored in the repo — you choose it when you run this, and give it to the stores in the review
 * notes. It's hashed exactly like Better Auth does (scrypt N=16384 r=16 p=1, 64 bytes, "salt:key" in hex).
 */
import { randomBytes, scrypt } from "node:crypto";
import { eq, inArray, like, or } from "drizzle-orm";
import { closeDb, getDb, schema } from "./index";
import { REVIEW_ORG, seedReviewOrg } from "./review-org";

function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 64, { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 }, (err, key) => (err ? reject(err) : resolve(`${salt}:${key.toString("hex")}`))),
  );
}

const db = getDb();
if (process.argv.includes("--remove")) {
  const reviewers = (await db.select({ id: schema.members.userId }).from(schema.members).where(eq(schema.members.organizationId, REVIEW_ORG.id))).map((r) => r.id);
  await db.delete(schema.organizations).where(eq(schema.organizations.id, REVIEW_ORG.id)); // its chats, tasks and leads go with it
  if (reviewers.length) await db.delete(schema.users).where(or(inArray(schema.users.id, reviewers.filter((id) => id.startsWith("review_"))), like(schema.users.email, "%@review.invalid")));
  console.log("[review] App Review organisation and its made-up people removed");
} else {
  const email = process.env.REVIEW_EMAIL?.trim();
  const password = process.env.REVIEW_PASSWORD ?? "";
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Set REVIEW_EMAIL (the reviewer's sign-in email)");
  if (password.length < 10) throw new Error("Set REVIEW_PASSWORD (at least 10 characters)");
  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, email.toLowerCase()) });
  if (existing && !existing.id.startsWith("review_")) throw new Error(`${email} is a real JD Connect user — use a separate address for the reviewer`);
  const r = await seedReviewOrg(db, { email, name: process.env.REVIEW_NAME?.trim() || "App Reviewer", passwordHash: await hashPassword(password) });
  console.log(`[review] ready: sign in at app.jdconnect.in or in the app with ${email} and the password you set (organisation "${REVIEW_ORG.name}", ${r.orgId})`);
}
await closeDb();
process.exit(0);
