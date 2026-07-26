export const ROOM_CODE_LENGTH = 8;

export function normalizeRoomCode(value: string): string {
  return value.toLocaleUpperCase("pt-BR").replace(/[\s-]+/g, "");
}

export function isValidRoomCode(value: string): boolean {
  return /^[A-HJ-NP-Z2-9]{8}$/.test(normalizeRoomCode(value));
}

export function formatRoomCode(value: string): string {
  const normalized = normalizeRoomCode(value);
  return normalized.length <= 4
    ? normalized
    : `${normalized.slice(0, 4)}-${normalized.slice(4, 8)}`;
}
