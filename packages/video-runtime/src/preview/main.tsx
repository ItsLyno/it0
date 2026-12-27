import { createRoot } from "react-dom/client";
import { loadLookFonts } from "../fonts.ts";
import { PreviewFrame } from "./PreviewFrame.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("the preview page has no #root");
void loadLookFonts().finally(() => createRoot(root).render(<PreviewFrame />));
