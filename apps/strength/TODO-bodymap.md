# Offene Aufgabe: Realistische Körpergrafik (Krafttraining-App)

Übergabe-Notiz für eine neue Sitzung. Betrifft **nur** die App `apps/strength/`
im Multi-App-Hub. Der **Studien-Tracker (`apps/study/`, `apps/shared/`) bleibt
unangetastet** (wird in einer anderen Sitzung bearbeitet).

## Arbeitsweise (vom Nutzer vorgegeben)
- **Bug-Fixes:** direkt umsetzen, keine Rückfrage.
- **Neue Features / UI-Umbauten:** erst besprechen (Ansatz/Optionen/Grenzen/Trade-offs
  ehrlich), Freigabe abwarten, dann umsetzen. Iterativ: erst eine Version bauen,
  dann Feedback.
- **Git:** direkt committen und auf `main` pushen/mergen (kein PR-Review nötig),
  sofern nichts anderes gesagt. Vor dem Commit prüfen, dass `apps/study` &
  `apps/shared` unberührt sind. Service-Worker-Cache `apps/strength/sw.js` bei
  jedem Release hochzählen (zuletzt `strength-v16`). Tests: `node tests/strength.test.mjs`
  (bzw. `npm run test:all`) müssen grün bleiben.

## Stand
- Aktueller `main`-Commit: realistischerer, zusammenhängender Körper-Umriss +
  **einzeln einfärbbare Teilbereiche** (Schritt 1 + 2 bereits erledigt & gemergt).
- Datenmodell: Übungen haben optionale `subRegions`; Körpergrafik färbt die
  Teilbereiche einzeln (z. B. Leg Day zeigt, ob Hamstrings/Waden ausgelassen
  wurden). Reine Logik: `subRegionsOf`, `normalizeSubRegions`, `workoutSubRegions`,
  `SUBREGIONS` (in `apps/strength/app.js`, per `module.exports` getestet).
- Körper-SVG wird in `app.js` gezeichnet: `bodySvg(label, regions, cls, titleOf)`
  plus `bodyFrontSvg` / `bodyBackSvg`; genutzt von `renderBodyMap` (Volumen-
  Heatmap), `renderRegenMap` (3-Tage-Regeneration) und `renderFocusBody`
  (Abschluss-Screen). Farbklassen in `styles.css`: `.bm-base`, `.bm-region`,
  `.bm-region.on`/`level-1..4`/`regen-fresh`/`regen-recovering`.

## Offene Entscheidung (NOCH NICHT umgesetzt)
Der Nutzer wünscht eine **realistischere, anatomische** Körpergrafik (wie ein
echtes Muskeldiagramm). Quelle ist geprüft und geeignet:

- **Jsplice/MuscleMap** (github.com/Jsplice/MuscleMap) — **MIT-Lizenz** (Code UND
  SVG-Muskelpfade; `ASSET_PROVENANCE.md` + `LICENSE` bestätigt). Nur die
  **Vektor-Pfaddaten** verwenden, NICHT den React/TS-Code; die KI-generierten
  „photoreal“ Hintergrundfotos weglassen.
- Dateien: `packages/assets/src/male-front.ts` und `male-back.ts`. Jede enthält
  `OUTLINE` (Silhouette) + `muscles[]` mit `{ group, side, d, id }`. viewBox
  `0 0 1024 1536`. LEFT **und** RIGHT sind bereits enthalten (kein Spiegeln nötig).
- **Mapping MuscleMap-Gruppe → unsere Teilbereiche:**
  CHEST→Brust(oben/unten), LATS→Lat, TRAPEZIUS/RHOMBOIDS→Oberer Rücken,
  BACK_LOWER→Unterer Rücken, SHOULDERS_FRONT/SIDE/REAR→vordere/seitliche/hintere
  Schulter, BICEPS→Bizeps, TRICEPS→Trizeps, FOREARMS→Unterarm, CORE/OBLIQUES→Bauch,
  GLUTES→Gesäß, QUADS→Quadrizeps, HAMSTRINGS→Hamstring, CALVES→Waden,
  ADDUCTORS/ABDUCTORS→ignorieren.

### Zu klären / zu beachten
1. **Größe:** Die Pfaddaten sind groß (~110 KB für beide Ansichten) → `app.js`
   würde spürbar wachsen. Besser als eigene Datei `apps/strength/bodymap.js`
   ablegen und einbinden. Nutzer muss die Größenzunahme bestätigen.
2. **Lizenz:** MIT-Hinweis + Quellenangabe (Jsplice/MuscleMap) im Repo ablegen
   (z. B. in `apps/strength/` als `BODYMAP_LICENSE` oder README-Abschnitt).
3. **Parsing:** Die `.ts`-Objektliterale SAUBER parsen (echtes JS-Eval nach
   Entfernen der TS-Typen), NICHT per grobem Regex — ein schneller Regex-Versuch
   hat fälschlich die `id` statt der `d`-Pfaddaten gegriffen.
4. **Visuelle Prüfung ist eingeschränkt:** Der Headless-Browser erreicht in der
   Sandbox KEINEN localhost. Vorschau nur über `data:`-URL-Screenshot möglich;
   große SVGs sprengen aber das Argument-Limit. Pfade daher für die Vorschau
   verkleinern (Koordinaten skalieren/runden) oder Ansichten einzeln prüfen.
5. **Alternative bleibt offen:** Falls zu aufwändig/zu groß, beim aktuellen,
   leichten selbstgezeichneten Körper (Stand `main`) bleiben.

## Nächster konkreter Schritt
Mit dem Nutzer bestätigen: **MuscleMap voll integrieren** (eigene Asset-Datei,
MIT-Attribution, Mapping oben, Ergebnis per Screenshot verifizieren) **oder**
beim aktuellen Körper bleiben. Erst danach implementieren.
