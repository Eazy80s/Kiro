# Körpergrafik — Quelle & Lizenz

Die anatomische Körpergrafik der Krafttraining-App (Datei `bodymap.js`,
Vorder- und Rückansicht mit einzeln einfärbbaren Muskelflächen) basiert auf
den Vektor-Pfaddaten des Projekts **MuscleMap**.

- **Quelle:** Jsplice/MuscleMap — <https://github.com/Jsplice/MuscleMap>
- **Lizenz:** MIT

## Was übernommen wurde

Ausschließlich die **getracten SVG-Muskel-Pfaddaten** der Ansichten
`male-front` und `male-back` aus `packages/assets/src/` des Quell-Repos.
Laut `ASSET_PROVENANCE.md` und `LICENSE` des Projekts steht **alles** im Repo
unter MIT — einschließlich der von Hand getracten Muskel-Pfaddaten.

**Nicht** übernommen wurden:

- der React/TypeScript-Code der Bibliothek,
- die KI-generierten „photoreal" Referenz-/Hintergrundfotos (laut Quelle nur
  für die Playground-Demo, nicht Teil der veröffentlichten Pakete).

## Bearbeitung

Die `.ts`-Objektliterale wurden geparst (Entfernen der TS-Typen, echtes
JS-Eval) und in ein schlankes JS-Datenobjekt überführt. Die Koordinaten sind
auf eine Nachkommastelle gerundet, um die Dateigröße zu reduzieren. Es wurden
keine Pfadformen inhaltlich verändert.

## MIT-Lizenztext (MuscleMap)

```
MIT License

Copyright (c) 2026 Jsplice / MuscleMap contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
