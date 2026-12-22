# MClipper · Pretraga hrvatskih medija

**[Otvori aplikaciju](https://mclipper.luxxio.chatgpt.site/)**

Pretražite hrvatske portale, društvene mreže te radijske i televizijske emisije. Aplikacija je javno dostupna u pregledniku. Za pretragu vam ne trebaju korisnički račun, ključ za API ni instalacija.

## Kako pretraživati

1. Upišite do deset pojmova od jedne ili dvije riječi. Pritisnite Enter nakon svakog pojma, zalijepite popis odvojen zarezima ili odaberite primjer.
2. Odaberite razdoblje i pritisnite **Pretraži**. Dostupni su današnji dan, zadnjih 5, 10 ili 30 dana, zadnja 3 mjeseca i prošli kalendarski mjesec. Početni je odabir 10 dana.
3. Odaberite pojam za prikaz broja objava po danima i vrstama medija te poveznica na izvorne objave. Odaberite **Usporedi vrste medija** za prikaz pojmova u zasebnim stupcima.
4. Kliknite na traku grafikona ili odaberite vrstu medija u odjeljku **Objave**. Otvorite izvornu objavu ili odaberite **Pregled** ako je dostupan.
5. Kad dodate pojam i pritisnete **Pretraži**, raniji rezultati ostaju vidljivi. Za sve pojmove vrijedi isti trenutak presjeka podataka. Za novi presjek odaberite **Osvježi**. Promjenom razdoblja ili nakon isteka sesije pretraga počinje iznova.
6. Odaberite **CSV za pojam** za preuzimanje ukupnog broja objava i podataka po vrstama medija i danima. Svaka datoteka sadrži podatke za jedan pojam. Tekstovi, poveznice i podaci o korisničkim računima nisu uključeni.

Aplikacija preskače pojmove koji se sastoje samo od pojedinačnih slova ili riječi s [popisa čestih hrvatskih i engleskih riječi](public/terms.mjs). Kratice poput `AI` upišite bez točaka. Ako upišete `a, Zagreb, i, u Splitu`, aplikacija će pretražiti samo `Zagreb` i `u Splitu`. Svaki valjani izraz ostaje cjelovit.

## Razdoblja pretrage

Dan počinje u ponoć prema zagrebačkom vremenu. **Danas (1 dan)** obuhvaća vrijeme od ponoći do trenutka pretrage. U zadnjih 5, 10 ili 30 dana ubraja se i današnji dan.

**Zadnja 3 mjeseca** računaju se prema kalendaru. Primjerice, ako pretražujete 22. prosinca, razdoblje počinje 23. rujna i uključuje 22. prosinca do trenutka pretrage. Ako u početnom mjesecu nema odgovarajućeg datuma, razdoblje počinje prvog dana idućeg mjeseca. **Prošli mjesec** obuhvaća cijeli prethodni kalendarski mjesec.

Dok se dnevni podaci učitavaju, možete pregledati ukupan broj objava i dostupne poveznice. Za razdoblje od tri mjeseca prvo se učitavaju podaci za najnovije dane. Tablica i CSV dostupni su nakon završetka učitavanja dnevnih podataka.

## Kako čitati rezultate

Svaki se pojam pretražuje zasebno kao izraz u navodnicima. Objavu brojimo jednom za svaki traženi pojam koji sadrži, čak i kad se pojam ponavlja. Različite objave iste vijesti mogu se brojiti zasebno. Na rezultate utječu obuhvat izvora i način na koji sustav obrađuje pravopis i interpunkciju. Pojedine objave mogu nedostajati ili stići naknadno.

Nulu prikazujemo kao 0, a od jedne do četiri objave kao `<5`. Veće brojeve zaokružujemo zasebno na najbliži višekratnik broja pet. Dani s jednom do četiri objave ostavljaju prazninu na grafikonu. Ako je za cijelo razdoblje pronađeno od jedne do četiri objave, dnevni se podaci ne prikazuju i u CSV-u uz svaki dan piše `SKRIVENO`. Oznaka `NEDOSTUPNO` znači da dohvaćanje podataka nije uspjelo. Vrijeme presjeka i granice razdoblja u datoteci su zapisani u UTC-u. Datumi objava slijede zagrebačko vrijeme.

Za prikaz poveznica potrebno je najmanje pet rezultata za odabrani pojam i vrstu medija. Poveznice prikazujemo samo za podržane izvore koji imaju dostupnu mrežnu adresu. Prikazuje se do pet stranica poveznica. Preskačemo zapise bez podržane poveznice i ponovljene poveznice. Oznake članaka nastaju iz mrežnih adresa. Poveznica na komentar može voditi na cijelu raspravu.

Otvaranjem poveznice ili pregleda povezujete se s izvornom platformom. Platforma može tražiti prijavu, ukloniti objavu ili onemogućiti pregled. Poveznica može otkriti s kojeg je računa objava poslana.

## Lokalno pokretanje i objava

Za pokretanje je dovoljan Node.js 24.

- Naredba `node --test test.mjs` provjerava aplikaciju na umjetnim podacima bez pristupa mreži.
- Za lokalno pokretanje postavite `MEDIA_ENDPOINT` (osnovna HTTPS adresa za dohvat objava sa završnom kosom crtom), `MEDIA_TOKEN` (pristup za čitanje) i `MEDIA_EXCLUDE` (nazivi koje treba izostaviti, odvojeni zarezima) kao varijable okruženja na poslužitelju ili u lokalnoj datoteci `.env` izvan Gita. Pokrenite `node server.mjs` i otvorite [lokalnu aplikaciju](http://127.0.0.1:4783/). Za prekid pritisnite Ctrl+C.
- Naredba `node build.mjs` priprema Cloudflare Worker u datoteci `dist/server/index.js`. Na poslužitelju postavite navedene tajne i `SESSION_KEY`, nasumičan ključ od 32 bajta kodiran u formatu Base64. Povežite bazu D1 pod nazivom `DB` i primijenite migraciju iz mape `drizzle/`. Po želji u `MEDIA_GUIDES` dodajte dnevnik promjena u prikupljanju podataka u obliku CSV-a.
- Baza aplikacije čuva samo podatke za zajedničko ograničenje broja zahtjeva. Preglednik prima kratkotrajni kolačić sesije s oznakom HttpOnly i zaštićene oznake za nastavak pretrage. Prihvaćeni pojmovi šalju se servisu za pretraživanje. Ograničenja broja zahtjeva mogu privremeno usporiti pretragu.

Tajne, lokalne postavke, podatke o poslužitelju, dohvaćeni sadržaj i izvezene rezultate držite izvan repozitorija.
