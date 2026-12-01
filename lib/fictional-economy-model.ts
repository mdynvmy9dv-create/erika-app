import type {WorldPerson} from "./shared-world.ts";

export const fictionalCharacters = ["erika","bella","mia"] as const;
export const fictionalCategories = ["activity","hangout","gift"] as const;
export type FictionalCharacter = Exclude<WorldPerson,"alex">;
