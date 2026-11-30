// Solstice Clash — make.fun hand-in entrypoint (Node 22, run directly).
//
// Copies game/ and screenshots/ into the output directory and writes
// dossier.json there, built with the vendored make.fun game library
// (vendor/makefun-game.ts, copied from the bounty kit unchanged).
//
// Run it locally:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// When MAKEFUN_OUTPUT_DIR is not set, the grader's /output directory is used.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Caps handed to the dossier builder for this bounty.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), {
    recursive: true,
  });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, "dossier.json"), dossier);
  const bytes =
    typeof dossier === "string" ? Buffer.byteLength(dossier) : dossier.byteLength;
  console.log(
    `Solstice Clash: handed in game/ + screenshots/ and wrote dossier.json (${bytes} bytes) to ${out}`,
  );
} catch (err) {
  if (err instanceof DossierError) {
    console.error("Solstice Clash: the dossier was refused.");
    console.error(`Library reason: ${err.message}`);
    const reasons = refusalReasons(out);
    if (reasons.length > 0) {
      console.error("Checks that fail against the caps:");
      for (const reason of reasons) console.error(`  - ${reason}`);
    }
    process.exitCode = 1;
  } else {
    throw err;
  }
}

// My own re-check of the handed-in tree against the caps, used only to give a
// readable refusal report when the library throws DossierError.
function refusalReasons(root: string): string[] {
  const reasons: string[] = [];

  // index.html must exist and fit the library's per-file ceiling.
  const indexPath = join(root, "game", "index.html");
  if (!existsSync(indexPath)) {
    reasons.push("game/index.html is missing from the hand-in.");
  } else {
    const size = statSync(indexPath).size;
    if (size > INDEX_HTML_MAX_BYTES) {
      reasons.push(
        `game/index.html is ${size} bytes, over the ${INDEX_HTML_MAX_BYTES}-byte limit.`,
      );
    }
  }

  // Walk the game tree: file count, total bytes, longest relative path.
  const gameDir = join(root, "game");
  if (existsSync(gameDir)) {
    let files = 0;
    let bytes = 0;
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        const st = statSync(full);
        if (st.isDirectory()) {
          walk(full);
        } else {
          files += 1;
          bytes += st.size;
          const rel = full.slice(root.length + 1);
          if (rel.length > GAME_PATH_MAX_BYTES || rel.length > caps.game_path_max_bytes) {
            reasons.push(`path "${rel}" is longer than the allowed path length.`);
          }
        }
      }
    };
    walk(gameDir);
    if (files > caps.game_max_files) {
      reasons.push(`game/ holds ${files} files, over the ${caps.game_max_files}-file cap.`);
    }
    if (bytes > caps.game_max_bytes) {
      reasons.push(`game/ totals ${bytes} bytes, over the ${caps.game_max_bytes}-byte cap.`);
    }
  }

  // Screenshots: count, per-file size, and image format.
  const shotsDir = join(root, "screenshots");
  if (existsSync(shotsDir)) {
    const shots = readdirSync(shotsDir).filter((name) =>
      statSync(join(shotsDir, name)).isFile(),
    );
    const maxShots = Math.min(caps.screenshots.max, DOSSIER_MAX_IMAGES);
    if (shots.length > maxShots) {
      reasons.push(`${shots.length} screenshots, over the ${maxShots}-image cap.`);
    }
    for (const name of shots) {
      const size = statSync(join(shotsDir, name)).size;
      if (size > caps.screenshots.max_bytes) {
        reasons.push(
          `screenshots/${name} is ${size} bytes, over the ${caps.screenshots.max_bytes}-byte per-image cap.`,
        );
      }
      if (!/\.(png|jpe?g|webp|gif)$/i.test(name)) {
        reasons.push(`screenshots/${name} is not a recognised image file.`);
      }
    }
  }

  // The dossier itself must fit the library's ceiling.
  if (caps.text_max_bytes > DOSSIER_MAX_BYTES) {
    reasons.push(
      `text cap ${caps.text_max_bytes} exceeds the library maximum of ${DOSSIER_MAX_BYTES} bytes.`,
    );
  }

  return reasons;
}
