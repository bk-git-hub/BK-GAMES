import { UndergroundClient } from "./underground-client";

// BK Underground keeps its league, fight nights and points on this device, so
// the page is static: the client reads the on-device document once it mounts.
export default function UndergroundPage() {
  return <UndergroundClient />;
}
