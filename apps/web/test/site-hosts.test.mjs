import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { siteRoute } from "../src/lib/site/hosts.ts";

describe("siteRoute (jdconnect.in = website, app.jdconnect.in = app)", () => {
  it("leaves the app's address alone, whatever the path", () => {
    for (const h of ["app.jdconnect.in", "localhost:3000", "hrm.jdconnect.in", "jdconnect.in.evil.com", "", null])
      for (const p of ["/", "/chat", "/api/m/me", "/login"]) assert.deepEqual(siteRoute(h, p), { do: "app" });
  });
  it("serves the public pages and their files", () => {
    assert.deepEqual(siteRoute("jdconnect.in", "/"), { do: "landing" });
    for (const p of ["/download", "/privacy", "/terms/", "/support", "/_next/static/a.js", "/site/a.webp", "/robots.txt", "/sitemap.xml", "/opengraph-image", "/icon.svg", "/desktop/updates/latest.yml", "/api/health"])
      assert.deepEqual(siteRoute("jdconnect.in", p), { do: "serve" }, p);
  });
  it("sends everything of the app to app.jdconnect.in, query included", () => {
    assert.deepEqual(siteRoute("JDConnect.in:443", "/sign-in", "?next=/x"), { do: "redirect", to: "https://app.jdconnect.in/sign-in?next=/x" });
    assert.deepEqual(siteRoute("jdconnect.in", "/invite/abc"), { do: "redirect", to: "https://app.jdconnect.in/invite/abc" });
    assert.deepEqual(siteRoute("jdconnect.in", "/login/"), { do: "redirect", to: "https://app.jdconnect.in/sign-in" });
    assert.equal(siteRoute("jdconnect.in", "//evil.com").to, "https://app.jdconnect.in//evil.com");
  });
  it("www goes to the bare name; old Zulip calls get 'gone'", () => {
    assert.deepEqual(siteRoute("www.jdconnect.in", "/download", "?a=1"), { do: "redirect", to: "https://jdconnect.in/download?a=1" });
    assert.deepEqual(siteRoute("jdconnect.in", "/api/v1/events"), { do: "gone" });
    assert.deepEqual(siteRoute("jdconnect.in", "/json/messages"), { do: "gone" });
  });
});
