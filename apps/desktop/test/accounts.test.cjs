// pnpm --filter @connect/desktop test
const { test } = require("node:test");
const assert = require("node:assert/strict");
const A = require("../dist/accounts.js");
const { isFilePreview, downloadUrlOf, filenameFromDisposition } = require("../dist/links.js");
const { parseShellAction, actionFromArgv } = require("../dist/actions.js");

test("accounts: an empty or broken settings file means one account in the default session", () => {
  assert.deepEqual(A.normalizeAccounts(undefined), [{ id: "main", partition: "" }]);
  assert.deepEqual(A.normalizeAccounts("nope"), [{ id: "main", partition: "" }]);
  const list = A.normalizeAccounts([
    { id: "main", partition: "" },
    { id: "account-1", partition: "persist:account-1", name: "  Client  " },
    { id: "account-1", partition: "persist:account-9" }, // same id twice
    { id: "x", partition: "persist:../evil" }, // not one of ours
    { id: "account-2", partition: "persist:account-1" }, // same session twice
  ]);
  assert.deepEqual(list, [{ id: "main", partition: "" }, { id: "account-1", partition: "persist:account-1", name: "Client" }]);
});

test("accounts: add picks the next free partition, stops at 9", () => {
  let list = A.normalizeAccounts(undefined);
  const r = A.addAccount(list);
  assert.deepEqual(r.account, { id: "account-1", partition: "persist:account-1" });
  list = r.list;
  list = A.addAccount(list).list;
  assert.equal(list[2].partition, "persist:account-2");
  list = A.removeAccount(list, "account-1");
  assert.equal(A.addAccount(list).account.partition, "persist:account-1"); // reused after removal (its data was cleared)
  while (list.length < A.MAX_ACCOUNTS) list = A.addAccount(list).list;
  assert.equal(A.addAccount(list), null);
});

test("accounts: remove, rename, move, labels", () => {
  let list = [{ id: "main", partition: "" }, { id: "account-1", partition: "persist:account-1" }];
  assert.deepEqual(A.removeAccount([list[0]], "main"), [list[0]]); // the last one stays
  assert.equal(A.accountLabel(list, "account-1"), "Account 2");
  list = A.setAccountOrg(list, "account-1", "Tagore Fusion");
  assert.equal(A.accountLabel(list, "account-1"), "Tagore Fusion");
  assert.equal(A.setAccountOrg(list, "account-1", "Tagore Fusion"), list, "unchanged → same list (no save)");
  list = A.renameAccount(list, "account-1", "Client");
  assert.equal(A.accountLabel(list, "account-1"), "Client");
  list = A.renameAccount(list, "account-1", "   ");
  assert.equal(A.accountLabel(list, "account-1"), "Tagore Fusion", "empty name → back to the organisation");
  list = A.moveAccount(list, "account-1", -1);
  assert.deepEqual(list.map((a) => a.id), ["account-1", "main"]);
  assert.equal(A.moveAccount(list, "account-1", -1), list);
});

test("accounts: initials, badge sum, active fallback", () => {
  assert.equal(A.initials("JD Fusion"), "JF");
  assert.equal(A.initials("tagore"), "TA");
  assert.equal(A.initials("used-engine transmission"), "UE");
  assert.equal(A.initials("  "), "?");
  assert.equal(A.initials("हिंदी टीम"), "हट");
  assert.equal(A.badgeSum([3, 0, 4]), 7);
  assert.equal(A.badgeSum([NaN, -2, 2.7]), 2);
  assert.equal(A.badgeSum([]), 0);
  const list = [{ id: "main", partition: "" }, { id: "account-2", partition: "persist:account-2" }];
  assert.equal(A.pickActive(list, "account-2"), "account-2");
  assert.equal(A.pickActive(list, "gone"), "main");
  assert.equal(A.pickActive(list, undefined, 2), "account-2");
});

test("file preview: Connect files open in the preview, downloads and other links don't", () => {
  const O = "https://app.jdconnect.in";
  assert.equal(isFilePreview(`${O}/api/chat/files/4744e000-7ec9-4347-b191-4aa327df1d78`, O), true);
  assert.equal(isFilePreview(`${O}/api/chat/files/abc?inline=1`, O), true);
  assert.equal(isFilePreview(`${O}/api/chat/files/abc?download=1`, O), false);
  assert.equal(isFilePreview(`https://evil.example.com/api/chat/files/abc`, O), false);
  assert.equal(isFilePreview(`${O}/chat/abc`, O), false);
  assert.equal(isFilePreview(`${O}/api/chat/files/a/../../x`, O), false);
  assert.equal(isFilePreview("not a url", O), false);
  assert.equal(downloadUrlOf(`${O}/api/chat/files/abc?inline=1`), `${O}/api/chat/files/abc?download=1`);
  assert.equal(filenameFromDisposition("inline; filename*=UTF-8''Q3%20report.pdf"), "Q3 report.pdf");
  assert.equal(filenameFromDisposition('attachment; filename="a.png"'), "a.png");
  assert.equal(filenameFromDisposition(null), null);
});

test("dock menu / jump list actions", () => {
  assert.deepEqual(parseShellAction("new-message"), { type: "new-message" });
  assert.deepEqual(parseShellAction("status:dnd"), { type: "status", status: "dnd" });
  assert.equal(parseShellAction("status:busy"), null);
  assert.deepEqual(parseShellAction("pause:60"), { type: "pause", minutes: 60 });
  assert.equal(parseShellAction("pause:0"), null);
  assert.equal(parseShellAction("pause:99999"), null);
  assert.deepEqual(parseShellAction("resume"), { type: "resume" });
  assert.deepEqual(actionFromArgv(["Connect.exe", "--connect-action=status:away"]), { type: "status", status: "away" });
  assert.equal(actionFromArgv(["Connect.exe", "connect://chat/x"]), null);
});
