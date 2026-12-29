import type { SupabaseClient, User } from "@supabase/supabase-js";
import { captchaErrorMessages, isCaptchaErrorCode } from "@/lib/captcha/captcha";
import { ensureAnonymousUser, getSupabaseBrowserClient } from "@/lib/supabase/client";
import { normalizeRoomCode } from "@/lib/room-code";
import { transformRoomSnapshot } from "./room-selectors";
import type {
  JoinRoomResult,
  RoomCreationResult,
  RoomItemInput,
  RoomSnapshot,
  RoomStatus,
} from "./room-types";

export class RoomError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly technicalMessage: string = message,
    public readonly details: string | null = null,
    public readonly hint: string | null = null,
    public readonly supabaseCode: string | null = code,
  ) {
    super(message);
    this.name = "RoomError";
  }
}

export interface SupabaseErrorData {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

export function mapSupabaseError(error: SupabaseErrorData): RoomError {
  const known: Record<string, string> = {
    ROOM_NOT_FOUND: "Não encontramos uma mesa com esse código.",
    ROOM_EXPIRED: "Essa mesa expirou e não aceita novas alterações.",
    ROOM_CLOSED: "Essa mesa já foi encerrada.",
    ROOM_LOCKED: "A divisão está bloqueada pelo anfitrião.",
    NAME_TAKEN: "Esse nome já está sendo usado nesta mesa.",
    ROOM_FULL: "Essa mesa já atingiu o limite de 8 participantes.",
    NOT_PARTICIPANT: "Você não possui uma participação ativa nesta mesa.",
    NOT_HOST: "Somente o anfitrião pode realizar esta ação.",
    QUANTITY_CONFLICT:
      "Outra pessoa selecionou essa unidade primeiro. Atualizamos a conta.",
    ROOM_INCOMPLETE: "Distribua todo o valor antes de encerrar a mesa.",
    INVALID_TRANSITION: "Essa mudança de status não é permitida.",
  };
  const code =
    Object.keys(known).find((candidate) =>
      error.message.toLocaleUpperCase("en-US").includes(candidate),
    ) ?? error.code ?? "SUPABASE_ERROR";
  return new RoomError(
    code,
    known[code] ?? "Não foi possível concluir a operação. Tente novamente.",
    error.message,
    error.details ?? null,
    error.hint ?? null,
    error.code ?? null,
  );
}

async function callRpc<T>(
  client: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
  safeContext?: Record<string, string | number | boolean>,
): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[MesaJusta] Falha em RPC do Supabase", {
        operation: name,
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
        context: safeContext,
      });
    }
    throw mapSupabaseError(error);
  }
  return data as T;
}

async function ensureRoomUser(
  client: SupabaseClient,
  captchaToken?: string,
): Promise<void> {
  try {
    await ensureAnonymousUser(client, captchaToken);
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    if (isCaptchaErrorCode(code)) {
      throw new RoomError(code, captchaErrorMessages[code]);
    }
    throw error;
  }
}

export async function createRoom(
  hostDisplayName: string,
  establishmentName: string,
  items: RoomItemInput[],
  captchaToken?: string,
): Promise<RoomCreationResult> {
  const client = getSupabaseBrowserClient();
  await ensureRoomUser(client, captchaToken);
  return callRpc<RoomCreationResult>(client, "create_room_with_items", {
    host_display_name: hostDisplayName,
    establishment_name: establishmentName || null,
    items,
  });
}

export async function joinRoom(
  roomCode: string,
  displayName: string,
  captchaToken?: string,
): Promise<JoinRoomResult> {
  const client = getSupabaseBrowserClient();
  await ensureRoomUser(client, captchaToken);
  return callRpc<JoinRoomResult>(client, "join_room", {
    room_code: normalizeRoomCode(roomCode),
    display_name: displayName,
  });
}

export async function getCurrentUser(
  client = getSupabaseBrowserClient(),
): Promise<User | null> {
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error) return null;
  return user;
}

export async function fetchRoomSnapshot(
  code: string,
  client = getSupabaseBrowserClient(),
): Promise<RoomSnapshot> {
  const normalizedCode = normalizeRoomCode(code);
  const { data: room, error: roomError } = await client
    .from("rooms")
    .select("*")
    .eq("code", normalizedCode)
    .maybeSingle();
  if (roomError) throw mapSupabaseError(roomError);
  if (!room) throw new RoomError("ROOM_NOT_FOUND", "Mesa não encontrada ou sem acesso.");

  const roomId = String(room.id);
  const [participantsResult, itemsResult, allocationsResult] = await Promise.all([
    client
      .from("room_participants")
      .select("*")
      .eq("room_id", roomId)
      .order("joined_at", { ascending: true })
      .order("id", { ascending: true }),
    client
      .from("bill_items")
      .select("*")
      .eq("room_id", roomId)
      .order("position", { ascending: true }),
    client.from("item_allocations").select("*").eq("room_id", roomId),
  ]);

  const firstError =
    participantsResult.error ?? itemsResult.error ?? allocationsResult.error;
  if (firstError) throw mapSupabaseError(firstError);

  return transformRoomSnapshot(
    room as Record<string, unknown>,
    (participantsResult.data ?? []) as Record<string, unknown>[],
    (itemsResult.data ?? []) as Record<string, unknown>[],
    (allocationsResult.data ?? []) as Record<string, unknown>[],
  );
}

export async function setMyUnitAllocation(
  itemId: string,
  desiredQuantity: number,
): Promise<void> {
  await callRpc(
    getSupabaseBrowserClient(),
    "set_my_unit_allocation",
    {
      p_item_id: itemId,
      p_desired_quantity: desiredQuantity,
    },
    {
      itemId,
      desiredQuantity,
    },
  );
}

export async function setMySharedSelection(
  itemId: string,
  selected: boolean,
): Promise<void> {
  await callRpc(
    getSupabaseBrowserClient(),
    "set_my_shared_selection",
    {
      p_item_id: itemId,
      p_selected: selected,
    },
    {
      itemId,
      selected,
    },
  );
}

export async function removeRoomParticipant(
  participantId: string,
): Promise<void> {
  await callRpc(getSupabaseBrowserClient(), "remove_room_participant", {
    participant_id: participantId,
  });
}

export async function setRoomStatus(
  roomId: string,
  status: RoomStatus,
): Promise<void> {
  await callRpc(getSupabaseBrowserClient(), "set_room_status", {
    target_room_id: roomId,
    new_status: status,
  });
}
