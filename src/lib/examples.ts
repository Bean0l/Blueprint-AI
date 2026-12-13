// Example maps live in public/examples/<name>.json and load without sign-in.
export const EXAMPLE_NAMES = ["weather-app", "todo-app", "online-store"] as const;

export type ExampleName = (typeof EXAMPLE_NAMES)[number];

export function isExampleName(name: string): name is ExampleName {
  return (EXAMPLE_NAMES as readonly string[]).includes(name);
}
