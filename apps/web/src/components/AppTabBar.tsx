import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { textDirection } from "@t3tools/shared/textDirection";
import { useLocation, useMatches, useNavigate, useRouter } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  ClapperboardIcon,
  LayoutGridIcon,
  MoonIcon,
  PencilIcon,
  PlusIcon,
  SunIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

import { isElectron } from "~/env";
import { isHomeDraftOpen, pickHomeProject } from "~/homeDraft";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useTheme } from "~/hooks/useTheme";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import {
  closeOpenTab,
  closeOtherOpenTabs,
  openThreadTab,
  pruneOpenTabs,
  useOpenTabsStore,
} from "~/openTabsStore";
import {
  useAllEnvironmentShellsBootstrapped,
  useProjects,
  useVisibleThreadShells,
} from "~/state/entities";
import { useConnectedEnvironmentIds, usePrimaryEnvironment } from "~/state/environments";
import { readEnvironmentScope } from "~/state/session";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams, resolveThreadRouteRef } from "~/threadRoutes";
import { useAppTopBarRightSlotSetter } from "./AppTopBarSlot";
import { BrandMark } from "./BrandMark";
import { Button } from "./ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator } from "./ui/menu";
import { SharedTooltipTrigger } from "./ui/shared-tooltip";
import { SidebarTrigger } from "./ui/sidebar";
import { stackedThreadToast, toastManager } from "./ui/toast";

interface TabContextMenuState {
  readonly ref: ScopedThreadRef;
  readonly title: string;
  readonly x: number;
  readonly y: number;
}

export function AppTabBar({
  showSidebar,
  electron = isElectron,
}: {
  readonly showSidebar: boolean;
  readonly electron?: boolean;
}) {
  const gt = useGT();
  const messages = useMessages();
  const navigate = useNavigate();
  const router = useRouter();
  const matches = useMatches();
  const pathname = useLocation({ select: (location) => location.pathname });
  const { resolvedTheme, setTheme } = useTheme();
  const setRightSlot = useAppTopBarRightSlotSetter();

  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const usagePageOpen = pathname === "/usage";
  const sidebarShortcutLabel = shortcutLabelForCommand(keybindings, "sidebar.toggle", {
    context: { usagePageOpen },
  });

  const activeThreadRef = resolveThreadRouteRef(matches.at(-1)?.params ?? {});
  const activeThreadKey = activeThreadRef ? scopedThreadKey(activeThreadRef) : null;
  const isHomeActive = pathname === "/" || pathname.startsWith("/draft/");

  const openTabs = useOpenTabsStore((state) => state.tabs);
  const threads = useVisibleThreadShells();
  const projects = useProjects();
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const primary = usePrimaryEnvironment();
  const connected = useConnectedEnvironmentIds();
  const handleNewThread = useNewThreadHandler();
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });

  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renamingDraft, setRenamingDraft] = useState("");
  const renamingOriginalRef = useRef("");
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [contextMenu, setContextMenu] = useState<TabContextMenuState | null>(null);

  const threadByKey = new Map(
    threads.map((thread) => [
      scopedThreadKey({ environmentId: thread.environmentId, threadId: thread.id }),
      thread,
    ]),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors route thread navigation into the persistent open-tabs store
  useEffect(() => {
    if (activeThreadRef) {
      openThreadTab(activeThreadRef);
    }
  }, [activeThreadRef]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- prunes deleted or archived threads from persisted tabs once shells are loaded
  useEffect(() => {
    if (!bootstrapped) return;
    const validKeys = new Set(
      threads.map((thread) =>
        scopedThreadKey({ environmentId: thread.environmentId, threadId: thread.id }),
      ),
    );
    pruneOpenTabs(validKeys);
  }, [bootstrapped, threads]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- focuses and selects the inline tab rename input when entering rename mode
  useEffect(() => {
    if (renamingKey === null) return;
    const input = renameInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [renamingKey]);

  const navigateHome = () => {
    if (isHomeDraftOpen(router)) return;
    void navigate({ to: "/" });
  };

  const navigateToThread = (ref: ScopedThreadRef) => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(ref),
    });
  };

  const handleNewTab = () => {
    const activeThread = activeThreadKey ? threadByKey.get(activeThreadKey) : undefined;
    if (activeThread) {
      void handleNewThread(scopeProjectRef(activeThread.environmentId, activeThread.projectId));
      return;
    }
    const homeProject = pickHomeProject({
      projects,
      threads,
      connectedEnvironmentIds: connected,
      primary,
    });
    if (homeProject) {
      void handleNewThread(scopeProjectRef(homeProject.environmentId, homeProject.id));
      return;
    }
    void navigate({ to: "/" });
  };

  const handleCloseTab = (ref: ScopedThreadRef) => {
    const { navigateTo } = closeOpenTab(ref, activeThreadRef);
    if (navigateTo === undefined) return;
    if (navigateTo === null) {
      void navigate({ to: "/" });
      return;
    }
    navigateToThread(navigateTo);
  };

  const startRename = (ref: ScopedThreadRef, currentTitle: string) => {
    if (!readEnvironmentScope(ref.environmentId, AuthOrchestrationOperateScope)) return;
    const key = scopedThreadKey(ref);
    renamingOriginalRef.current = currentTitle;
    setRenamingDraft(currentTitle);
    setRenamingKey(key);
  };

  const cancelRename = () => {
    setRenamingKey(null);
  };

  const commitRename = (ref: ScopedThreadRef) => {
    const originalTitle = renamingOriginalRef.current;
    const trimmed = renamingDraft.trim();
    setRenamingKey(null);
    if (trimmed.length === 0) {
      toastManager.add({ type: "warning", title: gt`Thread title cannot be empty` });
      return;
    }
    if (trimmed === originalTitle) return;
    if (!readEnvironmentScope(ref.environmentId, AuthOrchestrationOperateScope)) return;
    void (async () => {
      const result = await updateThreadMetadata({
        environmentId: ref.environmentId,
        input: { threadId: ref.threadId, title: trimmed },
      });
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Failed to rename thread`,
            description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
          }),
        );
      }
    })();
  };

  const handleRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>, ref: ScopedThreadRef) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitRename(ref);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelRename();
    }
  };

  const handleTabMouseDown = (event: MouseEvent, ref: ScopedThreadRef) => {
    if (event.button === 1) {
      event.preventDefault();
      handleCloseTab(ref);
    }
  };

  return (
    <header
      data-app-tab-bar=""
      className={cn(
        "relative z-40 flex h-11 shrink-0 items-center gap-1.5 border-b border-border/70 bg-sidebar px-2.5 select-none md:border-b-0 md:bg-transparent",
        electron && "drag-region wco:pr-(--workspace-native-controls-inset)",
      )}
      style={
        electron ? { paddingLeft: "calc(var(--workspace-controls-left, 12px) + 4px)" } : undefined
      }
    >
      <div className="flex min-w-0 items-center gap-1">
        {showSidebar ? (
          <SharedTooltipTrigger
            render={
              <SidebarTrigger
                variant="ghost"
                className="shrink-0"
                aria-label={gt`Toggle main sidebar`}
              />
            }
            label={
              sidebarShortcutLabel
                ? gt`Toggle main sidebar (${{ shortcut: sidebarShortcutLabel }})`
                : gt`Toggle main sidebar`
            }
            side="bottom"
          />
        ) : null}

        <button
          type="button"
          onClick={navigateHome}
          aria-label={gt`it0base home`}
          className="flex h-7 shrink-0 items-center rounded-md px-1 text-foreground outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <BrandMark className="h-3.5 w-6" />
        </button>

        <button
          type="button"
          onClick={navigateHome}
          aria-current={isHomeActive ? "page" : undefined}
          className={cn(
            "flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            isHomeActive
              ? "border-border/70 bg-accent/80 text-foreground"
              : "border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground",
          )}
        >
          <LayoutGridIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="hidden sm:inline">
            <T>Home</T>
          </span>
        </button>

        <div
          role="tablist"
          aria-label={gt`Open chats`}
          data-drag-region-clipped-no-drag={electron && openTabs.length > 0 ? "" : undefined}
          className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {openTabs.map((tabRef) => {
            const key = scopedThreadKey(tabRef);
            const thread = threadByKey.get(key);
            const isActive = activeThreadKey === key;
            const isRenaming = renamingKey === key;
            const displayTitle = thread?.title.trim() || gt`Untitled`;

            return (
              <div
                key={key}
                role="tab"
                aria-selected={isActive}
                onMouseDown={(event) => handleTabMouseDown(event, tabRef)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setContextMenu({
                    ref: tabRef,
                    title: thread?.title ?? "",
                    x: event.clientX,
                    y: event.clientY,
                  });
                }}
                className={cn(
                  "group flex h-7 max-w-44 min-w-0 shrink-0 items-center gap-1.5 rounded-lg border ps-2.5 pe-1 text-xs font-medium transition-colors sm:max-w-52",
                  isActive
                    ? "border-border/70 bg-accent/80 text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                )}
              >
                <ClapperboardIcon
                  aria-hidden
                  className={cn(
                    "size-3.5 shrink-0",
                    isActive ? "text-foreground/80" : "text-muted-foreground",
                  )}
                />

                {isRenaming ? (
                  <input
                    ref={renameInputRef}
                    type="text"
                    value={renamingDraft}
                    aria-label={gt`Rename tab`}
                    onChange={(event) => setRenamingDraft(event.target.value)}
                    onBlur={() => commitRename(tabRef)}
                    onKeyDown={(event) => handleRenameKeyDown(event, tabRef)}
                    className="h-5 w-28 min-w-0 rounded bg-background px-1 text-xs text-foreground outline-none ring-1 ring-ring sm:w-36"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => navigateToThread(tabRef)}
                    onDoubleClick={(event) => {
                      event.stopPropagation();
                      startRename(tabRef, thread?.title ?? "");
                    }}
                    className="min-w-0 flex-1 truncate text-start outline-none"
                    dir={textDirection(displayTitle)}
                  >
                    {displayTitle}
                  </button>
                )}

                <button
                  type="button"
                  aria-label={gt`Close tab`}
                  onClick={(event) => {
                    event.stopPropagation();
                    handleCloseTab(tabRef);
                  }}
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground outline-none hover:bg-background/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    !isActive && "opacity-60 group-hover:opacity-100",
                  )}
                >
                  <XIcon className="size-3" />
                </button>
              </div>
            );
          })}
        </div>

        <SharedTooltipTrigger
          label={gt`New thread`}
          side="bottom"
          render={
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label={gt`New thread`}
              onClick={handleNewTab}
              className="shrink-0"
            />
          }
        >
          <PlusIcon />
        </SharedTooltipTrigger>
      </div>

      <div className="ms-auto flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
        <div ref={setRightSlot ?? undefined} className="flex items-center gap-2 empty:hidden" />

        <SharedTooltipTrigger
          label={resolvedTheme === "dark" ? gt`Switch to light theme` : gt`Switch to dark theme`}
          side="bottom"
          render={
            <Button
              size="icon-sm"
              variant="ghost-muted"
              aria-label={
                resolvedTheme === "dark" ? gt`Switch to light theme` : gt`Switch to dark theme`
              }
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            />
          }
        >
          {resolvedTheme === "dark" ? <SunIcon /> : <MoonIcon />}
        </SharedTooltipTrigger>
      </div>

      {contextMenu ? (
        <Menu
          open
          onOpenChange={(open) => {
            if (!open) setContextMenu(null);
          }}
        >
          <MenuPopup
            anchor={{
              getBoundingClientRect: () => new DOMRect(contextMenu.x, contextMenu.y, 0, 0),
            }}
          >
            <MenuItem
              onClick={() => {
                const target = contextMenu;
                setContextMenu(null);
                startRename(target.ref, target.title);
              }}
            >
              <PencilIcon className="size-3.5" />
              <T>Rename</T>
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              onClick={() => {
                const target = contextMenu;
                setContextMenu(null);
                handleCloseTab(target.ref);
              }}
            >
              <T>Close tab</T>
            </MenuItem>
            {openTabs.length > 1 ? (
              <MenuItem
                onClick={() => {
                  const target = contextMenu;
                  setContextMenu(null);
                  closeOtherOpenTabs(target.ref);
                  if (activeThreadKey !== scopedThreadKey(target.ref)) {
                    navigateToThread(target.ref);
                  }
                }}
              >
                <T>Close other tabs</T>
              </MenuItem>
            ) : null}
          </MenuPopup>
        </Menu>
      ) : null}
    </header>
  );
}
