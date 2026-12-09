import type { CollabReport } from "../../types";

export function nameOf(collab: CollabReport | undefined, uid: string) {
  const card = collab?.cards?.find((c) => c.user_id === uid);
  return card?.display_name || uid;
}
