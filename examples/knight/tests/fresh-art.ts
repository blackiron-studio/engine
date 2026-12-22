// Import this before the game. `bun test` runs every example in one process, and sprite names
// are global to it, so art another example left behind would clash with this one's.
import { resetSpriteRegistry } from "@blackiron-studio/engine/art";

resetSpriteRegistry();
