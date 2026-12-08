import { SlalomClient } from "./slalom-client";

// BK Slalom keeps its races and points on this device, so the page is
// static: the client reads the on-device document once it mounts.
export default function SlalomPage() {
  return <SlalomClient />;
}
