import Dashboard from "@/components/Dashboard";

export default function Home() {
  return <Dashboard defaultChannel={process.env.YOUTUBE_CHANNEL_ID ?? ""} />;
}
