# MediaScope · MClipper

**[Open the live app](https://mclipper.luxxio.chatgpt.site/)** · **[Otvori aplikaciju](https://mclipper.luxxio.chatgpt.site/)**

Search recent Croatian media coverage from your browser. The hosted app is open to everyone. No account, API key or installation is required.

## Try it

1. Enter up to ten one- or two-word terms. Press Enter after each, paste a comma-separated list or choose an example. The app skips terms made up entirely of single letters or words on a short [list of common Croatian and English words](public/terms.mjs). Write initials without dots, as in `AI`. For example, `a, Zagreb, i, u Splitu` searches for `Zagreb` and `u Splitu`. It keeps each valid phrase intact.
2. Select the last 10 days, the last 30 days or the previous calendar month. Times use Europe/Zagreb. Today includes only records available by the search cutoff.
3. Choose **Search**. Each term has its own count. Select a term for its daily chart, channel breakdown and links. **Compare channels** puts the terms in separate columns.
4. Click a channel bar or pick a platform in **Mentions**. Open an original post or article. For supported posts, **Preview** loads the original platform’s player or post. The platform may require sign-in, remove a post or block previews.
5. Add a term and choose **Search** to keep the current cutoff and earlier results. **Refresh** starts a fresh search for the current terms. Changing the period or resuming an expired session also starts a fresh search.
6. **Export term CSV** downloads the selected term’s total, channels and daily series. Each term gets a separate file without posts, URLs or account information.

## Reading the results

The search index treats each term as a quoted phrase. Its coverage and treatment of spelling and punctuation affect matches. Each query contains one term. A record matching multiple terms counts once in each corresponding result, even if a word repeats. Different publications of the same story can count separately. A gap in coverage can look like an absence of mentions.

Public counts are rounded independently to the nearest five. Zero stays zero. Counts from one to four display as `<5` and leave a gap in the chart. If a whole period has fewer than five matches, the daily series is withheld. CSV uses `WITHHELD` for unqueried dates and `PENDING-DATA` for a failed request. The feed can change while a search runs.

Links are available for one term and channel at a time when at least five records match. Up to five pages of links are shown. Missing or unsupported URLs and duplicate links are skipped. Web labels come from the address. Some comment links lead to the parent discussion. Social posts remain on their source platforms. Opening a link or choosing a preview connects your browser to that site. A link can identify the account that posted it.

## Hrvatski

Odaberite **HR**. Upišite do deset pojmova od jedne ili dvije riječi. Pritisnite Enter nakon svakog pojma ili zalijepite popis odvojen zarezima. Odaberite zadnjih 10 ili 30 dana ili prošli kalendarski mjesec pa pritisnite **Pretraži**. Današnji dan obuhvaća razdoblje do trenutka pretrage prema zagrebačkom vremenu.

Aplikacija preskače pojmove koji se sastoje samo od pojedinačnih slova ili riječi s [popisa čestih hrvatskih i engleskih riječi](public/terms.mjs). Kratice poput `AI` upišite bez točaka. Ako upišete `a, Zagreb, i, u Splitu`, pretražit će samo `Zagreb` i `u Splitu`. Svaki valjani izraz ostaje cjelovit.

Uz svaki pojam prikazan je zaseban broj objava. Odaberite pojam za prikaz grafikona, vrsta medija i poveznica. Odaberite **Usporedi vrste medija** za prikaz pojmova u zasebnim stupcima. Ako objava sadrži više traženih pojmova, računa se jednom za svaki od njih. Kad dodate pojam i pritisnete **Pretraži**, za sve pojmove vrijedi isti trenutak presjeka podataka. Za novi presjek odaberite **Osvježi**. Promjenom razdoblja ili nakon isteka sesije pretraga počinje iznova.

Klikom na traku grafikona ili odabirom vrste medija u odjeljku **Objave** otvorit ćete popis poveznica. Za neke objave dostupan je i **Pregled**. Otvaranjem poveznice ili pregleda povezujete se s izvornom platformom. Za pristup može biti potrebna prijava. Poveznica može otkriti s kojeg je računa objava poslana.

Nulu prikazujemo kao 0, a od jedne do četiri objave kao `<5`. Veće brojeve zaokružujemo na najbliži višekratnik broja pet. Poveznice su dostupne kada za odabrani pojam i vrstu medija postoji najmanje pet rezultata. Svaki se broj zaokružuje zasebno. Ako je za cijelo razdoblje pronađeno između jedne i četiri objave, dnevni se podaci ne prikazuju. Za preuzimanje podataka samo za odabrani pojam odaberite **CSV za pojam**. U CSV-u `WITHHELD` označuje uskraćene dnevne podatke, a `PENDING-DATA` neuspjelo dohvaćanje.

## Development

Use Node.js 24. There are no runtime dependencies.

- Run `node --test test.mjs` for offline tests with synthetic data.
- For a local copy, provide `MEDIA_ENDPOINT` (the HTTPS mentions base ending in a slash), `MEDIA_TOKEN` (read access) and `MEDIA_EXCLUDE` (comma-separated names to omit) in server environment settings or an untracked local `.env`. Run `node server.mjs` and open [localhost](http://127.0.0.1:4783/). Press Ctrl+C to stop.
- Run `node build.mjs` to build the self-contained Worker at `dist/server/index.js`. Configure the server settings above plus a random 32-byte base64 `SESSION_KEY` as runtime secrets. Bind the SQLite-compatible D1 database as `DB` and apply the migration under `drizzle/`. An optional `MEDIA_GUIDES` setting supplies the collection diary in CSV format.
- Only a shared request budget is stored by the application database. The browser receives a short-lived HttpOnly session cookie and sealed search continuations. Search terms are sent to the upstream index. Rate limits can temporarily delay new searches.

Keep credentials, environment files, deployment metadata, captured content and exported results out of version control.
