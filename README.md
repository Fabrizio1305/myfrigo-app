# MyFrigo

Carnet d'inventaire alimentaire et recettes pour Android — *a local pantry & recipe notebook for Android*
(🇬🇧 English below).

Frigo, congélateur, placard, emplacements personnalisés : MyFrigo suit tes aliments, tes dates de
péremption, ta liste de courses, tes recettes favorites et un bilan anti-gaspi. Saisie à la main,
par code-barres, par dictée vocale ou photo de ticket. En français, anglais, allemand et italien.

**Projet personnel, sans support.** Je le maintiens pour mon propre usage et je le partage tel quel :
pas de réponse garantie aux questions ni aux demandes. Les forks sont bienvenus (licence GPL-3.0).

## Vie privée

- Le carnet vit **sur le téléphone** (SQLite). Pas de compte, pas de serveur, pas de statistiques.
- Fonctions réseau **facultatives** :
  - **IA (Gemini)** : appelle Gemini (Google) avec **ta propre clé**, créée sur
    [aistudio.google.com/apikey](https://aistudio.google.com/apikey) (recettes, dictée analysée,
    photo de ticket, vérification de stock). La clé reste sur le téléphone.
  - **Sauvegarde kDrive** (Infomaniak) : copie automatique du carnet, avec ton propre jeton d'API.
  - **Code-barres** : interroge [Open Food Facts](https://world.openfoodfacts.org) uniquement pour
    un code-barres encore inconnu de la mémoire locale de l'app.
- Sans clé Gemini, kDrive ni scan code-barres, l'app ne fait **aucune requête réseau**. L'export en
  fichier (Réglages → Exporter) fonctionne toujours.

## Installer

1. Sur le téléphone, ouvrir la [dernière release](../../releases/latest) et télécharger `myfrigo.apk`.
2. L'ouvrir et autoriser l'installation depuis cette source. Les versions suivantes s'installent
   par-dessus : le carnet est conservé.

Empreinte SHA-256 du certificat de signature (pour vérifier un APK) :
`B4:59:D1:96:55:D1:38:BD:C5:41:E2:5C:A2:3E:9F:A9:25:CC:D0:8A:E8:6E:93:C8:82:BB:A3:88:E2:69:60:66`

## Construire

Node 22, Java 21 et le SDK Android.

```bash
npm install
npm test && npm run test:e2e   # couche données, puis l'app dans un navigateur (services simulés)
npm run dev                    # l'app dans le navigateur (moteur SQLite en wasm)
npm run apk -- --no-publish    # APK signé ; clé de publication dans .env.local (voir mobile/scripts/apk.sh)
```

Code : `mobile/` (React + Vite + Capacitor), logique partagée dans `lib/`, projet Android dans `android/`.

---

## English

A local pantry & recipe notebook for Android (fridge, freezer, pantry, custom locations): expiry
tracking and local reminders, shopping list, favorite recipes, and waste tracking. Manual entry,
barcode scan, voice dictation, and receipt photo scan. French, English, German, and Italian.

**Personal project, no support.** I maintain it for my own use and share it as is — no guaranteed
answers to questions or requests. Forks are welcome (GPL-3.0).

- The notebook lives **on the phone**: no account, no server, no analytics.
- Optional network features: **AI** via Gemini with **your own API key** (stored on the phone),
  automatic **kDrive** backup (Infomaniak) with your own token, and **Open Food Facts** lookup when
  scanning an unknown barcode. Otherwise the app makes **no network request at all**.
- Install: download `myfrigo.apk` from the [latest release](../../releases/latest); updates install
  over it and keep your notebook.
- Signing certificate SHA-256: see the fingerprint in the French section above.

## Licence

[GPL-3.0-or-later](LICENSE) © Fabrizio1305
