# AltaKiosk — Kiosk / Digital Signage ვიდეო-ფლეერი

| პლატფორმა | ტექნოლოგია | ინსტალატორი |
|---|---|---|
| Windows 10/11 (x64) | Electron + HTML5 video | `AltaKiosk-Setup-1.0.0.exe` |
| Linux (x64) | Electron + HTML5 video | `.deb` (Ubuntu/Zorin/Mint/Debian), `.AppImage` (ნებისმიერი დისტრიბუცია) |
| Android 5.0+ | Kotlin + Media3 / ExoPlayer | `AltaKiosk.apk` |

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
  ხელახლა ჩასართავად უბრალოდ გახსენით AltaKiosk აპის ხატულიდან.

## ინსტალატორების აწყობა (უმარტივესი გზა — GitHub Actions)
1. ატვირთეთ ეს საქაღალდე GitHub რეპოში (მაგ. `AltaTech1`).
2. **Actions → Build installers → Run workflow.**
3. ~10 წუთში **Artifacts**-ში გამოჩნდება `AltaKiosk-Windows` (.exe), `AltaKiosk-Linux` (.deb, .AppImage), `AltaKiosk-Android` (.apk).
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
* თუ Taskbar რაიმე მიზეზით დამალული დარჩა: `powershell -ExecutionPolicy Bypass -File "C:\Users\<user>\AppData\Local\Programs\AltaKiosk\resources\app.asar.unpacked\src\win\restore-taskbar.ps1"`.

### Linux (Ubuntu / Zorin)
```bash
sudo apt install ./AltaKiosk-1.0.0-amd64.deb     # ან: chmod +x *.AppImage && ./AltaKiosk-*.AppImage
```
* ავტოსტარტი თავისით ემატება (`~/.config/autostart/altakiosk.desktop`).
* **შესვლის ეკრანზე აირჩიეთ „Xorg“ სესია** — Wayland ზღუდავს ფოკუსის დაბრუნებას და Super ღილაკის დაბლოკვას.
* ჩართეთ ავტომატური შესვლა (Settings → Users → Automatic Login) და გათიშეთ ეკრანის ჩაკეტვა.
* სურვილისამებრ, Super ღილაკის სრულად გასათიშად GNOME-ზე:
  `gsettings set org.gnome.mutter overlay-key ''`

### Android (Interactive Screensaver)
**როგორ მუშაობს:** რეკლამა სრულ ეკრანზე ტრიალებს. კლიენტი ეკრანს შეეხება → რეკლამა იკეცება და ტელეფონი ჩვეულებრივ გამოიყენება.
30 წამი შეხების გარეშე → რეკლამა თავისით ბრუნდება. ზარის დროს არ ბრუნდება. ტელეფონის გადატვირთვის შემდეგ თავისით ირთვება.

**დაყენება:**
1. დააყენეთ `AltaKiosk.apk` (Settings → „უცნობი წყაროები“ ნებართვა).
2. გახსენით AltaKiosk → დააჭირეთ **„პარამეტრების გახსნა“**.
3. **Accessibility (მარტივი წვდომა) → Installed apps / Downloaded services → AltaKiosk → ჩართვა → Allow.**
   (Android 13+-ზე თუ ჩართვა ნაცრისფერია: Settings → Apps → AltaKiosk → ⋮ (ზედა მარჯვენა) → **Allow restricted settings**, შემდეგ ისევ ჩართეთ.)
4. დაბრუნდით AltaKiosk-ში — რეკლამა ეშვება.
5. **Xiaomi / Redmi / POCO:** Settings → Apps → AltaKiosk → Other permissions → **„Display pop-up windows while running in the background“** და **Autostart** — ჩართეთ.
   **Samsung:** Settings → Battery → Background usage limits — AltaKiosk არ უნდა იყოს „Sleeping apps“-ში.
