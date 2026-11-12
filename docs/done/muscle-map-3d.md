# Mapa mięśni / model 3D

Zrobione 12.11.2026 (faza 2D pominięta na życzenie właściciela: „dawaj ten model 3d od razu, pomiń 2d”). Specyfikacja: [`docs/research/3d-anatomy.md`](../research/3d-anatomy.md).

- [x] Dane: migracja `exercises.muscles_primary` (główne vs pomocnicze, ze źródeł seedów). Kopia tabel Turso w `backups/` (gitignored) skryptem `scripts/backup-data.ts` przed migracją.
- [x] `shared/muscleGroups.ts`: taksonomia 21 grup + mapowanie wartości `muscles` (wagi przy rozbiciu, „inne”).
- [x] API `GET /api/people/:id/analytics/muscles?from&to&metric&modalities`: serie robocze ważone (główne 1,0 / pomocnicze 0,5), kombinacje = seria dla każdego ćwiczenia w `sequence`, serie na czas jako ekwiwalent (`ceil(min/5)`, max 6), hold = 1, bez rozgrzewki. Mobility / cardio domyślnie wyłączone.
- [x] Faza 1 (2D) **pominięta**. Fallback przy braku WebGL to lista / legenda (te same dane), nie mapa SVG.
- [x] Linki do physio-pedia.com wpisane ręcznie (tylko URL, bez treści i bez automatycznego sprawdzania).
- [x] Ekran „Źródła i licencje” w Ustawieniach → Preferencje oraz podpis pod modelem.
- [x] Faza 2 (3D): R3F + drei leniwie na `/muscles` (nawigacja „Mięśnie”). Model: Écorché, CC BY-SA 4.0 (BodyParts3D 4.0 / MyoSuite CC BY 4.0 nie mają geometrii najszerszego grzbietu i prostego brzucha). Plik `public/models/muscles-ecorche-v2.glb` (~0,79 MB, skala 1,7 m), cache HTTP immutable + prosty service worker `/sw-models.js`. Obrót / pinch, stuknięcie grupy, przełącznik przód / tył, heatmapa Ember, legenda z liczbami i „najmniej trenowane”.
