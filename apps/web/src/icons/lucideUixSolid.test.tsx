import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { GitBranchIcon, ScaleIcon, SettingsIcon, createLucideIcon } from "lucide-react";

describe("lucide-react UIX Solid adapter", () => {
  it("renders mapped icons as solid SVGs with UIX Solid paths", () => {
    const html = renderToStaticMarkup(<SettingsIcon size={18} className="size-4" />);
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toContain('width="18"');
    expect(html).toContain('height="18"');
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain('stroke="none"');
    expect(html).toContain('class="size-4"');
    expect(html).toContain("<path ");
  });

  it("maps aliased icons like GitBranchIcon to UIX Solid", () => {
    const html = renderToStaticMarkup(<GitBranchIcon aria-label="Branch" />);
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain('stroke="none"');
    expect(html).toContain('aria-label="Branch"');
    expect(html).not.toContain('aria-hidden="true"');
  });

  it("falls back cleanly to original lucide-react exports for unmapped icons and helpers", () => {
    const fallbackHtml = renderToStaticMarkup(<ScaleIcon />);
    expect(fallbackHtml).toContain("<svg");
    expect(typeof createLucideIcon).toBe("function");
  });
});
