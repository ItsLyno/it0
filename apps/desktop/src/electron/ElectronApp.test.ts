import { assert, describe, it } from "@effect/vitest";
import { beforeEach, vi } from "vite-plus/test";

const { electronApp, getSystemLocaleMock, getUserDefaultMock } = vi.hoisted(() => ({
  electronApp: { isPackaged: false },
  getSystemLocaleMock: vi.fn(() => "en-GB"),
  getUserDefaultMock: vi.fn((_key: string) => false),
}));

vi.mock("electron", () => ({
  app: {
    getSystemLocale: getSystemLocaleMock,
    getVersion: () => "44.13.3",
    getAppPath: () => "/repo/apps/desktop/dist-electron",
    get isPackaged() {
      return electronApp.isPackaged;
    },
  },
  systemPreferences: {
    getUserDefault: getUserDefaultMock,
  },
}));

import * as Effect from "effect/Effect";

import desktopPackageJson from "../../package.json" with { type: "json" };
import * as ElectronApp from "./ElectronApp.ts";

describe("ElectronApp", () => {
  beforeEach(() => {
    getSystemLocaleMock.mockReset();
    getUserDefaultMock.mockReset();
  });

  it.effect("reports the app's own version when run from source, not Electron's", () =>
    Effect.gen(function* () {
      electronApp.isPackaged = false;
      assert.strictEqual((yield* ElectronApp.make.metadata).appVersion, desktopPackageJson.version);
      electronApp.isPackaged = true;
      assert.strictEqual((yield* ElectronApp.make.metadata).appVersion, "44.13.3");
    }),
  );

  it("keeps the macOS region override and hour cycle in the locale tag", () => {
    assert.strictEqual(ElectronApp.toSystemLocaleTag("en_GB"), "en-GB");
    assert.strictEqual(ElectronApp.toSystemLocaleTag("en-US@rg=nlzzzz", "h12"), "en-NL-u-hc-h12");
    assert.strictEqual(ElectronApp.toSystemLocaleTag("en_US@rg=nlzzzz"), "en-NL");
    assert.strictEqual(ElectronApp.toSystemLocaleTag("en-GB", "h23"), "en-GB-u-hc-h23");
  });
});
