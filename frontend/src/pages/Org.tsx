import { card, spinner, subtitle, textMeta } from "../ui";
import { useOrg } from "./org/useOrg";
import MissionCard from "./org/MissionCard";
import ProductsCard from "./org/ProductsCard";
import PeopleCard from "./org/PeopleCard";
import SbirsCard from "./org/SbirsCard";

export default function Org() {
  const o = useOrg();
  const { user, co } = o;

  if (!co) return <div className={spinner}>Loading org…</div>;

  return (
    <div>
      <h1>{co.company_id}</h1>
      <p className={subtitle}>
        Signed in as <strong>{user?.display_name || user?.user_id}</strong>. Company mission and
        Personal drafts stay under your user folder. Approach overlap on a topic is
        flagged on the group desk without sharing private prose.
      </p>
      {user?.roles?.length ? (
        <div className={textMeta} style={{ marginBottom: 10 }}>
          roles: {user.roles.join(", ")}
        </div>
      ) : null}
      {co.verification_status && co.verification_status !== "verified" && (
        <div
          className={card}
          style={{ borderColor: "var(--accent)", background: "rgba(255,190,90,0.08)" }}
        >
          <strong>Verification pending:</strong> CAGE {co.cage_code || "—"} is{" "}
          <code>{co.verification_status}</code>. Manual review + Keycloak role assignment required for full privileged access.
        </div>
      )}

      <MissionCard o={o} />
      <ProductsCard o={o} />
      <PeopleCard o={o} />
      <SbirsCard o={o} />
    </div>
  );
}
