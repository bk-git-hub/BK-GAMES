import { NextResponse } from "next/server";

import { cardGamesNotFoundBody, isCardGamesEnabled } from "@/lib/card-games";

// The blackjack and baccarat screens play on the device and are always open.
// Their server side stays dormant: unless CARD_GAMES_ENABLED is exactly
// "true", its admin API answers 404 before any handler runs.
export function proxy() {
  if (isCardGamesEnabled()) {
    return NextResponse.next();
  }

  return NextResponse.json(cardGamesNotFoundBody, { status: 404 });
}

// Only the card games' server routes, so page, racing, home, and auth
// requests never run the proxy.
export const config = {
  matcher: ["/api/admin/blackjack/:path*"],
};
