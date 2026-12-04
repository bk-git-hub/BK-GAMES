import {
  listRacingSoloRaces,
  racingSoloErrorResponse,
  racingSoloJson,
  readRacingSoloJson,
  requireRacingSoloSession,
  startRacingSoloRace,
} from "@/lib/racing-solo";

// The player's finished races, newest first. Races still running on screen
// are left out so the list never spoils a result.
export async function GET(request: Request) {
  try {
    const session = await requireRacingSoloSession();
    const limit = new URL(request.url).searchParams.get("limit");

    return racingSoloJson(await listRacingSoloRaces(session, limit));
  } catch (error) {
    return racingSoloErrorResponse(error);
  }
}

// Places the tickets, draws the seed, settles, and returns the race to replay.
// Retrying with the same commandId returns the same race without charging
// again.
export async function POST(request: Request) {
  try {
    const session = await requireRacingSoloSession();
    const body = await readRacingSoloJson(request);

    return racingSoloJson(await startRacingSoloRace(session, body));
  } catch (error) {
    return racingSoloErrorResponse(error);
  }
}
