import {
  listRacingSoloBets,
  racingSoloErrorResponse,
  racingSoloJson,
  requireRacingSoloSession,
} from "@/lib/racing-solo";

// The player's tickets, newest first. Tickets of a race still running on
// screen are already settled here; the client hides them until the finish.
export async function GET(request: Request) {
  try {
    const session = await requireRacingSoloSession();
    const limit = new URL(request.url).searchParams.get("limit");

    return racingSoloJson(await listRacingSoloBets(session, limit));
  } catch (error) {
    return racingSoloErrorResponse(error);
  }
}
