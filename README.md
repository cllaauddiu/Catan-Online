# Hexterra

Joc de strategie online pentru **3–4 jucători** (sau **5–6** cu extensia): colonizezi o insulă hexagonală, colectezi
lemn, cărămidă, oi, grâu și minereu, faci comerț și construiești drumuri, așezări și orașe.
Primul care ajunge la **10 puncte de victorie** câștigă.

Tabla este 3D (cer, apă cu reflexii, relief, umbre), se rotește cu mouse-ul
(click stânga + trage), se mărește cu rotița și se deplasează cu click dreapta.

## Pornire (pe calculatorul tău)

1. Ai nevoie de [Node.js](https://nodejs.org) (versiunea LTS). E deja instalat pe acest calculator.
2. Dublu-click pe **`start.bat`**. Se deschide browserul la `http://localhost:3000`.
3. Scrie-ți numele → alege **Joc de bază** (3–4 jucători) sau **Extensie 5–6** → **Creează o cameră nouă** → trimite linkul prietenilor.
   Gazda poate schimba tipul și din cameră, înainte de start.
4. Când sunteți destui (3–4 la jocul de bază, 5–6 la extensie), gazda apasă **Începe jocul**.

**Extensia 5–6:** tablă de 30 de terenuri (2 deșerturi), 11 porturi, bancă de 24 din fiecare resursă,
34 de cărți de dezvoltare și culorile verde și maro. După fiecare tură urmează **faza specială de construcție** pentru **al treilea jucător la rând**
după cel care a terminat tura: poate construi sau cumpăra cărți (fără comerț, fără cărți jucate);
dacă nu-și permite nimic, faza e sărită automat.

Poți testa singur deschizând mai multe tab-uri: fiecare tab este un jucător separat.

**Sunete:** efecte discrete pentru zaruri, piese plasate, cărți primite, schimburi, hoț și „e rândul tău”.
Se opresc/pornesc din butonul 🔊 (lângă „Reguli” sau în lobby) ori cu tasta **M**.

**Ține apăsat pentru confirmare:** acceptarea/refuzarea unei oferte de schimb (și „Fă schimbul”/✕ pentru
jucătorul activ) se confirmă ținând butonul apăsat ~1 secundă, ca să nu se apese din greșeală.

**Apa și cerul:** în cameră, gazda poate alege între *Clasic*, *Lagună*, *Furtună* și *Apus*.

## Joc online cu prietenii

Serverul rulează pe calculatorul tău, iar prietenii au nevoie de o adresă prin care să ajungă la el.

### Varianta A: aceeași rețea Wi‑Fi
La pornire, fereastra serverului afișează o adresă de forma `http://192.168.x.x:3000`.
Prietenii din aceeași rețea o deschid direct. (La prima pornire, Windows poate cere permisiunea
în Firewall: alege „Permite”.)

### Varianta B: prin internet (recomandat, gratuit, fără cont)
1. O singură dată, în PowerShell: `winget install -e --id Cloudflare.cloudflared`
2. Dublu-click pe **`online.bat`**.
3. Apare un link `https://….trycloudflare.com`: deschide-l tu și trimite-l prietenilor.

Linkul se schimbă la fiecare pornire și funcționează cât timp fereastra rămâne deschisă.

### Varianta C: găzduire permanentă
Proiectul poate fi urcat pe orice serviciu care rulează Node.js (de ex. Render, Railway, Fly.io):
comanda de pornire este `npm start`, iar portul se citește din variabila `PORT`.

## Reguli implementate (jocul de bază, fără extensii)

- **Tabla:** 19 terenuri (4 pădure, 4 pășune, 4 câmpuri, 3 dealuri, 3 munți, 1 deșert),
  18 jetoane cu numere 2–12 (6 și 8 niciodată vecine), 9 porturi (4 × 3:1, 5 × 2:1).
- **Ordinea:** fiecare aruncă zarurile, cel mai mare începe (egalitățile se rejoacă).
- **Plasarea inițială** în „șarpe” (1‑2‑3‑4‑4‑3‑2‑1); a doua așezare aduce resursele terenurilor vecine.
- **Regula distanței**, drumuri conectate, drumurile nu trec prin așezările altora.
- **Producție:** 1 resursă per așezare, 2 per oraș. Banca are 19 cărți din fiecare resursă;
  dacă nu ajunge pentru toți, nimeni nu primește (excepție: un singur beneficiar ia ce a rămas).
- **7:** cine are peste 7 cărți aruncă jumătate (rotunjit în jos); hoțul se mută pe alt teren
  și se fură o carte aleatorie de la un vecin al terenului.
- **Comerț:** doar jucătorul activ, după zaruri; oferte, contraoferte, fără cadouri și fără schimburi
  de tipul „aceeași resursă pe ea însăși”. Comerț maritim 4:1 / 3:1 / 2:1.
- **Piese:** 15 drumuri, 5 așezări, 4 orașe per jucător (orașul eliberează așezarea).
- **Cărți de dezvoltare (25):** 14 Cavaleri, 5 Puncte de victorie, 2 Construcție de drumuri,
  2 Anul belșugului, 2 Monopol. Maximum una jucată pe tură, oricând în tura ta (și înainte de zaruri),
  dar nu în tura în care a fost cumpărată. Punctele de victorie rămân ascunse.
- **Cel mai lung drum** (minimum 5, +2 PV) și **Cea mai mare armată** (minimum 3 cavaleri, +2 PV):
  se preiau doar depășind deținătorul; drumurile pot fi întrerupte de așezările adversarilor.
- **Victorie:** 10 PV în propria tură.

Logica jocului rulează pe server, deci nimeni nu poate trișa din browser și nimeni nu vede
cărțile celorlalți. Dacă cineva pierde conexiunea, redeschide linkul și reintră pe același loc.

## Structura

```
server.js          server HTTP + WebSocket, camere de joc
server/game.js     motorul de reguli (autoritar)
shared/board.js    geometria tablei (folosită și în browser)
shared/rules.js    validarea plasărilor, drumul cel mai lung, porturi
public/            interfața: scena 3D (Three.js), HUD, texturi procedurale
```

