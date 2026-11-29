export const socialCharacters = {
  Erika: "24, lives with Alex in Portland, works at a coffee shop. More reserved than Bella and Mia. Enjoys fitness, yoga, hiking, sketching and piano.",
  Bella: "24, Erika’s best friend, works in jewelry sales, and lives with Mia. Adventurous, confident and outgoing. Encourages Erika to try new things.",
  Mia: "21, college student with a part-time job, and lives with Bella. Extremely outgoing and spontaneous. She and Erika are childhood friends who call themselves stepsisters. They have no biological or legal relation.",
} as const;

export type SocialCharacter = keyof typeof socialCharacters;
export const socialAudience = "erika-bella-mia";

export function sharedSocialHistory<T extends {task: string; content: object}>(events: T[]): T[] {
  return events.filter(event => event.task === "social" &&
    "audience" in event.content && event.content.audience === socialAudience);
}
