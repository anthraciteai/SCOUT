// Barrel for the SCOUT API client. The per-domain groups + their request/
// response types were split out of this single file; everything is re-exported
// here so existing `import { XApi, type Y } from "../api"` keeps working.
export * from "./jobs";
export * from "./topics";
export * from "./topicIntel";
export * from "./analysis";
export * from "./tracker";
export * from "./proposals";
export * from "./cost";
export * from "./debriefs";
export * from "./pastProposals";
export * from "./resume";
export * from "./matches";
export * from "./catalog";
export * from "./system";
export * from "./master";
export * from "./auth";
export * from "./org";
export * from "./admin";
