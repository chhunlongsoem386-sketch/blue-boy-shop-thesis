import TelegramMiniApp from "./TelegramMiniApp";
import TelegramEntryRouteBoundary from "../components/TelegramStartupErrorBoundary";

// Keep the route component layer verified on Telegram iOS. The local boundary
// adds no DOM on success and reuses the existing safe BBS fallback on failure.
export default function TelegramEntryRoute() {
  return <TelegramEntryRouteBoundary errorCode="BBS-ENTRY">
    <TelegramMiniApp />
  </TelegramEntryRouteBoundary>;
}
