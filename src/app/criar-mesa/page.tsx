import type { Metadata } from "next";
import { ConfigRequired } from "@/features/rooms/components/config-required";
import { CreateRoomForm } from "@/features/rooms/components/create-room-form";
import { RoomHeader } from "@/features/rooms/components/room-header";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: "Criar mesa | MesaJusta",
  description: "Cadastre uma conta e crie uma mesa colaborativa no MesaJusta.",
};

export default function CreateRoomPage() {
  if (!isSupabaseConfigured()) return <ConfigRequired />;

  return (
    <div className="room-page">
      <RoomHeader />
      <main className="container room-main">
        <div className="room-page-heading">
          <span className="local-badge">Mesa colaborativa</span>
          <h1>Comece pela comanda.</h1>
          <p>Cadastre os itens manualmente e gere um código para reunir a mesa.</p>
        </div>
        <CreateRoomForm />
      </main>
    </div>
  );
}
