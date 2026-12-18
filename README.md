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
1. GitHub → **Releases → Draft a new release** (ან არსებული Release → Edit).
2. ატვირთეთ ვიდეო სახელით **`video.mp4`** → **Publish** (Release უნდა იყოს მონიშნული როგორც **Latest**).
3. სულ ესაა. ყველა მოწყობილობა ≤10 წუთში თავად შეამჩნევს და გადაერთვება.

* იმავე Release-ში ძველი `video.mp4`-ის წაშლა და ახლის ატვირთვაც მუშაობს — GitHub ყოველ ატვირთვას უნიკალურ მისამართს აძლევს და აპი ამას ამოწმებს.
* ჩამოტვირთვისას ძველი ვიდეო გრძელდება; ახალი სრულად ჩამოიტვირთება და მერე უწყვეტად ჩაენაცვლება.
* ინტერნეტის გარეშე ბოლო ვიდეო ეშვება ლოკალური ქეშიდან.
* თუ `video.mp4` ჯერ არ არის ატვირთული, ეშვება `Alta.iPhone.Giveaway.mp4` (v1).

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
* **Windows / Linux:** `Ctrl + Shift + Alt + Q` (ან `exitCombo`-ში მითითებული).
* **Android:** ეკრანის **ზედა-მარცხენა კუთხეში 7 სწრაფი შეხება** (4 წამში) ან ფიზიკურ კლავიატურაზე `Ctrl+Shift+Alt+Q`.
  გასვლისას იხსნება „Home აპის“ არჩევის პარამეტრები.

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

### Android
1. დააყენეთ `AltaKiosk.apk` (Settings → „უცნობი წყაროები“ ნებართვა).
2. გახსნისას იკითხავს **„Screen pinning / ეკრანის დამაგრება“** — დაადასტურეთ.
3. რეკომენდებულია: Home ღილაკზე დაჭერისას აირჩიეთ **AltaKiosk → „ყოველთვის“** (ნაგულისხმევი მთავარი ეკრანი) — მაშინ ჩართვისასაც ეგრევე გაეშვება.
4. **სრული ბლოკი (დადასტურების გარეშე, Device Owner):** ქარხნული პარამეტრების შემდეგ, Google ანგარიშის დამატებამდე:
   ```
   adb shell dpm set-device-owner ge.altatech.kiosk/.KioskAdminReceiver
   ```
   ამ რეჟიმში გათიშულია შტორა, Home/Recents, ჩაკეტვის ეკრანი.
