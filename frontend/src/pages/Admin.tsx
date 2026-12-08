import { card, subtitle } from "../ui";
import { useAdmin } from "./admin/useAdmin";
import MetricsSection from "./admin/MetricsSection";
import UsersSection from "./admin/UsersSection";
import StorageSection from "./admin/StorageSection";
import ProductsSection from "./admin/ProductsSection";

export default function Admin() {
  const a = useAdmin();

  if (!a.isAdmin) {
    return (
      <div className={card} style={{ maxWidth: 560, margin: "40px auto" }}>
        <h1>Admin</h1>
        <p className={subtitle}>This page is for deployment admins (super_admin). You are signed in as {a.user?.user_id}.</p>
      </div>
    );
  }

  return (
    <div>
      <MetricsSection a={a} />
      <UsersSection a={a} />
      <StorageSection a={a} />
      <ProductsSection a={a} />
    </div>
  );
}
