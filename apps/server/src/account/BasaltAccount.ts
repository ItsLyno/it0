import {
  AccountSignInError,
  AccountSignOutError,
  AccountUser,
  type AccountSignInResult,
  type AccountState,
} from "@t3tools/contracts/account";
import * as Clock from "effect/Clock";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as FiberHandle from "effect/FiberHandle";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import type * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";

const DEFAULT_BASALT_URL = "https://basaltpms.com";
const SESSION_SECRET = "basalt-account";
const REQUEST_TIMEOUT = "15 seconds";
const SIGN_OUT_TIMEOUT = "5 seconds";
const POLL_INTERVAL = "2 seconds";
const SIGN_IN_TIMEOUT = "30 minutes";
const SESSION_CHECK_INTERVAL = "12 hours";
const EXPIRY_MARGIN_MS = 60_000;

const StoredSession = Schema.Struct({
  clientId: Schema.String,
  accessToken: Schema.String,
  refreshToken: Schema.String,
  expiresAtEpochMs: Schema.Number,
  user: AccountUser,
});
type StoredSession = typeof StoredSession.Type;
const StoredSessionJson = Schema.fromJsonString(StoredSession);
const decodeSession = Schema.decodeUnknownEffect(StoredSessionJson);
const encodeSession = Schema.encodeEffect(StoredSessionJson);

const RegisteredClient = Schema.Struct({ client_id: Schema.String });
const TokenResponse = Schema.Struct({
  access_token: Schema.String,
  refresh_token: Schema.String,
  expires_in: Schema.Number,
});
const PollResponse = Schema.Union([
  Schema.Struct({ status: Schema.Literal("pending") }),
  Schema.Struct({ status: Schema.Literal("ready"), code: Schema.String }),
]);
const MeResponse = Schema.Struct({ user: AccountUser });
const RejectedSession = Schema.Struct({
  error: Schema.Literals(["invalid_grant", "invalid_client"]),
});

class SessionRejectedError extends Schema.TaggedError<SessionRejectedError>()(
  "SessionRejectedError",
  {},
) {}

function normalizeBasaltUrl(value: string): string | null {
  if (!URL.canParse(value.trim())) return null;
  const url = new URL(value.trim());
  const isLoopback = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  return url.protocol === "https:" || (url.protocol === "http:" && isLoopback) ? url.origin : null;
}

const basaltUrlConfig = Config.String("T3CODE_BASALT_URL").pipe(
  Config.withDefault(DEFAULT_BASALT_URL),
  Config.map(normalizeBasaltUrl),
);

export class BasaltAccount extends Context.Service<
  BasaltAccount,
  {
    readonly subscribe: () => Stream.Stream<AccountState>;
    readonly startSignIn: () => Effect.Effect<AccountSignInResult, AccountSignInError>;
    readonly cancelSignIn: () => Effect.Effect<void>;
    readonly signOut: () => Effect.Effect<void, AccountSignOutError>;
  }
>()("t3/account/BasaltAccount") {}

const make = Effect.gen(function* () {
  const baseUrl = yield* basaltUrlConfig;
  if (baseUrl === null) {
    const disabled = yield* SubscriptionRef.make<AccountState>({ status: "disabled" });
    const startSignIn = Effect.fn("BasaltAccount.startSignIn")(function* () {
      return yield* new AccountSignInError({});
    });
    const noAccount = Effect.fn("BasaltAccount.noAccount")(() => Effect.void);
    return BasaltAccount.of({
      subscribe: () => SubscriptionRef.changes(disabled),
      startSignIn,
      cancelSignIn: noAccount,
      signOut: noAccount,
    });
  }

  const resource = `${baseUrl}/api/it0`;
  const redirectUri = `${resource}/callback`;
  const httpClient = yield* HttpClient.HttpClient;
  const okClient = httpClient.pipe(HttpClient.filterStatusOk);
  const secrets = yield* ServerSecretStore.ServerSecretStore;
  const random = yield* SecureRandom.SecureRandom;
  const digest = yield* Digest.Digest;
  const lock = yield* Semaphore.make(1);
  const signInAttempt = yield* FiberHandle.make();

  const readSession = Effect.fn("BasaltAccount.readSession")(function* () {
    const stored = yield* secrets.get(SESSION_SECRET);
    if (Option.isNone(stored)) return Option.none<StoredSession>();
    return yield* decodeSession(new TextDecoder().decode(stored.value)).pipe(Effect.option);
  });

  const stored = yield* readSession().pipe(
    Effect.tapError((cause) => Effect.logWarning("Could not read the Basalt session", cause)),
    Effect.orElseSucceed(() => Option.none<StoredSession>()),
  );
  const state = yield* SubscriptionRef.make<AccountState>(
    Option.match(stored, {
      onNone: () => ({ status: "signed-out" }),
      onSome: ({ user }) => ({ status: "signed-in", user }),
    }),
  );

  const saveSession = Effect.fn("BasaltAccount.saveSession")(function* (session: StoredSession) {
    const encoded = yield* encodeSession(session);
    yield* secrets.set(SESSION_SECRET, new TextEncoder().encode(encoded));
  });

  const requestTokens = Effect.fn("BasaltAccount.requestTokens")(function* (
    clientId: string,
    grant: Record<string, string>,
  ) {
    const response = yield* HttpClientRequest.post(`${baseUrl}/api/oauth/token`).pipe(
      HttpClientRequest.bodyUrlParams({ ...grant, client_id: clientId, resource }),
      httpClient.execute,
    );
    if (response.status === 400 || response.status === 401) {
      yield* HttpClientResponse.schemaBodyJson(RejectedSession)(response);
      return yield* new SessionRejectedError();
    }
    const tokens = yield* HttpClientResponse.filterStatusOk(response).pipe(
      Effect.flatMap(HttpClientResponse.schemaBodyJson(TokenResponse)),
    );
    return {
      clientId,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAtEpochMs: (yield* Clock.currentTimeMillis) + tokens.expires_in * 1_000,
    };
  }, Effect.timeout(REQUEST_TIMEOUT));

  const fetchUser = Effect.fn("BasaltAccount.fetchUser")(function* (accessToken: string) {
    const { user } = yield* HttpClientRequest.get(`${resource}/me`).pipe(
      HttpClientRequest.bearerToken(accessToken),
      okClient.execute,
      Effect.flatMap(HttpClientResponse.schemaBodyJson(MeResponse)),
    );
    return user;
  }, Effect.timeout(REQUEST_TIMEOUT));

  const refreshSession = Effect.fn("BasaltAccount.refreshSession")(function* (
    session: StoredSession,
  ) {
    const tokens = yield* requestTokens(session.clientId, {
      grant_type: "refresh_token",
      refresh_token: session.refreshToken,
    });
    const refreshed = { ...tokens, user: session.user };
    yield* saveSession(refreshed);
    return refreshed;
  }, Effect.uninterruptible);

  const checkSession = Effect.fn("BasaltAccount.checkSession")(
    function* () {
      const session = yield* readSession();
      if (Option.isNone(session)) return;
      const refreshed = yield* refreshSession(session.value);
      const user = yield* fetchUser(refreshed.accessToken);
      yield* saveSession({ ...refreshed, user });
      yield* SubscriptionRef.set(state, { status: "signed-in", user });
    },
    Effect.catchTags({
      SessionRejectedError: () =>
        secrets
          .remove(SESSION_SECRET)
          .pipe(Effect.andThen(SubscriptionRef.set(state, { status: "signed-out" }))),
    }),
    lock.withPermits(1),
    Effect.catchCause((cause) => Effect.logWarning("Could not check the Basalt session", cause)),
  );

  const waitForCode = Effect.fn("BasaltAccount.waitForCode")(function* (signInState: string) {
    const poll = HttpClientRequest.get(`${resource}/poll`).pipe(
      HttpClientRequest.setUrlParam("state", signInState),
      okClient.execute,
      Effect.flatMap(HttpClientResponse.schemaBodyJson(PollResponse)),
      Effect.timeout(REQUEST_TIMEOUT),
      Effect.option,
    );
    while (true) {
      yield* Effect.sleep(POLL_INTERVAL);
      const reply = yield* poll;
      if (Option.isSome(reply) && reply.value.status === "ready") return reply.value.code;
    }
  });

  const finishSignIn = Effect.fn("BasaltAccount.finishSignIn")(
    function* (attempt: {
      readonly clientId: string;
      readonly state: string;
      readonly verifier: string;
    }) {
      const code = yield* waitForCode(attempt.state).pipe(Effect.timeout(SIGN_IN_TIMEOUT));
      const tokens = yield* requestTokens(attempt.clientId, {
        grant_type: "authorization_code",
        code,
        code_verifier: attempt.verifier,
        redirect_uri: redirectUri,
      });
      const user = yield* fetchUser(tokens.accessToken);
      yield* lock.withPermits(1)(
        saveSession({ ...tokens, user }).pipe(
          Effect.andThen(SubscriptionRef.set(state, { status: "signed-in", user })),
          Effect.uninterruptible,
        ),
      );
    },
    Effect.catchCause((cause) =>
      SubscriptionRef.set(state, { status: "signed-out" }).pipe(
        Effect.andThen(Effect.logWarning("Basalt sign-in did not finish", cause)),
      ),
    ),
  );

  const startSignIn = Effect.fn("BasaltAccount.startSignIn")(
    function* () {
      const verifier = Base64Url.encode(yield* random.randomBytes(32));
      const signInState = Base64Url.encode(yield* random.randomBytes(32));
      const challenge = Base64Url.encode(
        yield* digest.digest(Digest.sha256, new TextEncoder().encode(verifier)),
      );
      const { client_id: clientId } = yield* HttpClientRequest.post(
        `${baseUrl}/api/oauth/register`,
      ).pipe(
        HttpClientRequest.bodyJson({
          client_name: "it0base",
          redirect_uris: [redirectUri],
          resource,
        }),
        Effect.flatMap(okClient.execute),
        Effect.flatMap(HttpClientResponse.schemaBodyJson(RegisteredClient)),
        Effect.timeout(REQUEST_TIMEOUT),
      );
      const authorize = new URL("/api/oauth/authorize", baseUrl);
      authorize.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        resource,
        code_challenge: challenge,
        code_challenge_method: "S256",
        state: signInState,
      }).toString();
      const url = authorize.toString();
      yield* FiberHandle.clear(signInAttempt);
      yield* SubscriptionRef.set(state, { status: "signing-in", url });
      yield* FiberHandle.run(
        signInAttempt,
        finishSignIn({ clientId, state: signInState, verifier }),
      );
      return { url };
    },
    Effect.mapError((cause) => new AccountSignInError({ cause })),
  );

  const cancelSignIn = Effect.fn("BasaltAccount.cancelSignIn")(function* () {
    yield* FiberHandle.clear(signInAttempt);
    yield* SubscriptionRef.update(state, (current): AccountState =>
      current.status === "signing-in" ? { status: "signed-out" } : current,
    );
  });

  const revokeSession = Effect.fn("BasaltAccount.revokeSession")(
    function* (session: StoredSession) {
      const now = yield* Clock.currentTimeMillis;
      const { accessToken } =
        session.expiresAtEpochMs - EXPIRY_MARGIN_MS > now
          ? session
          : yield* requestTokens(session.clientId, {
              grant_type: "refresh_token",
              refresh_token: session.refreshToken,
            });
      yield* HttpClientRequest.post(`${resource}/logout`).pipe(
        HttpClientRequest.bearerToken(accessToken),
        okClient.execute,
      );
    },
    Effect.timeout(SIGN_OUT_TIMEOUT),
    Effect.catchCause((cause) => Effect.logWarning("Could not revoke the Basalt session", cause)),
  );

  const signOut = Effect.fn("BasaltAccount.signOut")(
    function* () {
      const session = yield* readSession();
      yield* secrets.remove(SESSION_SECRET);
      yield* SubscriptionRef.set(state, { status: "signed-out" });
      if (Option.isSome(session)) yield* revokeSession(session.value);
    },
    lock.withPermits(1),
    Effect.mapError((cause) => new AccountSignOutError({ cause })),
  );

  yield* checkSession().pipe(
    Effect.repeat(Schedule.spaced(SESSION_CHECK_INTERVAL)),
    Effect.forkScoped,
  );

  return BasaltAccount.of({
    subscribe: () => SubscriptionRef.changes(state),
    startSignIn,
    cancelSignIn,
    signOut,
  });
});

export const layer = Layer.effect(BasaltAccount, make);
