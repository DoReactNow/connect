import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isAppClient } from "../src/lib/site/app-client.ts";
import { formatSize, parseLatestMacYml, parseLatestYml } from "../src/lib/site/latest-yml.ts";

describe("isAppClient (signed-out '/' → sign-in for the apps, website for browsers)", () => {
  it("sends the desktop app and in-app WebViews to sign-in", () => {
    assert.equal(isAppClient("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Connect/0.3.5 Chrome/130.0 Electron/33.0 Safari/537.36 ConnectDesktop/0.3.5"), true);
    assert.equal(isAppClient("Mozilla ConnectDesktop/0.3.5"), true);
    assert.equal(isAppClient("Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36"), true);
    assert.equal(isAppClient("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"), true);
  });
  it("shows the website to normal browsers", () => {
    assert.equal(isAppClient("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"), false);
    assert.equal(isAppClient("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"), false);
    assert.equal(isAppClient("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"), false);
    assert.equal(isAppClient("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0"), false);
    assert.equal(isAppClient(null), false);
  });
});

describe("parseLatestMacYml (download page)", () => {
  const yml = `version: 0.4.0
files:
  - url: JD-Connect-0.4.0-x64.zip
    sha512: aaa==
    size: 1
  - url: JD-Connect-0.4.0-arm64.zip
    sha512: bbb==
    size: 2
  - url: JD-Connect-0.4.0-x64.dmg
    sha512: ccc==
    size: 127949940
  - url: JD-Connect-0.4.0-arm64.dmg
    sha512: ddd==
    size: 120477312
path: JD-Connect-0.4.0-x64.zip
`;
  it("finds both dmg downloads with their own sizes, not the update zips", () => {
    assert.deepEqual(parseLatestMacYml(yml), {
      version: "0.4.0",
      arm64: { file: "JD-Connect-0.4.0-arm64.dmg", size: 120477312 },
      x64: { file: "JD-Connect-0.4.0-x64.dmg", size: 127949940 },
    });
  });
  it("refuses a missing arch or an unsafe name", () => {
    assert.equal(parseLatestMacYml(yml.replace("JD-Connect-0.4.0-x64.dmg", "../x-x64.dmg")), null);
    assert.equal(parseLatestMacYml("hello"), null);
  });
});

describe("parseLatestYml (download page)", () => {
  const yml = `version: 0.3.5
files:
  - url: Connect-Setup-0.3.5.exe
    sha512: abc==
    size: 88342112
path: Connect-Setup-0.3.5.exe
sha512: abc==
releaseDate: '2026-11-26T10:00:00.000Z'
`;
  it("reads version, file and size", () => {
    assert.deepEqual(parseLatestYml(yml), { version: "0.3.5", file: "Connect-Setup-0.3.5.exe", size: 88342112, releaseDate: "2026-11-26T10:00:00.000Z" });
    assert.equal(formatSize(88342112), "84.2 MB");
  });
  it("refuses anything that isn't a plain .exe name", () => {
    assert.equal(parseLatestYml(yml.replaceAll("Connect-Setup-0.3.5.exe", "../../etc/passwd")), null);
    assert.equal(parseLatestYml("hello"), null);
  });
});
