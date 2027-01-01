import type { ReactNode } from 'react';

export default function InnerRouteLayout({ children }: { children: ReactNode }) {
  return <main className="inner-shell">{children}</main>;
}
