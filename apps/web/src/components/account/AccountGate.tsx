import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { AccountState } from "@t3tools/contracts/account";
import { useAtomValue } from "@effect/atom-react";
import { T, useGT } from "gt-react";
import { ArrowUpRightIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { isElectron } from "../../env";
import { ensureLocalApi } from "../../localApi";
import { accountEnvironment } from "../../state/account";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQueryData } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { BasaltMark } from "../BasaltMark";
import { BasaltWordmark } from "../BasaltWordmark";
import { BrandMark } from "../BrandMark";
import { VanillaDitherBackdrop } from "../VanillaDitherBackdrop";
import { Button } from "../ui/button";
import { StandalonePage } from "../ui/standalone-page";
import { WorkspacePageHeader } from "../WorkspacePageHeader";

const BRANDS = "it0base / Basalt";

type PendingAccount = Extract<AccountState, { status: "signed-out" | "signing-in" }>;

export function AccountGate({
  enabled,
  children,
}: {
  readonly enabled: boolean;
  readonly children: ReactNode;
}) {
  const environmentId = usePrimaryEnvironmentId();
  return enabled && environmentId !== null ? (
    <EnvironmentAccountGate environmentId={environmentId}>{children}</EnvironmentAccountGate>
  ) : (
    children
  );
}

function EnvironmentAccountGate({
  environmentId,
  children,
}: {
  readonly environmentId: EnvironmentId;
  readonly children: ReactNode;
}) {
  const account = useEnvironmentQueryData(accountEnvironment.state({ environmentId, input: {} }));
  const canSignIn = useAtomValue(accountEnvironment.startSignIn.permissionAtom(environmentId));
  if (
    !canSignIn ||
    account === null ||
    account.status === "disabled" ||
    account.status === "signed-in"
  ) {
    return children;
  }
  return <AccountSignInPage environmentId={environmentId} account={account} />;
}

function SignInHeader({
  title,
  description,
}: {
  readonly title: string;
  readonly description: string;
}) {
  return (
    <>
      <div className="flex items-center gap-2.5 text-foreground" role="img" aria-label={BRANDS}>
        <BrandMark className="h-4 w-auto shrink-0" aria-hidden />
        <span className="text-xl leading-none font-light text-muted-foreground" aria-hidden>
          /
        </span>
        <span className="flex items-center gap-1.5" aria-hidden>
          <BasaltMark className="h-4 w-auto shrink-0" />
          <BasaltWordmark className="h-3 w-auto shrink-0" />
        </span>
      </div>
      <h1 className="mt-6 text-xl leading-tight font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    </>
  );
}

function AccountSignInPage({
  environmentId,
  account,
}: {
  readonly environmentId: EnvironmentId;
  readonly account: PendingAccount;
}) {
  const gt = useGT();
  const start = useAtomCommand(accountEnvironment.startSignIn, { reportFailure: false });
  const cancel = useAtomCommand(accountEnvironment.cancelSignIn, { reportFailure: false });
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);

  const openBasalt = (url: string) =>
    ensureLocalApi()
      .shell.openExternal(url)
      .catch(() => undefined);

  const signIn = async () => {
    setStarting(true);
    setFailed(false);
    const started = await start({ environmentId, input: {} });
    setStarting(false);
    if (started._tag === "Success") await openBasalt(started.value.url);
    else setFailed(true);
  };

  return (
    <div
      data-dither-backdrop-host=""
      className="relative flex h-dvh flex-col bg-background surface-grain"
    >
      <VanillaDitherBackdrop />
      {isElectron ? <WorkspacePageHeader electron /> : null}
      <main data-dither-backdrop-surface="true" className="min-h-0 flex-1">
        <StandalonePage>
          {account.status === "signing-in" ? (
            <>
              <SignInHeader
                title={gt`Finish in your browser`}
                description={gt`Sign in on the Basalt page. it0base opens by itself when you are done.`}
              />
              <div className="mt-6 flex flex-wrap items-center gap-2">
                <Button onClick={() => void openBasalt(account.url)}>
                  <T>Open the Basalt page</T>
                  <ArrowUpRightIcon />
                </Button>
                <Button variant="ghost" onClick={() => void cancel({ environmentId, input: {} })}>
                  <T context="verb, stops a sign-in">Cancel</T>
                </Button>
              </div>
            </>
          ) : (
            <>
              <SignInHeader
                title={gt`Sign in to it0base`}
                description={gt`it0base uses a Basalt account. If you do not have one, enter your email on the next page and we will create it.`}
              />
              <div className="mt-6 flex flex-col items-start gap-3">
                <Button size="lg" disabled={starting} onClick={() => void signIn()}>
                  <BasaltMark aria-hidden />
                  <T>Continue with Basalt</T>
                </Button>
                {failed ? (
                  <p role="alert" className="text-sm text-destructive-foreground">
                    <T>Could not reach Basalt. Check your connection and try again.</T>
                  </p>
                ) : null}
              </div>
            </>
          )}
        </StandalonePage>
      </main>
    </div>
  );
}
