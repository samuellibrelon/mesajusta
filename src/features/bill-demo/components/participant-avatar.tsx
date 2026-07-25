import type { Participant } from "../types";

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("pt-BR");
}

export function ParticipantAvatar({
  participant,
  size = "medium",
}: {
  participant: Participant;
  size?: "small" | "medium";
}) {
  return (
    <span
      className={`demo-avatar demo-avatar--${participant.color} demo-avatar--${size}`}
      aria-hidden="true"
    >
      {getInitials(participant.name)}
    </span>
  );
}
