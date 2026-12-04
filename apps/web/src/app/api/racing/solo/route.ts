import {
  getRacingSoloSession,
  loadRacingSoloState,
  racingSoloErrorResponse,
  racingSoloJson,
} from "@/lib/racing-solo";

// Lineup, limits and timings for everyone; wallet, race numbers and the race
// still on screen for a logged-in player.
export async function GET() {
  try {
    const session = await getRacingSoloSession();

    return racingSoloJson(await loadRacingSoloState(session));
  } catch (error) {
    return racingSoloErrorResponse(error);
  }
}
