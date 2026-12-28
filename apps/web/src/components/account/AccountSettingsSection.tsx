import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useAtomValue } from "@effect/atom-react";
import { T, useGT } from "gt-react";

import { accountEnvironment } from "../../state/account";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQueryData } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { BasaltMark } from "../BasaltMark";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";

export function AccountSettingsSection() {
  const environmentId = usePrimaryEnvironmentId();
  return environmentId === null ? null : <SignedInAccount environmentId={environmentId} />;
}

function SignedInAccount({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const account = useEnvironmentQueryData(accountEnvironment.state({ environmentId, input: {} }));
  const canSignOut = useAtomValue(accountEnvironment.signOut.permissionAtom(environmentId));
  const signOut = useAtomCommand(accountEnvironment.signOut);
  if (account?.status !== "signed-in") return null;
  return (
    <SettingsSection
      title={gt`Basalt account`}
      icon={<BasaltMark className="h-3.5 w-auto" aria-hidden />}
    >
      <SettingsRow
        title={account.user.name}
        description={account.user.email}
        control={
          <Button
            size="sm"
            variant="outline"
            disabled={!canSignOut}
            onClick={() => void signOut({ environmentId, input: {} })}
          >
            <T>Sign out</T>
          </Button>
        }
      />
    </SettingsSection>
  );
}
