# smartclickhub — Kiosk / Digital Signage ვიდეო-ფლეერი

[ჩამოტვირთვა](https://smartclickhub.web.app/) · [მართვის პანელი](https://smartclickhub.web.app/admin/) · [ინსტრუქცია](https://smartclickhub.web.app/#guide)

| პლატფორმა | ტექნოლოგია | ინსტალატორი |
|---|---|---|
| Windows 10/11 (x64) | Electron + HTML5 video | `smartclickhub-Windows.exe` |
| Linux (x64) | Electron + HTML5 video | `.deb` (Ubuntu/Zorin/Mint/Debian), `.AppImage` (ნებისმიერი დისტრიბუცია) |
| Android 5.0+ | Kotlin + Media3 / ExoPlayer | `smartclickhub.apk` |

## რეპოს სტრუქტურა
```
version.json              ← დადეთ AltaTech1 რეპოს ძირში (main ბრენჩზე)
desktop/                  ← Electron (Windows + Linux)
android/                  ← Android Studio პროექტი
.github/workflows/build.yml ← GitHub-ზე ავტომატურად აწყობს .exe/.deb/.AppImage/.apk
```

## ვიდეოს შეცვლა — უბრალოდ ატვირთეთ
1. GitHub → **Releases** → ბოლო (Latest) Release → **Edit**, ან **Draft a new release**.
2. ატვირთეთ ვიდეო (`.mp4`) → **Update / Publish release**.
3. სულ ესაა — ყველა მოწყობილობა ≤10 წუთში თავად შეამჩნევს, ფონურად ჩამოტვირთავს და უწყვეტად გადაერთვება.

* აპი კითხულობს GitHub API-ს (`releases/latest`): ჯერ ეძებს `video.mp4`-ს (დიდი/პატარა ასოები არ აქვს მნიშვნელობა), თუ არ არის — **ყველაზე ბოლოს ატვირთულ `.mp4`-ს**.
* ძველი ფაილის წაშლა და ახლის იმავე სახელით ატვირთვაც მუშაობს.
* ინტერნეტის გარეშე ბოლო ვიდეო ეშვება ლოკალური ქეშიდან.
* Windows/Linux-ზე **Ctrl+Shift+Alt+U** — შემოწმება ეგრევე, 10 წუთის ლოდინის გარეშე.

### version.json (არასავალდებულო)
```json
{
  "exitCombo": "Control+Shift+Alt+Q",
  "checkIntervalMinutes": 10
}
```
* `checkIntervalMinutes` — რამდენ წუთში ერთხელ შეამოწმოს.
* `exitCombo` (Windows/Linux) — საიდუმლო კომბინაციის დისტანციურად შეცვლა (მინ. 2 მოდიფიკატორი + ასო/ციფრი/F-ღილაკი).
* `videoUrl` — თუ ჩაწერთ, აპი ამ კონკრეტულ ბმულს უჩვენებს `video.mp4`-ის ნაცვლად (ფაილის ჩანაცვლებასაც მაინც შეამჩნევს).

## საიდუმლო გასასვლელი
* **Windows / Linux:** `Ctrl + Shift + Alt + Q` (ან `version.json`-ის `exitCombo`). `Ctrl + Shift + Alt + U` — ქლაუდის ხელით შემოწმება.
* **Android:** ეკრანის **ზედა-მარცხენა კუთხეში 5 სწრაფი შეხება** (3 წამში) → PIN **1705** → კიოსკი და ფონური სერვისი ითიშება.
  ხელახლა ჩასართავად უბრალოდ გახსენით smartclickhub აპის ხატულიდან.

## ინსტალატორების აწყობა (უმარტივესი გზა — GitHub Actions)
1. ატვირთეთ ეს საქაღალდე GitHub რეპოში (მაგ. `AltaTech1`).
2. **Actions → Build installers → Run workflow.**
3. ~10 წუთში **Artifacts**-ში გამოჩნდება `smartclickhub-Windows` (.exe), `smartclickhub-Linux` (.deb, .AppImage), `smartclickhub-Android` (.apk).
   თუ თეგს `v1.0.0` შექმნით, ფაილები ავტომატურად მიებმება Release-ს.

### ლოკალურად
```bash
cd desktop && npm install
npm run dev          # სატესტო რეჟიმი, ბლოკის გარეშე
npm run dist:win     # Windows-ზე → dist/*.exe
npm run dist:linux   # Linux-ზე  → dist/*.deb, dist/*.AppImage
```
Android: გახსენით `android/` Android Studio-ში → Build → Build APK(s).

## დაყენება მოწყობილობებზე

### Windows
`.exe`-ის გაშვების შემდეგ აპი ეგრევე იხსნება და Windows-თან ერთად ავტომატურად ეშვება.
* Low-Level Keyboard Hook (`src/win/kiosk-hook.ps1`) ბლოკავს **ყველა** ღილაკს სისტემის დონეზე (Win, Alt+Tab, Alt+Esc, Ctrl+Esc, Alt+F4, Ctrl+Shift+Esc…) და მალავს Taskbar-ს.
* **Ctrl+Alt+Del-ის დაბლოკვა შეუძლებელია** — Windows-ის დაცვაა. ბოლომდე ჩასაკეტად: Group Policy → *Ctrl+Alt+Del Options* → გათიშეთ Task Manager / Lock / Sign out.
* თუ Taskbar რაიმე მიზეზით დამალული დარჩა: `powershell -ExecutionPolicy Bypass -File "C:\Users\<user>\AppData\Local\Programs\smartclickhub\resources\app.asar.unpacked\src\win\restore-taskbar.ps1"`.

### Linux (Ubuntu / Zorin)
```bash
sudo apt install ./smartclickhub-Linux.deb     # ან: chmod +x *.AppImage && ./smartclickhub-*.AppImage
```
* ავტოსტარტი თავისით ემატება (`~/.config/autostart/altakiosk.desktop`).
* **შესვლის ეკრანზე აირჩიეთ „Xorg“ სესია** — Wayland ზღუდავს ფოკუსის დაბრუნებას და Super ღილაკის დაბლოკვას.
* ჩართეთ ავტომატური შესვლა (Settings → Users → Automatic Login) და გათიშეთ ეკრანის ჩაკეტვა.
* სურვილისამებრ, Super ღილაკის სრულად გასათიშად GNOME-ზე:
  `gsettings set org.gnome.mutter overlay-key ''`

### Android (Interactive Screensaver)
**როგორ მუშაობს:** რეკლამა სრულ ეკრანზე ტრიალებს. კლიენტი ეკრანს შეეხება → რეკლამა იკეცება და ტელეფონი ჩვეულებრივ გამოიყენება.
30 წამი შეხების გარეშე → რეკლამა თავისით ბრუნდება. ზარის დროს არ ბრუნდება. გადატვირთვის შემდეგ ავტომატური გაშვება დამოკიდებულია Android-ის ფონური მუშაობის წესებზე.

**დაყენება:**
1. დააყენეთ `smartclickhub.apk` (Settings → „უცნობი წყაროები“ ნებართვა).
2. გახსენით smartclickhub. Accessibility არჩევითია. 30-წამიანი დაბრუნებისთვის დააჭირეთ **„პარამეტრების გახსნა“**.
3. **Accessibility (მარტივი წვდომა) → Installed apps / Downloaded services → smartclickhub → ჩართვა → Allow.**
4. დაბრუნდით smartclickhub-ში — რეკლამა ეშვება.
5. **Xiaomi / Redmi / POCO:** Settings → Apps → smartclickhub → Other permissions → **„Display pop-up windows while running in the background“** და **Autostart** — ჩართეთ.
   **Samsung:** Settings → Battery → Background usage limits — smartclickhub არ უნდა იყოს „Sleeping apps“-ში.

## აპების ონლაინ განახლება
* ყოველი `main`-ზე ატვირთული ცვლილების შემდეგ GitHub Actions აწყობს ახალ ვერსიას (`1.0.<ნომერი>`) და დებს Release **`app-latest`**-ში (prerelease — ვიდეოს „Latest“ Release-ს არ ეხება).
* **Windows (.exe) / Linux (.AppImage):** საათში ერთხელ ამოწმებს, ფონურად ჩამოტვირთავს, ჩუმად დააყენებს და რეკლამა ეგრევე გაგრძელდება. ახალ .deb პაკეტში DebUpdater-ის ინსტალაციას შეიძლება ადმინისტრატორის თანხმობა დასჭირდეს.
* **Android:** ქვედა მხარეს ჩნდება პატარა ზოლი „ხელმისაწვდომია განახლება — განახლება“. ფონური ჩამოტვირთვა და SHA-256 შემოწმება → ღილაკზე დაჭერა → ინსტალაციის ფანჯარა → დასრულების შემდეგ აპი თავად იხსნება.
  პირველად ითხოვს ნებართვას „ამ წყაროდან აპების დაყენება“ — ჩართეთ და ისევ დააჭირეთ.

### Android-ის ხელმოწერა (ერთჯერადი, აუცილებელი განახლებისთვის)
GitHub → **Settings → Secrets and variables → Actions → New repository secret** — ორი საიდუმლო:
| სახელი | მნიშვნელობა |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `keystore-base64.txt` ფაილის მთელი შიგთავსი |
| `ANDROID_KEYSTORE_PASSWORD` | `password.txt` ფაილის შიგთავსი |

`altakiosk-release.jks` და პაროლი შეინახეთ უსაფრთხო ადგილას — დაკარგვის შემთხვევაში ახალი ვერსია ძველზე ვეღარ დაყენდება.
Secrets-ის გარეშე ხელმისაწვდომია მხოლოდ სატესტო არტეფაქტები. გამოქვეყნება შეჩერდება.

## მოწყობილობების სტატუსი (Firebase)
ყველა კიოსკი 90 წამში ერთხელ აგზავნის: ID, სახელი, პლატფორმა, online, რეკლამა ეშვება თუ არა, ვიდეოს სახელი, აპის ვერსია, `lastSeen` (სერვერის დრო).
ბაზა: `https://altakiosk-8c685-default-rtdb.europe-west1.firebasedatabase.app/devices`.
წესების წყაროა `database.rules.json`. GitHub Actions-ის `firebase-deploy.yml` აქვეყნებს მხოლოდ Realtime Database-ის წესებს. [გამართვის ინსტრუქცია](DEPLOY-GE.md#firebase-ci).

## სამუშაო გრაფიკი (თბილისი, UTC+4)
ნაგულისხმევი სამუშაო დროა 10:00–22:00. თითოეული მოწყობილობის დრო იცვლება Admin-ში. Windows და Linux ღამით აჩერებენ ვიდეოს და ათავისუფლებენ ეკრანის ძილის ბლოკს. Windows ქმნის WakeToRun დავალებას. დეტალები და ტესტირების ნაბიჯები იხილეთ [განახლების ინსტრუქციაში](DEPLOY-GE.md).

## ეკრანის ამოტრიალება (Android)
`fullSensor` — 4-ვე მიმართულებით (180°-იც), სისტემის Auto-rotate-ისგან დამოუკიდებლად.

## smartclickhub Admin (Windows `.exe` + Android `.apk`)
* **მოწყობილობები:** Online / Offline, პლატფორმა, რეკლამა ეშვება თუ არა, ბოლო აქტივობა — რეალურ დროში.
* **ვიდეოს ატვირთვა:** აირჩიეთ `.mp4` → ჩაანაცვლებს `video.mp4`-ს Latest Release-ში.
* **Token:** Admin → **პარამეტრები** → ჩასვით GitHub Personal Access Token → „შენახვა და შემოწმება“.
  Token-ის შექმნა: GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained** →
  Repository access: *Only select* → `AltaTech1`; Permissions → **Contents: Read and write** → Generate.
