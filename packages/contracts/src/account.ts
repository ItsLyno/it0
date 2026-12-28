import * as Schema from "effect/Schema";

export const AccountUser = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  avatarUrl: Schema.NullOr(Schema.String),
});
export type AccountUser = typeof AccountUser.Type;

export const AccountState = Schema.Union([
  Schema.Struct({ status: Schema.Literal("disabled") }),
  Schema.Struct({ status: Schema.Literal("signed-out") }),
  Schema.Struct({ status: Schema.Literal("signing-in"), url: Schema.String }),
  Schema.Struct({ status: Schema.Literal("signed-in"), user: AccountUser }),
]);
export type AccountState = typeof AccountState.Type;

export const AccountSignInResult = Schema.Struct({ url: Schema.String });
export type AccountSignInResult = typeof AccountSignInResult.Type;

export class AccountSignInError extends Schema.TaggedError<AccountSignInError>()(
  "AccountSignInError",
  { cause: Schema.optional(Schema.Defect()) },
) {
  override get message(): string {
    return "Could not start signing in to Basalt.";
  }
}

export class AccountSignOutError extends Schema.TaggedError<AccountSignOutError>()(
  "AccountSignOutError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not sign out of Basalt.";
  }
}
