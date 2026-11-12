import type { ReactNode } from 'react';

/** Bare layout (no marketplace header or footer) for pages shown inside the editor's frame. */
export default function PreviewLayout({ children }: { children: ReactNode }) {
  return <main id="main">{children}</main>;
}
