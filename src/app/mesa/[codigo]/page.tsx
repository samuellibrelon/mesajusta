import type { Metadata } from "next";
import { ConfigRequired } from "@/features/rooms/components/config-required";
import { LiveRoom } from "@/features/rooms/components/live-room";
import { RoomHeader } from "@/features/rooms/components/room-header";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { formatRoomCode, normalizeRoomCode } from "@/lib/room-code";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ codigo: string }>;
}): Promise<Metadata> {
  const { codigo } = await params;
  return {
    title: `Mesa ${formatRoomCode(codigo)} | MesaJusta`,
    robots: { index: false, follow: false, nocache: true },
  };
}

export default async function RoomPage({
  params,
}: {
  params: Promise<{ codigo: string }>;
}) {
  if (!isSupabaseConfigured()) return <ConfigRequired />;
  const { codigo } = await params;
  const normalizedCode = normalizeRoomCode(codigo);

  return (
    <div className="room-page">
      <RoomHeader />
      <LiveRoom code={normalizedCode} />
    </div>
  );
}
