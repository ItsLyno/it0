import { useState } from "react";

import { lazyPanel } from "~/lib/lazyPanel";
import { FileSurfaceLoading } from "./fileSurfaceChrome";
import type { DocumentPreviewKind } from "./officePreviewProtocol";

const OfficeViewer = lazyPanel(() => import("./OfficeViewer"), <FileSurfaceLoading />);
export function OfficeFilePreview(props: {
  readonly src: string;
  readonly name: string;
  readonly kind: DocumentPreviewKind;
  readonly sizeBytes?: number;
  readonly isLocalFile?: boolean;
  readonly onLoad?: () => void;
}) {
  const [loadAnyway, setLoadAnyway] = useState(false);
  const allowLargeFile = props.isLocalFile === true || loadAnyway;
  const key = JSON.stringify([props.src, props.kind, props.sizeBytes, allowLargeFile]);
  const source = { ...props, allowLargeFile, onLoadAnyway: () => setLoadAnyway(true) };
  return <OfficeViewer key={key} {...source} kind={props.kind} />;
}
