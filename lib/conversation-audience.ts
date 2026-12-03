export const threadMembers = {
  main: ["alex", "erika"],
  bella: ["alex", "bella"],
  mia: ["alex", "mia"],
  group: ["alex", "erika", "bella", "mia"],
  peer: ["erika", "bella", "mia"],
  "erika-mia": ["erika", "mia"],
  "bella-mia": ["bella", "mia"],
  "erika-bella": ["erika", "bella"],
} as const;

export type ConversationThread = keyof typeof threadMembers;
export type Participant = typeof threadMembers[ConversationThread][number];

export function isThreadMember(thread: string, participant: Participant) {
  if (!Object.hasOwn(threadMembers, thread)) return false;
  const members: readonly Participant[] = threadMembers[thread as ConversationThread];
  return members.includes(participant);
}
