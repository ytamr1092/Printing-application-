import { SettingsScreen } from "@/components/printpilot-shell";

/**
 * Settings route.
 *
 * expo-router picks this file up on its own; nothing else has to import it.
 * It lives at the app root so it opens over the tabs as a full screen.
 */
export default function SettingsRoute() {
  return <SettingsScreen />;
}
