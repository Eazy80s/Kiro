# Körpergrafik (Krafttraining-App) — ERLEDIGT

Betrifft **nur** die App `apps/strength/`. Der Studien-Tracker
(`apps/study/`, `apps/shared/`) bleibt unangetastet.

## Arbeitsweise (vom Nutzer vorgegeben)
- **Bug-Fixes:** direkt umsetzen, keine Rückfrage.
- **Neue Features / UI-Umbauten:** erst besprechen, Freigabe abwarten, dann
  umsetzen; iterativ (erst eine Version, dann Feedback).
- **Git:** direkt committen und auf `main` pushen/mergen (kein PR-Review nötig),
  sofern nichts anderes gesagt. Vor dem Commit prüfen, dass `apps/study` &
  `apps/shared` unberührt sind. Service-Worker-Cache `apps/strength/sw.js` bei
  jedem Release hochzählen. Tests (`npm run test:all`) müssen grün bleiben.

## Stand — anatomische Körpergrafik integriert (Option A)
Die früher selbstgezeichnete, schematische Körpergrafik wurde durch ein
realistisches, anatomisches Muskeldiagramm ersetzt:

- **Asset-Datei `apps/strength/bodymap.js`** enthält die Vektor-Pfaddaten
  (Vorder- + Rückansicht, viewBox `0 0 1024 1536`) aus **Jsplice/MuscleMap**
  (MIT). Koordinaten auf 1 Nachkommastelle gerundet (~130 KB roh, ~50 KB gzip).
  Generiert aus `male-front.ts` / `male-back.ts` durch sauberes JS-Eval (keine
  Regex-Heuristik). Eingebunden in `index.html` VOR `app.js`.
- **Lizenz/Attribution:** `apps/strength/BODYMAP_LICENSE.md` (MIT + Quelle).
- **Render-Logik in `app.js`:** `bodySvg(view, label, cls, titleOf)` zeichnet
  Silhouette (`bm-base`) + einzeln einfärbbare Muskelflächen. `BM_ID_MAP` bildet
  die MuscleMap-IDs (ohne `_LEFT`/`_RIGHT`) auf unser Modell `{muscle, sub}` ab.
  `bodyFrontSvg` / `bodyBackSvg` unverändert im Aufruf-Kontrakt — `renderBodyMap`,
  `renderRegenMap`, `renderFocusBody` funktionieren ohne Änderung weiter.
- **Mapping:** CHEST→Brust, LATISSIMUS→Lat, TRAPEZIUS/RHOMBOID→Oberer Rücken,
  LOWER_BACK→Unterer Rücken, SHOULDER_FRONT/SIDE/REAR→vordere/seitliche/hintere
  Schulter, BICEPS→Bizeps, TRICEPS→Trizeps, FOREARM→Unterarm, CORE/OBLIQUE→Bauch,
  GLUTEUS→Gesäß, QUADRICEPS→Quadrizeps, HAMSTRINGS→Hamstring, CALVES→Waden,
  ADDUCTOR/ABDUCTOR→ignoriert.

### Bekannte Vereinfachung
MuscleMap hat nur EINE Brustfläche je Seite (keine Trennung obere/untere Brust).
Sie wird als Teilbereich „Obere Brust" gezeichnet; im Abschluss-Screen leuchtet
die Brust, sobald obere ODER untere Brust trainiert wurde (siehe `renderFocusBody`).

## Abgeschlossen
- `sw.js`-Cache auf `strength-v17` erhöht, `bodymap.js` in die Asset-Liste.
- CSS (`styles.css`) an die neue viewBox angepasst (`stroke-width`, Label-Größe).
- `npm run test:all` grün; SVG-Erzeugung per Screenshot visuell verifiziert
  (Volumen-Heatmap + Regeneration, Vorder-/Rückansicht korrekt eingefärbt).
