import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { page } from "vite-plus/test/browser";
import { describe, expect, it } from "vite-plus/test";

import "~/index.css";

import { render } from "../../test/render";
import { useOpenTabsStore } from "../openTabsStore";
import { AppTabBar } from "./AppTabBar";
import { AppTopBarSlotProvider } from "./AppTopBarSlot";
import { SidebarProvider } from "./ui/sidebar";

function effectiveAppRegion(element: Element | null, boundary: Element): string {
  for (let current: Element | null = element; current; current = current.parentElement) {
    const region = getComputedStyle(current).getPropertyValue("-webkit-app-region");
    if (region === "drag" || region === "no-drag") {
      return region;
    }
    if (current === boundary) break;
  }
  return "none";
}

describe("AppTabBar window drag region", () => {
  it("keeps empty header space draggable while protecting tabs and buttons from drag", async () => {
    await page.viewport(1280, 800);

    const previousTabs = useOpenTabsStore.getState().tabs;
    using stack = new DisposableStack();
    stack.defer(() => {
      useOpenTabsStore.setState({ tabs: previousTabs });
    });

    useOpenTabsStore.setState({
      tabs: [
        {
          environmentId: EnvironmentId.make("env-1"),
          threadId: ThreadId.make("thread-1"),
        },
      ],
    });

    await using screen = await render(
      <AppTopBarSlotProvider>
        <SidebarProvider className="h-dvh! min-h-0! flex-col overflow-hidden">
          <AppTabBar showSidebar electron />
        </SidebarProvider>
      </AppTopBarSlotProvider>,
    );

    const header = screen.container.querySelector<HTMLElement>("[data-app-tab-bar]")!;
    const newThreadButton = screen.getByRole("button", { name: "New thread" }).element();
    const themeButton = screen.getByRole("button", { name: /Switch to .* theme/ }).element();
    const tablist = screen.getByRole("tablist", { name: "Open chats" }).element();
    const tab = screen.getByRole("tab").element();
    const tabButton = tab.querySelector("button")!;

    const headerRect = header.getBoundingClientRect();
    const newThreadRect = newThreadButton.getBoundingClientRect();
    const themeRect = themeButton.getBoundingClientRect();

    expect(themeRect.left - newThreadRect.right).toBeGreaterThan(100);

    const emptyX = Math.round((newThreadRect.right + themeRect.left) / 2);
    const emptyY = Math.round(headerRect.top + headerRect.height / 2);
    const emptyHit = document.elementFromPoint(emptyX, emptyY);

    expect(effectiveAppRegion(emptyHit, header)).toBe("drag");
    expect(effectiveAppRegion(newThreadButton, header)).toBe("no-drag");
    expect(effectiveAppRegion(themeButton, header)).toBe("no-drag");
    expect(tablist.hasAttribute("data-drag-region-clipped-no-drag")).toBe(true);
    expect(getComputedStyle(tablist).getPropertyValue("-webkit-app-region")).toBe("no-drag");
    expect(getComputedStyle(tabButton).getPropertyValue("-webkit-app-region")).toBe("none");
  });

  it("scrolls overflowing tabs inside the clipped no-drag strip without pushing header controls off-screen", async () => {
    await page.viewport(640, 800);

    const previousTabs = useOpenTabsStore.getState().tabs;
    using stack = new DisposableStack();
    stack.defer(() => {
      useOpenTabsStore.setState({ tabs: previousTabs });
    });

    useOpenTabsStore.setState({
      tabs: Array.from({ length: 12 }, (_, index) => ({
        environmentId: EnvironmentId.make("env-1"),
        threadId: ThreadId.make(`thread-${index + 1}`),
      })),
    });

    await using screen = await render(
      <AppTopBarSlotProvider>
        <SidebarProvider className="h-dvh! min-h-0! flex-col overflow-hidden">
          <AppTabBar showSidebar electron />
        </SidebarProvider>
      </AppTopBarSlotProvider>,
    );

    const header = screen.container.querySelector<HTMLElement>("[data-app-tab-bar]")!;
    const tablist = screen.getByRole("tablist", { name: "Open chats" }).element();
    const newThreadButton = screen.getByRole("button", { name: "New thread" }).element();
    const themeButton = screen.getByRole("button", { name: /Switch to .* theme/ }).element();

    const headerRect = header.getBoundingClientRect();
    const newThreadRect = newThreadButton.getBoundingClientRect();
    const themeRect = themeButton.getBoundingClientRect();

    expect(tablist.scrollWidth).toBeGreaterThan(tablist.clientWidth);
    expect(newThreadRect.right).toBeLessThanOrEqual(themeRect.left);
    expect(themeRect.right).toBeLessThanOrEqual(headerRect.right);
    expect(tablist.hasAttribute("data-drag-region-clipped-no-drag")).toBe(true);
  });
});
