import type { Metadata } from "next";
import { ConfigRequired } from "@/features/rooms/components/config-required";
import { JoinRoomForm } from "@/features/rooms/components/join-room-form";
import { RoomHeader } from "@/features/rooms/components/room-header";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { normalizeRoomCode } from "@/lib/room-code";

export const metadata: Metadata = {
  title: "Entrar em uma mesa | MesaJusta",
  description: "Entre sem cadastro em uma mesa compartilhada do MesaJusta.",
};

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ codigo?: string | string[] }>;
}) {
  if (!isSupabaseConfigured()) return <ConfigRequired />;
  const { codigo } = await searchParams;
  const initialCode = normalizeRoomCode(
    typeof codigo === "string" ? codigo : "",
  );

  return (
    <div className="room-page">
      <RoomHeader />
      <main className="room-shell room-shell--centered">
        <JoinRoomForm initialCode={initialCode} />
      </main>
    </div>
  );
}
