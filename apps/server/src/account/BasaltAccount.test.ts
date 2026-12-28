import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { AccountState } from "@t3tools/contracts/account";
import { assert, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as BasaltAccount from "./BasaltAccount.ts";

const USER = { name: "Ann", email: "ann@example.com", avatarUrl: null };

interface Basalt {
  readonly calls: Array<string>;
  code: string | null;
  tokens: "granted" | "rejected" | "offline";
}

const layerBasalt = (basalt: Basalt) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      const path = new URL(request.url).pathname;
      basalt.calls.push(path);
      const reply = (body: unknown, status = 200) =>
        Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(body, { status })));
      if (path === "/api/oauth/register") return reply({ client_id: "client-1" }, 201);
      if (path === "/api/it0/poll") {
        return reply(
          basalt.code === null ? { status: "pending" } : { status: "ready", code: basalt.code },
        );
      }
      if (path === "/api/it0/me") return reply({ user: USER });
      if (path === "/api/it0/logout") return reply({});
      if (basalt.tokens === "offline") {
        return Effect.fail(
          new HttpClientError.HttpClientError({
            reason: new HttpClientError.TransportError({ request }),
          }),
        );
      }
      return basalt.tokens === "granted"
        ? reply({ access_token: "access", refresh_token: "refresh", expires_in: 3600 })
        : reply({ error: "invalid_grant" }, 400);
    }),
  );

const layerSecrets = ServerSecretStore.layer.pipe(
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "it0-account-" })),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  Layer.orDie,
);

const withServer = <A, E>(
  basalt: Basalt,
  use: (account: BasaltAccount.BasaltAccount["Service"]) => Effect.Effect<A, E>,
  env: Record<string, string> = { T3CODE_BASALT_URL: "https://basalt.example" },
) =>
  BasaltAccount.BasaltAccount.pipe(
    Effect.flatMap(use),
    Effect.provide(
      BasaltAccount.layer.pipe(
        Layer.provide(layerBasalt(basalt)),
        Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env }))),
      ),
    ),
  );

const waitFor = (account: BasaltAccount.BasaltAccount["Service"], status: AccountState["status"]) =>
  account.subscribe().pipe(
    Stream.filter((state) => state.status === status),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );

const signIn = Effect.fn(function* (
  basalt: Basalt,
  account: BasaltAccount.BasaltAccount["Service"],
) {
  yield* waitFor(account, "signed-out");
  const { url } = yield* account.startSignIn();
  basalt.code = "code-1";
  yield* TestClock.adjust("2 seconds");
  return { url, state: yield* waitFor(account, "signed-in") };
});

const newBasalt = (): Basalt => ({ calls: [], code: null, tokens: "granted" });

it.layer(layerSecrets)("BasaltAccount", (it) => {
  it.effect("signs in through the browser, survives an outage and ends when Basalt says so", () =>
    Effect.gen(function* () {
      const basalt = newBasalt();
      const { url, state } = yield* withServer(basalt, (account) => signIn(basalt, account));
      const authorize = new URL(url);
      assert.equal(
        authorize.origin + authorize.pathname,
        "https://basalt.example/api/oauth/authorize",
      );
      assert.equal(authorize.searchParams.get("resource"), "https://basalt.example/api/it0");
      assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
      assert.deepEqual(state, { status: "signed-in", user: USER });

      basalt.tokens = "offline";
      const duringOutage = yield* withServer(basalt, (account) =>
        Effect.yieldNow.pipe(Effect.andThen(waitFor(account, "signed-in"))),
      );
      assert.deepEqual(duringOutage, { status: "signed-in", user: USER });

      basalt.tokens = "rejected";
      yield* withServer(basalt, (account) => waitFor(account, "signed-out"));
      basalt.tokens = "granted";
      yield* withServer(basalt, (account) => waitFor(account, "signed-out"));
    }),
  );

  it.effect("signing out forgets the account here and revokes it in Basalt", () =>
    Effect.gen(function* () {
      const basalt = newBasalt();
      yield* withServer(basalt, (account) =>
        signIn(basalt, account).pipe(Effect.andThen(account.signOut())),
      );
      assert.include(basalt.calls, "/api/it0/logout");
      yield* withServer(basalt, (account) => waitFor(account, "signed-out"));
    }),
  );

  it.effect("a cancelled sign-in stops asking Basalt for the code", () =>
    Effect.gen(function* () {
      const basalt = newBasalt();
      yield* withServer(
        basalt,
        Effect.fn(function* (account) {
          yield* account.startSignIn();
          yield* account.cancelSignIn();
          yield* waitFor(account, "signed-out");
          yield* TestClock.adjust("1 minute");
        }),
      );
      assert.notInclude(basalt.calls, "/api/it0/poll");
    }),
  );

  it.effect("the account can be turned off", () =>
    withServer(newBasalt(), (account) => waitFor(account, "disabled"), {
      T3CODE_BASALT_URL: "off",
    }),
  );
});
