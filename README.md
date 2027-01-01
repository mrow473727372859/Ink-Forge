# Ink-Forge — Inkforge Studio

A free, original, installable drawing web app. The browser editor is in `docs/`; the original shared-room backend is in `netlify/functions/`.

## GitHub Pages
In Settings → Pages, choose Deploy from a branch, then main and /docs, and save. Drawing, layers, the gallery, import/export, and PWA features work in the browser. Multiplayer links to the existing hosted service; GitHub Pages cannot run server functions. Email verification and reporting are not implemented in this snapshot.

Existing artwork is scoped to the original website. Export .inkforge project backups from the original site and import them into the new site.

To run locally: `python -m http.server 8000 --directory docs`.

No user data, secrets, or local hosting credentials are committed.

## Beta testing
The separately installable beta snapshot is in `docs/beta/`, with its own local drawing database, preferences, and offline cache. Main and beta can be updated independently.
