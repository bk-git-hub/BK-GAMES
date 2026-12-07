import { BmxClient } from "./bmx-client";

// BK BMX keeps its races and points on this device, so the page is static:
// the client reads the on-device document once it mounts.
export default function BmxPage() {
  return <BmxClient />;
}
