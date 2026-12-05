import { BlackjackTableClient } from "./blackjack-table-client";

// Blackjack keeps its table and points on this device, so the page is static:
// the client reads the on-device table once it mounts.
export default function BlackjackPage() {
  return <BlackjackTableClient />;
}
