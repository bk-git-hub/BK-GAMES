import { BkDerbyClient } from "./bk-derby-client";

// BK Derby keeps its points and races on this device, so the page is static:
// the client reads the on-device wallet once it mounts.
export default function BkDerbyPage() {
  return <BkDerbyClient />;
}
