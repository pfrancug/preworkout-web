# Czat: timeout i pusta odpowiedź

> Zrobione 11.11.2026. Logi produkcji (`dpl_XBNaRTxJo5eB6EUg3ygUbeJAJRRS`): `Vercel Runtime Timeout Error: Task timed out after 60 seconds` na `POST /api/people/owner/ai/chat` (pięć razy, gdy Piotr pisał z telefonu). Dymny test agenta trwał ~62 s.

- [x] `maxDuration` funkcji w Build Output (`.vc-config.json`) podniesiony z 60 s do 300 s (maksimum Hobby Fluid Compute). SSE wysyła komentarze keepalive co 15 s, żeby połączenie na telefonie nie wisiało bez danych.
- [x] Jeśli pętla narzędzi / reasoning skończy się bez tekstu, serwer robi jeszcze jedno generowanie z `toolChoice: 'none'` i nie oddaje pustej odpowiedzi, gdy da się ją odzyskać. Limit kroków czatu: 12 (xAI) / 8 (lokalnie). Czat używa `reasoningEffort: 'low'` (model nadal grok-4.7).
- [x] Klient: gdy strumień SSE się urwie albo milczy (brak `[DONE]`), pokazuje błąd `stream_interrupted` i przycisk „Spróbuj ponownie”, zamiast wisieć w nieskończoność albo zgłaszać „The model returned an empty response”. Częściowy tekst zostaje na ekranie.
