"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export type NavIconName =
  | "dashboard"
  | "sites"
  | "users"
  | "reference"
  | "apqp"
  | "trend"
  | "audit"
  | "settings";

export type NavGroup = {
  label: string;
  items: Array<{ href: string; label: string; icon: NavIconName }>;
};

const ICONS: Record<NavIconName, ReactNode> = {
  dashboard: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
    </>
  ),
  sites: (
    <>
      <path d="M4 20.5V6.2L12 3.5v17" />
      <path d="M12 9.2h8v11.3H4" />
      <path d="M7.5 8.5h1M7.5 11.5h1M7.5 14.5h1M15.5 12.5h1M15.5 15.5h1" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 20c.4-3.2 2.7-5.2 5.5-5.2s5.1 2 5.5 5.2" />
      <path d="M16 8.2a2.8 2.8 0 0 1 0 5.4M17.2 15.4c2 .5 3.1 2.2 3.4 4.6" />
    </>
  ),
  reference: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10v16H5.5A1.5 1.5 0 0 1 4 18.5Z" />
      <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H14v16h4.5a1.5 1.5 0 0 0 1.5-1.5Z" />
      <path d="M10 4h4M10 20h4M7 8.5h1M7 12h1M16 8.5h1M16 12h1" />
    </>
  ),
  apqp: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="2" />
      <path d="M7 8h10M7 12h6M7 16h3M16 14l2 2 3-4" />
    </>
  ),
  trend: <path d="M4 4v16h16M7 15l4-5 4 3 5-7" />,
  audit: (
    <>
      <path d="M12 3.3 5 6.2v5.1c0 4.2 2.9 7.7 7 9.2 4.1-1.5 7-5 7-9.2V6.2l-7-2.9Z" />
      <path d="m9.3 12 1.9 1.9 3.6-3.8" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M19.3 13.9a7.8 7.8 0 0 0 0-3.8l1.9-1.5-2-3.4-2.3.9a7.7 7.7 0 0 0-3.3-1.9L13.2 2h-4l-.4 2.2a7.7 7.7 0 0 0-3.3 1.9l-2.3-.9-2 3.4 1.9 1.5a7.8 7.8 0 0 0 0 3.8l-1.9 1.5 2 3.4 2.3-.9a7.7 7.7 0 0 0 3.3 1.9l.4 2.2h4l.4-2.2a7.7 7.7 0 0 0 3.3-1.9l2.3.9 2-3.4-1.9-1.5Z" />
    </>
  ),
};

export function AppNav({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();

  return (
    <nav className="nav" aria-label="Navigation principale">
      {groups.map((group) => (
        <div className="nav-group" key={group.label}>
          <span className="nav-group-label">{group.label}</span>
          <div className="nav-links">
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-link ${active ? "nav-link-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    {ICONS[item.icon]}
                  </svg>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
