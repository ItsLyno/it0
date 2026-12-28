#!/usr/bin/env node

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";

import { mergeUpdateManifestFiles, type UpdateManifestPlatform } from "./merge-update-manifests.ts";

type ReleaseUpdateManifestPlan =
  | {
      readonly _tag: "merge";
      readonly platform: UpdateManifestPlatform;
      readonly primary: string;
      readonly secondary: string;
      readonly output: string;
    }
  | {
      readonly _tag: "rename";
      readonly source: string;
      readonly output: string;
    };

export interface MergeReleaseUpdateManifestOptions {
  readonly allowSingleArch?: boolean;
}

function pairArchitectures(
  platformLabel: string,
  arm64: ReadonlyMap<string, string>,
  x64: ReadonlyMap<string, string>,
  allowSingleArch: boolean,
): ReadonlyArray<{
  readonly channel: string;
  readonly arm64: string | undefined;
  readonly x64: string | undefined;
}> {
  const channels = new Set([...arm64.keys(), ...x64.keys()]);
  if (channels.size === 0) {
    throw new Error(
      `Incomplete ${platformLabel} updater manifests: no architecture manifests found.`,
    );
  }
  return [...channels].toSorted().map((channel) => {
    const arm64Manifest = arm64.get(channel);
    const x64Manifest = x64.get(channel);
    if (!allowSingleArch && (arm64Manifest === undefined || x64Manifest === undefined)) {
      const missing = arm64Manifest === undefined ? "arm64" : "x64";
      throw new Error(
        `Incomplete ${platformLabel} updater manifests: ${channel} is missing its ${missing} manifest.`,
      );
    }
    return { channel, arm64: arm64Manifest, x64: x64Manifest };
  });
}

function planReleaseUpdateManifestMerges(
  fileNames: ReadonlyArray<string>,
  allowSingleArch: boolean,
): ReadonlyArray<ReleaseUpdateManifestPlan> {
  const macArm64 = new Map<string, string>();
  const macX64 = new Map<string, string>();
  const winArm64 = new Map<string, string>();
  const winX64 = new Map<string, string>();

  for (const fileName of fileNames) {
    if (fileName.startsWith("builder-debug")) continue;

    const macArm64Match = /^(.+)-mac\.yml$/u.exec(fileName);
    if (macArm64Match?.[1] !== undefined) {
      macArm64.set(macArm64Match[1], fileName);
      continue;
    }
    const macX64Match = /^(.+)-mac-x64\.yml$/u.exec(fileName);
    if (macX64Match?.[1] !== undefined) {
      macX64.set(macX64Match[1], fileName);
      continue;
    }
    const winMatch = /^(.+)-win-(arm64|x64)\.yml$/u.exec(fileName);
    if (winMatch?.[1] !== undefined) {
      (winMatch[2] === "arm64" ? winArm64 : winX64).set(winMatch[1], fileName);
    }
  }

  return [
    ...pairArchitectures("macOS", macArm64, macX64, allowSingleArch).map(
      ({ channel, arm64, x64 }): ReleaseUpdateManifestPlan =>
        arm64 !== undefined && x64 !== undefined
          ? { _tag: "merge", platform: "mac", primary: arm64, secondary: x64, output: arm64 }
          : {
              _tag: "rename",
              source: (arm64 ?? x64)!,
              output: `${channel}-mac.yml`,
            },
    ),
    ...pairArchitectures("Windows", winArm64, winX64, allowSingleArch).map(
      ({ channel, arm64, x64 }): ReleaseUpdateManifestPlan =>
        arm64 !== undefined && x64 !== undefined
          ? {
              _tag: "merge",
              platform: "win",
              primary: x64,
              secondary: arm64,
              output: `${channel}.yml`,
            }
          : {
              _tag: "rename",
              source: (x64 ?? arm64)!,
              output: `${channel}.yml`,
            },
    ),
  ];
}

export const mergeReleaseUpdateManifestFiles = Effect.fn("mergeReleaseUpdateManifestFiles")(
  function* (releaseAssetsDirArg: string, options: MergeReleaseUpdateManifestOptions = {}) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const releaseAssetsDir = path.resolve(releaseAssetsDirArg);
    const plans = planReleaseUpdateManifestMerges(
      yield* fs.readDirectory(releaseAssetsDir),
      options.allowSingleArch ?? false,
    );

    yield* Effect.forEach(
      plans,
      (plan) => {
        if (plan._tag === "rename") {
          const source = path.join(releaseAssetsDir, plan.source);
          const output = path.join(releaseAssetsDir, plan.output);
          return source === output ? Effect.void : fs.rename(source, output);
        }
        const primary = path.join(releaseAssetsDir, plan.primary);
        const secondary = path.join(releaseAssetsDir, plan.secondary);
        const output = path.join(releaseAssetsDir, plan.output);
        return mergeUpdateManifestFiles(plan.platform, primary, secondary, output).pipe(
          Effect.andThen(
            Effect.forEach(
              [primary, secondary].filter((source) => source !== output),
              (source) => fs.remove(source),
              { discard: true },
            ),
          ),
        );
      },
      { discard: true },
    );
  },
);

export const mergeReleaseUpdateManifestsCommand = Command.make(
  "merge-release-update-manifests",
  {
    releaseAssetsDir: Argument.String("release-assets-dir").pipe(
      Argument.withDescription("Directory containing every desktop release artifact."),
    ),
    allowSingleArch: Flag.Boolean("allow-single-arch").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Allow platforms that built only one architecture."),
    ),
  },
  ({ releaseAssetsDir, allowSingleArch }) =>
    mergeReleaseUpdateManifestFiles(releaseAssetsDir, { allowSingleArch }),
).pipe(Command.withDescription("Merge desktop updater manifests into per-platform feed files."));

if (import.meta.main) {
  Command.run(mergeReleaseUpdateManifestsCommand, { version: "0.0.0" }).pipe(
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain,
  );
}
