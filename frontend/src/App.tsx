import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useSelection } from "./selection";
import { useAuth } from "./auth";
import AppHeader from "./components/AppHeader";
import Topics from "./pages/Topics";
import TopicDetail from "./pages/TopicDetail";
import Workspace from "./pages/Workspace";
import Analysis from "./pages/Analysis";
import Tracker from "./pages/Tracker";
import GroupDesk from "./pages/GroupDesk";
import Proposals from "./pages/Proposals";
import Debriefs from "./pages/Debriefs";
import Profile from "./pages/Profile";
import Settings from "./pages/Settings";
import Org from "./pages/Org";
import Admin from "./pages/Admin";
import Master from "./pages/Master";
import Login from "./pages/Login";
import {
  badge,
  content,
  contentCapped,
  contentWide,
  cx,
  layout,
  shellCol,
  sidebar,
  sidebarCollapsed,
  spinner,
} from "./ui";

const SIDEBAR_KEY = "scout-sidebar-collapsed";

const NAV_ITEM_BASE =
  "flex items-center justify-between gap-2 rounded-[10px] px-3 py-2.5 text-sm font-medium no-underline transition-colors";
const NAV_ITEM_IDLE = "text-muted hover:bg-white/5 hover:text-ink";
const NAV_ITEM_ACTIVE = "bg-ember/10 text-ink shadow-[inset_3px_0_0_#2fcf7a]";

function NavItem({
  to,
  end,
  label,
  hint,
  badge: badgeCount,
  collapsed,
}: {
  to: string;
  end?: boolean;
  label: string;
  hint?: string;
  badge?: number;
  collapsed?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? `${label}${hint ? ` — ${hint}` : ""}` : undefined}
      className={({ isActive }) =>
        `${NAV_ITEM_BASE} ${isActive ? NAV_ITEM_ACTIVE : NAV_ITEM_IDLE} ${
          collapsed ? "justify-center px-2" : ""
        }`
      }
    >
      {collapsed ? (
        <span className="text-xs font-extrabold tracking-wide">{label.slice(0, 1)}</span>
      ) : (
        <>
          <span className="flex flex-col leading-tight">
            <span>{label}</span>
            {hint && <span className="text-[11px] font-normal text-faint">{hint}</span>}
          </span>
          {badgeCount != null && badgeCount > 0 && <span className={badge}>{badgeCount}</span>}
        </>
      )}
    </NavLink>
  );
}

function NavSection({ title, collapsed }: { title: string; collapsed?: boolean }) {
  if (collapsed) {
    return <div className="mx-1 my-2 border-t border-hair" />;
  }
  return (
    <div className="mx-3 mb-1 mt-4 text-[10px] font-extrabold uppercase tracking-[0.14em] text-faint first:mt-1.5">
      {title}
    </div>
  );
}

function Sidebar({ collapsed }: { collapsed: boolean }) {
  const { ids } = useSelection();
  const { user } = useAuth();
  const roles = (user?.roles || []).map((r) => r.toLowerCase());
  const isSuperAdmin = roles.includes("super_admin");
  return (
    <aside className={collapsed ? sidebarCollapsed : sidebar}>
      <div className={cx("mb-1 flex items-center gap-2", collapsed && "justify-center")}>
        <img
          src={`${import.meta.env.BASE_URL}scout-logo.png`}
          alt="SCOUT"
          className={collapsed ? "h-8 w-auto" : "h-10 w-auto"}
        />
        {!collapsed && (
          <span className="bg-ember-grad bg-clip-text text-[20px] font-extrabold tracking-[0.02em] text-transparent">
            SCOUT
          </span>
        )}
      </div>
      {!collapsed && (
        <div className="mb-[22px] text-xs leading-tight text-faint">
          Drop your resume. Qualified gov work comes to you.
        </div>
      )}
      <nav className="flex flex-col gap-0.5">
        <NavSection title="Find" collapsed={collapsed} />
        <NavItem
          to="/"
          end
          label="Topics"
          hint="ranked + catalog"
          collapsed={collapsed}
        />

        <NavSection title="Pursue" collapsed={collapsed} />
        <NavItem to="/tracker" label="Pipeline" hint="bids you're tracking" collapsed={collapsed} />
        <NavItem
          to="/analysis"
          label="Council"
          hint="deep agent analysis"
          badge={ids.length}
          collapsed={collapsed}
        />
        <NavItem to="/proposals" label="Proposals" hint="drafts + reviews" collapsed={collapsed} />
        <NavItem to="/desk" label="Team room" hint="shared per-bid workspace" collapsed={collapsed} />
        <NavItem to="/debriefs" label="Debriefs" hint="win / loss lessons" collapsed={collapsed} />

        <NavSection title="Setup" collapsed={collapsed} />
        <NavItem to="/org" label="Company" hint="mission + products" collapsed={collapsed} />

        <NavSection title="Admin" collapsed={collapsed} />
        <NavItem to="/master" label="Master" hint="curate global artifacts" collapsed={collapsed} />
        {isSuperAdmin && (
          <NavItem to="/admin" label="Deployment" hint="backup, sync, users" collapsed={collapsed} />
        )}
      </nav>
    </aside>
  );
}

export default function App() {
  const { ready, user, status } = useAuth();
  const { pathname } = useLocation();
  const wide = pathname.startsWith("/topic/") || pathname.startsWith("/work/") || pathname.startsWith("/master");
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  function toggleSidebar() {
    setCollapsed((c) => !c);
  }

  if (!ready) return <div className={spinner}>Loading SCOUT…</div>;
  if (!user && status && !status.auth_disabled) {
    return <Login />;
  }
  return (
    <div className={layout}>
      <Sidebar collapsed={collapsed} />
      <div className={shellCol}>
        <AppHeader collapsed={collapsed} onToggleSidebar={toggleSidebar} />
        <main className={cx(content, wide ? contentWide : contentCapped)}>
          <Routes>
            <Route path="/" element={<Topics />} />
            <Route
              path="/browse"
              element={<Navigate to={{ pathname: "/", search: "?view=catalog" }} replace />}
            />
            <Route path="/org" element={<Org />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/master" element={<Master />} />
            <Route path="/login" element={<Login />} />
            <Route path="/topic/:id" element={<TopicDetail />} />
            <Route path="/work/:id" element={<Workspace />} />
            <Route path="/work/:id/ME/:userId" element={<Workspace />} />
            <Route path="/analysis" element={<Analysis />} />
            <Route path="/tracker" element={<Tracker />} />
            <Route path="/desk" element={<GroupDesk />} />
            <Route path="/desk/:topicId" element={<GroupDesk />} />
            <Route path="/proposals" element={<Proposals />} />
            <Route path="/debriefs" element={<Debriefs />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
