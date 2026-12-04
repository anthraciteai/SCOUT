import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { CatalogApi } from "../api";
import { useAuth } from "../auth";
import { useToast } from "../toast";
import { btn, cx, row, textMeta } from "../ui";

type Props = {
  collapsed: boolean;
  onToggleSidebar: () => void;
};

export default function AppHeader({ collapsed, onToggleSidebar }: Props) {
  const { user, logout } = useAuth();
  const toast = useToast();
  const [freshPulling, setFreshPulling] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  async function freshPull() {
    setFreshPulling(true);
    try {
      const info = await CatalogApi.refresh(false, true);
      const added = Number(info?.new_topics ?? 0);
      const kept = Number(info?.skipped ?? info?.reused ?? 0);
      toast(
        added
          ? `Fresh pull: ${added} new topic${added === 1 ? "" : "s"} · ${kept} already kept`
          : `Fresh pull: no new topics · ${kept} already on disk`,
      );
    } catch (e: any) {
      toast(e?.response?.data?.detail || e.message || "Fresh pull failed", "error");
    } finally {
      setFreshPulling(false);
    }
  }

  const label = user?.display_name || user?.user_id || "Account";
  const roles = (user?.roles || []).map((r) => r.toLowerCase());
  const isMaster = roles.includes("master") || roles.includes("user_master");
  const isSuperAdmin = roles.includes("super_admin");
  const verify = user?.verification_status || "";

  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-hair bg-[rgba(12,14,16,0.88)] px-5 backdrop-blur-md max-[800px]:px-3">
      <div className={row}>
        <button
          type="button"
          className={btn({ variant: "ghost", size: "sm" })}
          onClick={onToggleSidebar}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? "»" : "«"}
        </button>
      </div>

      <div className={cx(row, "relative")}>
        <button
          type="button"
          className={btn({ variant: "ghost", size: "sm" })}
          onClick={freshPull}
          disabled={freshPulling}
          title="Pull open DSIP topics. Only adds brand-new ids — never overwrites topics already in the catalog."
        >
          {freshPulling ? "Fresh pull…" : "Fresh pull"}
        </button>
        <NavLink to="/profile" className={btn({ variant: "ghost", size: "sm" })}>
          Profile
        </NavLink>
        <NavLink to="/settings" className={btn({ variant: "ghost", size: "sm" })}>
          Settings
        </NavLink>
        {user && (
          <div className="relative">
            <button
              type="button"
              className={btn({ variant: "ghost", size: "sm" })}
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
            >
              {label}
            </button>
            {menuOpen && (
              <>
                <button
                  type="button"
                  className="fixed inset-0 z-40 cursor-default bg-transparent"
                  aria-label="Close menu"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="absolute right-0 z-50 mt-1.5 min-w-[180px] rounded-[10px] border border-hair bg-surface2 p-2 shadow-card">
                  <div className="px-2 py-1.5">
                    <div className="text-sm font-semibold text-ink">{label}</div>
                    {user.company_id && <div className={textMeta}>{user.company_id}</div>}
                    {(isSuperAdmin || isMaster) && (
                      <div className={textMeta}>
                        {isSuperAdmin ? "super_admin" : ""}
                        {isSuperAdmin && isMaster ? " · " : ""}
                        {isMaster ? "Master" : ""}
                      </div>
                    )}
                    {verify && verify !== "verified" && (
                      <div className={textMeta}>verification: {verify}</div>
                    )}
                  </div>
                  <Link
                    to="/login"
                    className={cx(btn({ variant: "ghost", size: "sm" }), "mt-1 w-full justify-start")}
                    onClick={() => setMenuOpen(false)}
                  >
                    Switch user
                  </Link>
                  <button
                    type="button"
                    className={cx(btn({ variant: "ghost", size: "sm" }), "mt-1 w-full justify-start")}
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                    }}
                  >
                    Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
