// ცენტრალური პარამეტრები. ყველაფერი, რაც version.json-ში მოვა, ამათ გადაფარავს.
module.exports = {
  VERSION_URL: 'https://raw.githubusercontent.com/techalta9-ui/AltaTech1/main/version.json',
  // მთავარი წყარო: ბოლო (Latest) Release-ში ატვირთული ფაილი სახელით video.mp4.
  // ახალი ვიდეოსთვის საკმარისია მისი ატვირთვა — version.json-ის შეცვლა საჭირო არ არის.
  LATEST_VIDEO_URL: 'https://github.com/techalta9-ui/AltaTech1/releases/latest/download/video.mp4',
  // სარეზერვო (თუ video.mp4 ჯერ არ არის ატვირთული)
  DEFAULT_VIDEO_URL: 'https://github.com/techalta9-ui/AltaTech1/releases/download/v1/Alta.iPhone.Giveaway.mp4',

  // რამდენ ხანში ერთხელ შეამოწმოს ქლაუდი (წუთები). version.json-ში: "checkIntervalMinutes"
  CHECK_INTERVAL_MINUTES: 10,

  // საიდუმლო გასასვლელი. version.json-ში: "exitCombo": "Control+Shift+Alt+Q"
  DEFAULT_EXIT_COMBO: 'Control+Shift+Alt+Q'
};
