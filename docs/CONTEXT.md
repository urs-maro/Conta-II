# Contabil Primar – context de proiect

> Rezumat tehnic pentru continuarea lucrului cu un alt asistent. Stare la 17.12.2026.
> Utilizatorul comunică în **română**, preferă explicații simple, fără jargon.

## 1. Obiectivul final

Evidență contabilă simplă și cât mai automată pentru o **întreprindere individuală (II)**:

- **Firma:** CREȚU I.P. IONUȚ ÎNTREPRINDERE INDIVIDUALĂ, CUI **55557417**, CAEN 6220 (consultanță IT), jud. Argeș.
- **Regim:** sistem real, **neplătitoare de TVA**, activitate începută în **septembrie 2026**.
- **Titularul** e și **angajat part-time** în altă parte (1.200 lei net/lună; normă întreagă până la 30.10.2026), deci e asigurat CASS prin salariu.
- **Mașina personală** e dată firmei prin **contract de comodat** și e folosită și personal, deci cheltuielile auto se deduc 50%.
- **Facturare:** prin **Oblio**, sincronizat cu banca BCR.

Fluxul dorit:
1. Bon sau factură → aplicație Android → scanare + OCR → rând în **Registrul de încasări și plăți** (Google Sheets), în ordine cronologică.
2. Încasările facturilor emise vin automat din Oblio.
3. Lunar: PDF cu registrul (Drive + email), sumă de pus deoparte pentru taxe, obligații fiscale.
4. Estimare taxe (CAS, CASS, impozit), registru-inventar, reconciliere cu extrasele bancare.

## 2. Arhitectura

```
Telefon (Android, Kotlin)                      Google Sheets „Registru_Incasari_Plati”
──────────────────────────                     ────────────────────────────────────────
ML Kit Document Scanner (decupare)             Apps Script (Code.gs, web app /exec)
ML Kit Text Recognition (OCR + poziții)   ──►   ├─ doPost: verifică CUI, adaugă rânduri, sortează
ReceiptParser → dată, document, partener,      ├─ PDF lunar → Drive + email (declanșator lunar)
  sumă, categorie, bancă/numerar               ├─ Sincronizare Oblio (declanșator zilnic 6–7)
Ecran de verificare → POST JSON                └─ meniu „Contabil Primar” în foaie
                                                Tab-uri calculate din „Registru”
Oblio API (citire) ───────────────────────────►  încasări → Registru; neîncasate → tab separat
```

### 2.1 Repository

- **GitHub:** `urs-maro/Conta-II` (**public**, fostul `agents-in-sdlc`, redenumit). `main` conține **doar aplicația**: workshopul vechi a fost șters prin PR #5, unit pe 16.12.2026.
- **Structura:**
  - `app/`: aplicația Android, pachet `ro.cretu.bonscanner`
    - `MainActivity.kt`: UI, scanare, OCR, trimitere, Setări, Actualizare, Despre
    - `ReceiptParser.kt`: reconstruirea rândurilor după poziție + extragerea câmpurilor
    - `SheetsClient.kt`: POST/GET către Apps Script (urmează redirecționările Google)
    - `UpdateChecker.kt`: verifică release-ul de pe GitHub
    - `app/contabil-primar.keystore`: cheie de semnare fixă (parola în `app/build.gradle.kts`)
    - `src/test/…`: teste unitare (bon Petrom real, categorii, versiuni)
  - `apps-script/Code.gs`: tot codul din Google Sheets (copie; codul activ e în Apps Script)
  - `.github/workflows/build.yml`: la fiecare push: teste → compilare → release
  - `README.md`: arhitectură, lecții, instalare
- **Release / APK:** tag `contabil-primar`, titlu „Contabil Primar vX.Y”; fișiere `ContabilPrimar.apk` și `ContabilPrimar-vX.Y.apk`.
  - Link fix: `https://github.com/urs-maro/Conta-II/releases/download/contabil-primar/ContabilPrimar.apk`
  - Adresele vechi `agents-in-sdlc` se redirecționează automat (301).
- **Versiune aplicație:** **1.7** (`versionCode 8`). Versiunea se schimbă în `app/build.gradle.kts`; butonul „Actualizare” o detectează din titlul release-ului.
- **CI:** Maven Central dă uneori 429 (rate limit). Soluția e *Re-run failed jobs*, nu e problemă de cod.

### 2.2 Aplicația Android (v1.7)

- **Nume:** „Contabil Primar”. Iconiță: bon fiscal cu bifă verde, fundal petrol. Ecranul „Despre” are sigla **CRIO Software**, „© 2026 CRIO Software”.
- **Antet:** rândul 1 = pictograma + titlul; rândul 2 = **⚙️ Setări · Actualizare · Despre**.
- **Setări:** linkul `/exec` al scriptului (validare `https://script.google.com/.../exec`), butonul „Verifică” (citește `version` prin GET), confirmare la schimbare. Linkul se salvează în SharedPreferences.
- **Trimite** doar dacă textul conține CUI-ul 55557417 (toleranță OCR: S→5, I/L→1, spații/puncte).
- **Bifa „Plătit din banii mei personali”:** forțează Numerar și trimite `aport: true`. Scriptul adaugă atunci și rândul „Aport titular”.
- **Categoria e ghicită automat:** combustibil → „Combustibil”; service/RCA/ITP/rovinietă/parcare → „Auto…”; cuvintele scurte doar ca întreg (lecție: „RCA” apare în „MASTERCARD”).
- **Buton „Actualizare”:** devine verde când există o versiune nouă și deschide linkul APK.

**Payload POST către `/exec`:**
```json
{"cif":"55557417","date":"2026-12-16","document":"…","partner":"…","category":"…",
 "amount":494.12,"column":"F|G|H|I","aport":false}
```
- `F` = Încasări Bancă, `G` = Încasări Numerar, `H` = Plăți Bancă, `I` = Plăți Numerar.
- Răspuns: `{"ok":true,"row":N,"aportRow":M?,"version":"…"}`. `GET /exec` → `{"ok":true,"version":"…"}`.

### 2.3 Google Sheets

- **ID:** `1zxDb4eON31S9p8ohgLTGjxDX4AWQoPpTI6ZDuCQGQ-0`
- **Locale:** `ro_RO` (în formule `;`, zecimale cu virgulă). **Fus orar:** `Europe/Bucharest`.

| Tab | sheetId | Rol |
|---|---|---|
| Dashboard | 2000 | carduri: Sold, Încasări lună, Rezultat net, De încasat (Oblio); tabel pe luni (rânduri 16–29) |
| Sumar lunar | 1460003126 | sumar pe luni, an în B3 (intervale `$11:$500`) |
| Registru | 1884412925 | **sursa unică de adevăr** |
| Tipărire registru | 777001 | registrul oficial al lunii (tipar economic, alb-negru) |
| Facturi neîncasate | 777002 | rescris de sincronizarea Oblio |
| Taxe | 777003 | estimare taxe + calendar fiscal |
| Registru inventar | 777004 | inventar anual, automat din categoria „Echipamente” |

**Registru (layout fix):**
- rândurile 1–3: antet firmă; J7/K7 = sold inițial bancă/numerar (0); rândul 8 = SUBTOTAL; rândul 9 = grupuri; rândul 10 = capul de tabel; **datele încep la rândul 11**;
- A = Nr. `=IF(Bn="";"";ROW()-10)`; B = data (**număr serial de zi**, format `dd.mm.yyyy`); C = document; D = partener/explicație; E = categorie (validare listă); F–I = sume; J/K/L = solduri cumulate prin formule.

**Categorii (validarea din E):** Încasare servicii IT · Taxe și impozite · Contabilitate · Comisioane bancare · Abonamente software · Echipamente · Utilități · Combustibil · Auto (întreținere, asigurări, taxe) · **Aport / retragere titular** · Altele.

**Tipărire registru:**
- B6 = luna, D6 = anul, H4 = „Întocmit de” (Crețu Ionuț);
- B9 = o singură formulă LET/FILTER/VSTACK care generează tabelul, totalurile (TOTAL LUNĂ / Report / TOTAL DE LA ÎNCEPUTUL ANULUI) și semnătura. **Celulele de sub B9 nu se editează de mână** (dau #REF);
- font **Open Sans** (Calibri strică diacriticele în PDF);
- liniile tabelului le pune scriptul la generarea PDF-ului (`liniiTabelPrint_`).

**Taxe (celulele galbene sunt editabile):**
- B4/B5 = anul/luna curentă (implicit TODAY); B6 = luna începerii (9); B7 = salariul minim (4.325);
- cotele 10% / 25% / 10%; CASS min 6 / max 72 salarii minime; praguri CAS 12/24; B14 = CAS+CASS deductibile (1); B15 = are salariu (1); B22 = procent auto (50%);
- B29 = „Ai pus deja deoparte” (**3.800**); B30 = „DE PUS DEOPARTE ACUM”; B31 = plafon TVA (395.000); A33+ = obligațiile lunii următoare din calendarul A52+.

**Registru inventar:**
- B6 = data inventarului (31.12); H5 = „Mod tipărire” (checkbox); H7 = prag mijloc fix **5.000** (OUG 8/2026, „mai mare decât”);
- lista din A10 vine automat din Registru (categoria „Echipamente”) + „Alte elemente” manuale (rândurile 121–150) − „Scoase din uz” (rândurile 156–190).

### 2.4 Apps Script (`Code.gs`, versiune **v10-linii**)

- **Script Properties:**
  - `OBLIO_EMAIL`, `OBLIO_SECRET` (**cheia nu apare niciodată în cod sau în chat**);
  - opțional `OBLIO_START` (implicit 1 ianuarie a **anului trecut**) și `PDF_ZI` (implicit 10);
  - `OBLIO_IMPORTATE` = chei de deduplicare a încasărilor.
- **Funcții principale:**
  - `doPost` / `doGet`;
  - `adaugaRanduri`: scrie la final, apoi **sortează în JS** după dată; în aceeași zi: încasări numerar → încasări bancă → plăți; formulele rămân pe loc;
  - `fx()`: adaptează separatorul `,` → `;` după locale;
  - `serialZi`;
  - `genereazaPdf(luna, an, trimite)`: export A4, `gridlines=false`, Drive „Contabil Primar / Registru <an>”, email cu rezumatul de taxe;
  - `genereazaPdfLunaTrecuta`, `genereazaPdfManual`, `genereazaPdfAn` (toate lunile, un singur email);
  - `liniiTabelPrint_`, `rezumatTaxe_`;
  - `sincronizeazaOblio`, `oblioToken_`, `oblioGet_`, `oblioFacturi_`, `scrieNeincasate_` (cu jurnal `console.log`);
  - `instaleazaPdfLunar`, `instaleazaOblio`, `onOpen` (meniul).
- **Declanșatori:** `genereazaPdfLunaTrecuta`, lunar pe **10**, ora 7; `sincronizeazaOblio`, zilnic între 6 și 7.
- **Oblio API**, verificat empiric:
  - `POST /api/authorize/token` `{client_id, client_secret}`;
  - `GET /api/docs/invoice/list?cif&issuedAfter&limitPerPage&offset` (are câmpul `collected`);
  - `GET /api/docs/invoice?cif&seriesName&number`, cu `collects[]` (`type`, `value`, `issueDate`).
  - **Facturile primite NU sunt disponibile prin API** (testat, toate endpoint-urile probabile → „Action not found” sau 404).
- **Deploy după fiecare modificare:** se lipește codul → **Deploy → Manage deployments → ✏️ → New version** (linkul `/exec` rămâne același). Implementarea activă se numește „Contabil Primar”.

## 3. Decizii luate

- **Registrul e pe bază de numerar (cash):** se înregistrează **plata / încasarea, la data ei**, nu factura. Venitul contează când e încasat.
- **Suma întreagă în Registru:** limitarea la 50% pentru auto se aplică **doar** în tab-ul „Taxe”.
- **Banii personali:** cheltuiala plătită din bani personali = **Plăți – Numerar** + rând **„Aport titular”** (Încasări – Numerar) în aceeași zi. Transferurile din contul personal în contul firmei = **Aport titular, Încasări – Bancă**. Aporturile și retragerile **nu sunt venit sau cheltuială**: sunt excluse din Taxe, Dashboard (încasări, rezultat net) și Sumar lunar, dar rămân în solduri și în registrul tipărit.
- **e-Factura din SPV** e documentul oficial. **O singură înregistrare** pe cumpărătură: nu se scanează și bonul, și factura.
- **Facturile primite** (furnizori) se adaugă manual sau prin aplicație (import PDF). Cele **emise** vin din Oblio.
- **Locale ro_RO;** scriptul scrie formulele cu `;` prin `fx()`. Datele intră ca serial, nu ca `Date` JS (altfel fusul orar le mută cu o zi).
- **Nu se inserează rânduri deasupra rândului 11:** formulele altor tab-uri își mută intervalul. Se adaugă la final și se sortează.
- **PDF lunar pe 10** (nu pe 1), ca să existe extrasul. Tipar economic: alb, linii subțiri; color doar pe ecran.
- **Registrul-inventar** e automat din „Echipamente”; mașina în comodat **nu** intră.
- **Repository public** (ca butonul de actualizare să meargă). În GitHub **nu există date financiare**.
- **Cheia de semnare** e în repository, ca actualizările să se instaleze peste versiunea existentă.

## 4. Context fiscal (estimări; tot ce e marcat DE VERIFICAT se confirmă cu contabilul)

- Impozit 10% × (net − CAS − CASS); CASS 10% din venitul net real (salariat, deci fără baza minimă de 6 SM); CAS 25%, pe trepte: 0 sub 12 SM, 12 SM între 12 și 24 SM, 24 SM peste. SM = 4.325 lei.
- Combustibil + Auto: 50% deductibil. „Taxe și impozite” nu e deductibilă. Comisioanele bancare și abonamentele sunt deductibile integral.
- Prag mijloc fix 5.000 lei; plafon scutire TVA 395.000 lei (de verificat).
- **2026:** venit 15.494,99 lei (factura CRIO 0001, Greiner Assistec SRL, încasată 02.12.2026); cheltuieli deductibile ≈ 1.426,08; net ≈ 14.069; taxe ≈ **2.673 lei** (normal) / ≈ 3.720 (cu baza minimă CASS). **Pus deoparte: 3.800 lei.** Termen: 25.05.2027 (D212).
- **2027:** ≈ 2.500–2.700 €/lună, deci CAS pe 24 SM (≈ 25.950 lei/an). Regula: **o treime** din fiecare încasare, ≈ 4.600–4.700 lei/lună. Utilizatorul întreabă la fiecare încasare cât să pună deoparte; calculul se face pe totalul anului.
- **YouTube (persoană fizică):** ~2 × 430 lei de la Google Ireland, **nu intră în Registrul II**. Se declară separat în D212 (probabil drepturi de proprietate intelectuală, cu 40% forfetar). Estimare ≈ 100 lei; recomandat +150 lei deoparte.
- **Abonamentele din UE** (Irlanda) pe firmă cer cod special TVA art. 317 + D301 + 21% TVA nerecuperabil. Recomandare: abonamentele mici, personal.
- **Factura Dosario** (399 lei, înființare, 17.08.2026, pe CNP, dinainte de II): **nu e în Registru**; decide contabilul.

## 5. Starea actuală a Registrului (16 rânduri, 2026)

- **Septembrie:** aport 248,03 (N) + certSIGN 248,03 (plată N).
- **Octombrie:** aport 30,25 (N) + Registrul unic de control 30,25 (plată N).
- **Noiembrie (reconciliat cu extrasul BCR):** aporturi bancă 458 + 50 + 450 + 450; comisioane BCR 20 + 15; Petrom 456,91 / 452,41 / 447,43. **Sold 30.11 = 16,25 lei = extrasul.**
- **Decembrie:** încasare CRIO 0001 15.494,99 (bancă); Oblio OBM 81705 187,36; Petrom 16.12 494,12 (factura 111040301008516, bon 00192). Sold bancă **14.829,76** (nereconciliat încă).
- Extrasele pe septembrie și octombrie: fără tranzacții.

## 6. Reguli de lucru (de respectat)

1. **Spune abordarea înainte** de o schimbare mare și așteaptă confirmarea.
2. **Pași mici + verificare pe date reale** (citește foaia, exportă PDF-ul, citește logurile CI). Raportează exact ce a mers și ce nu.
3. **Nu ghici fapte fiscale:** marchează „DE VERIFICAT” și pune întrebarea în documentul pentru contabil.
4. **Nu șterge și nu suprascrie date fără confirmare;** nu dubla înregistrările (verifică Registrul înainte de a adăuga).
5. **La fiecare factură sau bon:** citește documentul, verifică clientul (CUI 55557417), întreabă **cum a fost plătit** (cardul firmei = Bancă; personal = Numerar + Aport), apoi adaugă.
6. **Formulele scrise prin API:** cu `;`. Datele ca serial; sumele cu format `#,##0.00`; ordinea în aceeași zi: încasări înaintea plăților.
7. **Fără secrete în cod sau în chat;** fără CNP în tabel.
8. **După orice modificare a `Code.gs`:** utilizatorul îl lipește și face **New version**. Verificare: `/exec` → `version`.
9. **Commit-uri mici și clare;** aplicația se compilează pe GitHub Actions. Mărește versiunea la fiecare release.
10. **Răspunsuri scurte, în română,** cu tabele unde ajută.

## 7. Unde am rămas / de făcut

- [ ] **Extrasul pe decembrie** (după 31.12): reconciliere, eventuale aporturi, retrageri, comisioane; soldul bancar trebuie să fie egal cu extrasul.
- [ ] **Amintire programată pe 05.01.2027, ora 9:00:** întreabă dacă mutăm salvarea PDF-urilor în Drive „0. Firma / <an> / <lună>” (și formatul numelui de lună). Utilizatorul își organizează deja documentele acolo.
- [ ] **Început de 2027:** copie de arhivă „Registru 2026”; în „Taxe”: salariul minim 2027, plafoanele, luna începerii = **1**; inventarul la 31.12.2026 (tipărit sau PDF).
- [ ] **A doua factură către client** (≥ 2.500 €), probabil încasată în **ianuarie 2027**, deci venit 2027. Sincronizarea Oblio citește și facturile din anul trecut.
- [ ] **Răspunsurile contabilului** la documentul [Întrebări pentru contabil](https://claude.ai/artifact/8TavM74pQ2NMNwd6qkk3hy) (21 de întrebări: CASS ca salariat, auto 50%, Dosario, momentul încasării, SRL vs II din 2027, YouTube etc.).
- [ ] **Opțional în GitHub:** ștergerea ramurii `dependabot/npm_and_yarn/website/astro-7.4.4`, oprirea GitHub Pages.
- [ ] De confirmat de utilizator: că `Code.gs` **v10-linii** e implementat și că declanșatorul PDF a fost mutat pe 10 (rulând `instaleazaPdfLunar`).

## 8. Linkuri

- Foaia: https://docs.google.com/spreadsheets/d/1zxDb4eON31S9p8ohgLTGjxDX4AWQoPpTI6ZDuCQGQ-0/edit
- Repository: https://github.com/urs-maro/Conta-II
- APK: https://github.com/urs-maro/Conta-II/releases/download/contabil-primar/ContabilPrimar.apk
- Document pentru contabil: https://claude.ai/artifact/8TavM74pQ2NMNwd6qkk3hy
- Dashboard Claude (citește din foaie): https://claude.ai/artifact/5ivTAeJVibLjCk5yc8QRQP
- PDF-uri lunare: Google Drive → Contabil Primar → Registru 2026
