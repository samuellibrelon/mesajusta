import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { ConnectionState } from "./room-types";

export function subscribeToRoom(
  client: SupabaseClient,
  roomId: string,
  onChange: () => void,
  onStatus: (status: ConnectionState) => void,
): RealtimeChannel {
  const channel = client
    .channel(`room:${roomId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
      onChange,
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "room_participants",
        filter: `room_id=eq.${roomId}`,
      },
      onChange,
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "bill_items",
        filter: `room_id=eq.${roomId}`,
      },
      onChange,
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "item_allocations",
        filter: `room_id=eq.${roomId}`,
      },
      onChange,
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") onStatus("connected");
      else if (status === "CHANNEL_ERROR") onStatus("error");
      else if (status === "TIMED_OUT") onStatus("degraded");
      else if (status === "CLOSED") onStatus("reconnecting");
    });

  return channel;
}
