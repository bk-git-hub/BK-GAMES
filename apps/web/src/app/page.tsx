import { GameList } from "./_home/game-list";
import { HomeShell } from "./_home/home-shell";
import { InstallAppButton } from "./_home/install-app-button";
import { LocalRewardPanel } from "./_home/local-reward-panel";

export default function Home() {
  return (
    <HomeShell actions={<InstallAppButton />}>
      <div className="flex flex-col gap-5 sm:gap-6">
        <LocalRewardPanel />
        <GameList />
      </div>
    </HomeShell>
  );
}
