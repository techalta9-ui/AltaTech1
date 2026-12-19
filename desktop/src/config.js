// ცენტრალური პარამეტრები. ყველაფერი, რაც version.json-ში მოვა, ამათ გადაფარავს.
module.exports = {
  VERSION_URL: 'https://raw.githubusercontent.com/techalta9-ui/AltaTech1/main/version.json',
  // მთავარი წყარო: GitHub API — ბოლო Release-ში ატვირთული video.mp4 (ან ნებისმიერი .mp4)
  RELEASES_API_URL: 'https://api.github.com/repos/techalta9-ui/AltaTech1/releases/latest',
  // სარეზერვო (თუ API მიუწვდომელია): ბოლო (Latest) Release-ში ატვირთული ფაილი სახელით video.mp4.
  // ახალი ვიდეოსთვის საკმარისია მისი ატვირთვა — version.json-ის შეცვლა საჭირო არ არის.
  LATEST_VIDEO_URL: 'https://github.com/techalta9-ui/AltaTech1/releases/latest/download/video.mp4',
  // სარეზერვო (თუ video.mp4 ჯერ არ არის ატვირთული)
  DEFAULT_VIDEO_URL: 'https://github.com/techalta9-ui/AltaTech1/releases/download/v1/Alta.iPhone.Giveaway.mp4',

  // რამდენ ხანში ერთხელ შეამოწმოს ქლაუდი (წუთები). version.json-ში: "checkIntervalMinutes"
  CHECK_INTERVAL_MINUTES: 10,

  // საიდუმლო გასასვლელი. version.json-ში: "exitCombo": "Control+Shift+Alt+Q"
  DEFAULT_EXIT_COMBO: 'Control+Shift+Alt+Q',

  // ქლაუდის ხელით შემოწმება/განახლება
  UPDATE_COMBO: 'Control+Shift+Alt+U',

  // მოწყობილობების სტატუსი (Heartbeat) — Firebase Realtime Database
  FIREBASE_URL: 'https://altakiosk-8c685-default-rtdb.europe-west1.firebasedatabase.app',
  HEARTBEAT_SECONDS: 90,

  // კომპიუტერის სრული გათიშვა საქართველოს დროით (null — გათიშული)
  SHUTDOWN_HOUR: 22
};
