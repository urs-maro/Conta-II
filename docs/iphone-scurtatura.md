# Contabil Primar pe iPhone – scurtătură (Shortcuts / Comenzi rapide)

Scurtătura face pe iPhone ce face aplicația de Android:

1. citește textul de pe bon sau factură (poză nouă, poză din galerie sau PDF);
2. îl trimite la scriptul din Google Sheets, care propune data, documentul, partenerul, suma, categoria și dacă e plătit cu cardul;
3. te lasă să verifici și să corectezi;
4. trimite înregistrarea în Registru (inclusiv aportul titularului, dacă ai plătit din banii tăi).

**Condiție:** în Apps Script trebuie să fie `Code.gs` versiunea **v11-iphone** sau mai nouă (linkul `/exec` arată `"version":"v11-iphone"`).

Ai nevoie de **linkul `/exec`** al scriptului (același ca în aplicația de Android, la ⚙️ Setări).

---

## Construirea scurtăturii (o singură dată, ~15 minute)

Deschide aplicația **Shortcuts** (în română: **Comenzi rapide**) → **+** (dreapta sus) → numește-o **Contabil Primar**.
Adaugi acțiunile de mai jos în ordine, căutându-le în bara **Caută acțiuni** de jos. Numele sunt în engleză, cu româna în paranteză, pentru că depind de limba telefonului.

### Pasul 1 – textul documentului

1. **Choose from Menu** (Alege din meniu) – text: `Ce scanezi?`, opțiuni:
   - `Poză nouă`
   - `Din galerie`
   - `PDF (factură)`
2. Sub **Poză nouă**:
   - **Take Photo** (Fă o poză);
   - **Extract Text from Image** (Extrage textul din imagine);
   - **Set Variable** (Setează variabila) → nume `Text`.
3. Sub **Din galerie**:
   - **Select Photos** (Selectează poze);
   - **Extract Text from Image**;
   - **Set Variable** → `Text`.
4. Sub **PDF (factură)**:
   - **Select File** (Selectează fișier);
   - **Get Text from PDF** (Obține textul din PDF);
   - **Set Variable** → `Text`.

> Dacă pe iPhone-ul tău există acțiunea **Scan Document** (Scanează document), o poți folosi în loc de **Take Photo**: face și decuparea automată.

### Pasul 2 – scriptul citește documentul

5. **Dictionary** (Dicționar) cu două rânduri de tip **Text**:
   - `mode` = `citeste`
   - `text` = variabila **Text**
6. **Get Contents of URL** (Obține conținutul URL-ului):
   - URL: linkul tău `/exec`
   - apasă săgeata → **Method: POST** → **Request Body: JSON** → alege **Dictionary** de la pasul 5 (sau adaugă aceleași două câmpuri).
7. **Get Dictionary from Input** (Obține dicționarul din intrare). Rezultatul îl numim `Propunere` (**Set Variable** → `Propunere`).
8. **Get Dictionary Value** (Obține valoarea din dicționar) → cheia `ok` din `Propunere`.
9. **If** (Dacă) – *Dictionary Value* **is** `false` (sau „nu este” `true`):
   - **Get Dictionary Value** → cheia `error` din `Propunere`;
   - **Show Alert** (Afișează alertă) cu valoarea obținută;
   - **Stop This Shortcut** (Oprește scurtătura).
   - **End If**.

### Pasul 3 – verifici și corectezi

Pentru fiecare câmp: **Get Dictionary Value** (cheia din `Propunere`) → **Ask for Input** (Solicită intrare), tip **Text**, cu **Default Answer** = valoarea obținută → **Set Variable**.

| Cheia | Întrebarea | Variabila |
|---|---|---|
| `data` | `Data (zz.ll.aaaa)` | `Data` |
| `document` | `Document (tip / nr.)` | `Document` |
| `partener` | `Partener / explicație` | `Partener` |
| `suma` | `Sumă (lei)` | `Suma` |

10. **Get Dictionary Value** → cheia `categorii` din `Propunere` → **Choose from List** (Alege din listă), prompt `Categorie` → **Set Variable** → `Categorie`.
    Propunerea scriptului e în cheia `categorie`; dacă vrei s-o vezi, pune înainte un **Show Notification** cu ea.
11. **Choose from Menu** – `Plată sau încasare?`, opțiuni `Plată`, `Încasare`. Sub fiecare: **Text** cu același cuvânt → **Set Variable** → `Tip`.
12. **Choose from Menu** – `Cum s-a plătit?`, opțiuni:
    - `Card firmă`
    - `Cash firmă`
    - `Banii mei personali`

    Sub fiecare: **Text** cu același text → **Set Variable** → `Metoda`.
    *Banii mei personali* = card personal sau cash personal: scriptul adaugă automat și rândul „Aport titular”.

### Pasul 4 – trimiterea în Registru

13. **Dictionary** cu rândurile (toate de tip **Text**):

    | Cheie | Valoare |
    |---|---|
    | `mode` | `salveaza` |
    | `cif` | `55557417` |
    | `data` | variabila **Data** |
    | `document` | variabila **Document** |
    | `partener` | variabila **Partener** |
    | `categorie` | variabila **Categorie** |
    | `suma` | variabila **Suma** |
    | `tip` | variabila **Tip** |
    | `metoda` | variabila **Metoda** |

14. **Get Contents of URL** – același link `/exec`, **POST**, **Request Body: JSON** cu dicționarul de la pasul 13.
15. **Get Dictionary from Input** → **Get Dictionary Value** cheia `ok`.
16. **If** `ok` **is** `true`:
    - **Get Dictionary Value** cheia `row` (din rezultatul de la pasul 15) → **Show Notification** (Afișează notificarea): `Adăugat în Registru, rândul ` + valoarea.
    - **Otherwise** (Altfel): **Get Dictionary Value** cheia `error` → **Show Alert**.
    - **End If**.

17. Gata. Pentru buton pe ecranul principal: ține apăsat pe scurtătură → **Share** (Partajează) → **Add to Home Screen** (Adaugă pe ecranul principal).

---

## Reguli (aceleași ca pe Android)

- Se trimite **doar** dacă pe document apare CUI-ul **55557417**.
- **O singură înregistrare** pe cumpărătură: dacă ai factura din SPV, nu mai scana și bonul.
- **Data** se scrie `zz.ll.aaaa`, **suma** cu virgulă (`494,12`).
- Cardul firmei → *Card firmă*; banii tăi (card personal sau cash) → *Banii mei personali*.

## Copie de rezervă

După ce merge: în Shortcuts, ține apăsat pe scurtătură → **Share** → **Copy iCloud Link**, și pune linkul aici:

- Link iCloud: _(de completat)_

Scurtătura se sincronizează singură prin iCloud pe orice iPhone cu același Apple ID (Settings → [numele tău] → iCloud → Shortcuts).

## Ce trimite scurtătura (pentru depanare)

```json
{"mode":"citeste","text":"…textul de pe bon…"}
→ {"ok":true,"data":"16.12.2026","document":"Factura 111040301008516",
   "partener":"OMV Petrom Marketing SRL - Motorina standard","categorie":"Combustibil",
   "suma":"494,12","tip":"Plată","metoda":"Card firmă","categorii":[…],"version":"v11-iphone"}

{"mode":"salveaza","cif":"55557417","data":"16.12.2026","document":"…","partener":"…",
 "categorie":"Combustibil","suma":"494,12","tip":"Plată","metoda":"Card firmă"}
→ {"ok":true,"row":26,"version":"v11-iphone"}
```
