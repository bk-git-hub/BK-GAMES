import { BaccaratTableClient } from "./baccarat-table-client";

// Baccarat keeps its shoe, history and points on this device, so the page is
// static: the client reads the on-device table once it mounts.
export default function BaccaratPage() {
  return <BaccaratTableClient />;
}
