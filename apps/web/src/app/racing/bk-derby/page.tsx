import { unstable_rethrow } from "next/navigation";

import { BkDerbyClient } from "./bk-derby-client";
import { getRacingSoloSession, loadRacingSoloState } from "@/lib/racing-solo";

export default async function BkDerbyPage() {
  const initialState = await getInitialDerbyState();

  return <BkDerbyClient initialState={initialState} />;
}

// The client asks again after mounting, so a failure here only costs the
// first paint.
async function getInitialDerbyState() {
  try {
    return await loadRacingSoloState(await getRacingSoloSession());
  } catch (error) {
    unstable_rethrow(error);
    console.error("Failed to load BK Derby state.", error);
    return null;
  }
}
