# AGENTS.md

Instructions for any AI (or person) changing code in this repo.

## Bump the version with every app change

Set the same new version number in all four files, in the same commit:

| File | What to change |
|---|---|
| `js/config.js` | `APP_VERSION: "X.Y.Z"` |
| `sw.js` | `const VERSION = "connection-vX.Y.Z"` (keep the `connection-v` prefix) |
| `version.json` | `version`, `released` (today, `YYYY-MM-DD`), and a short `vX.Y.Z: ...` entry at the start of `notes`; `catalog` if the catalog changed |
| `README.md` | `vX.Y.Z` at the end of the "Live:" line at the top |

If one is missed, installed home-screen apps can keep running old cached files, or the app can report the wrong version.

Check that all four match:

```sh
grep -nE 'APP_VERSION:|const VERSION|"version":|^By Ion' js/config.js sw.js version.json README.md
```

- Leave older version numbers elsewhere alone, such as "(v1.4.0)" in headings. They record when a feature was added.
- If you add a JS, CSS or asset file, also add it to the `SHELL` list in `sw.js`.
- No bump is needed for changes to only `.md` files, or to only `data/catalog.json` (bump `version` and `updatedAt` inside the catalog instead).

See `README.md` for what each file does and `SPECS.md` for verified product specs.
