import { GameList } from "./_home/game-list";
import { HomeShell } from "./_home/home-shell";
import { InstallAppButton } from "./_home/install-app-button";
import { LocalRewardPanel } from "./_home/local-reward-panel";

export default function Home() {
  return (
    <HomeShell
      actions={<InstallAppButton />}
      identity={
        <p className="mt-3 text-sm leading-6 font-bold break-words text-[#4b5874]">
          No sign-up. Claim free points every day and play on this device.
        </p>
      }
    >
      <div className="flex flex-col gap-6">
        <LocalRewardPanel />
        <GameList />
      </div>
    </HomeShell>
  );
}
