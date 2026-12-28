import JSZip from "jszip";
import { describe, expect, it } from "vite-plus/test";

import { boundedArchive } from "./officeArchive";

describe("Case-insensitive XML size limits", () => {
  it("rejects uppercase .XML entries exceeding 8 MiB in document archives", async () => {
    const zip = new JSZip();
    zip.file("content.XML", new Uint8Array(8 * 1024 * 1024 + 1));
    const bytes = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
    await expect(boundedArchive({ type: "open", kind: "odt", bytes })).rejects.toMatchObject({
      code: "office-too-large-expanded",
    });
  });
});
