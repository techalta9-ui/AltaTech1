'use strict';
const translations = {
  "■ შეჩერება": "■ Stop",
  "ვადასტურებ ბრძანებას ჯგუფისთვის": "Confirm group command",
  "ბრძანება გაიგზავნა · შეამოწმე მოწყობილობის სტატუსი.": "Command sent. Check device status.",
  "შეჩერდება შემდეგ გეგმურ გაღვიძებამდე ან ხელით გაშვებამდე. საჭიროა კიოსკი 1.0.12 ან ახალი.": "Stop until the next scheduled wake or manual start. Requires kiosk 1.0.12 or newer.",
  "ძილის დროს გაშვება მოქმედებს 15 წუთამდე. გეგმურ დაძინებას არ გადასწევს განახლებულ კიოსკზე.": "Play for up to 15 minutes during sleep. Updated kiosks respect scheduled closing time.",
  "მართვის პანელი": "Control panel",
  "შედი ადმინისტრატორის ანგარიშით": "Sign in with your administrator account",
  "ელფოსტა": "Email",
  "პაროლი": "Password",
  "Firebase · პროექტის პარამეტრები": "Firebase · Project settings",
  "გასაღები შეინახება ამ მოწყობილობაზე.": "The key will be saved on this device.",
  "შესვლა": "Sign in",
  "გასვლა": "Sign out",
  "მოწყობილობები": "Devices",
  "ვიდეოს ატვირთვა": "Upload video",
  "პარამეტრები": "Settings",
  "თბილისი · UTC+4": "Tbilisi · UTC+4",
  "ონლაინ": "Online",
  "ოფლაინ": "Offline",
  "აჩვენებს": "Playing",
  "პლატფორმა": "Platform",
  "ყველა": "All",
  "Android · ტელეფონი / პლანშეტი": "Android · Phones & tablets",
  "საერთო განრიგი": "Shared schedule",
  "გაღვიძება": "Wake",
  "დაძინება": "Sleep",
  "შენახვა": "Save",
  "დახურვა": "Close",
  "იტვირთება…": "Loading…",
  "მიმდინარე ვიდეო: …": "Current video…",
  "ახალი ვიდეო (.mp4)": "New video (.mp4)",
  "ატვირთვა და ჩანაცვლება": "Upload and replace",
  "MP4 · ≤ 200 MB. ვიდეო ჩაანაცვლებს video.mp4-ს. კიოსკები მას მომდევნო შემოწმებისას ჩამოტვირთავენ.": "MP4 · ≤ 200 MB. This replaces video.mp4. Kiosks download it at their next check.",
  "შენახვა და შემოწმება": "Save and verify",
  "წაშლა": "Delete",
  "GitHub Token მხოლოდ ვიდეოს ასატვირთად გჭირდება. ის ამ მოწყობილობაზე ინახება.": "The GitHub token is stored on this device and is only needed for video uploads.",
  "განახლების შემოწმება": "Check for updates",
  "სესია დასრულდა": "Session expired. Please sign in again.",
  "შემოწმება…": "Checking…",
  "შეიყვანე Web API Key": "Enter your Web API Key",
  "შეამოწმე ელფოსტა, პაროლი და Web API Key": "Check your email, password and Web API Key",
  "შესვლა ვერ მოხერხდა": "Sign-in failed",
  "ამ ანგარიშს მართვის უფლება არ აქვს": "This account does not have administrator access",
  "კავშირი არ არის": "Disconnected",
  "ჯგუფის განრიგი": "Group schedule",
  "ყველას განრიგი": "Schedule all",
  "მოწყობილობები ჯერ არ ჩანს": "No devices to show",
  "რეკლამა ▶": "Playing ▶",
  "დამალულია": "Hidden",
  "ბოლო აქტივობა": "Last seen",
  "სიიდან წაშლა": "Remove from list",
  "განრიგი": "Schedule",
  "▶ გაშვება": "▶ Play",
  "წავშალო ეს მოწყობილობა სიიდან? (თუ ისევ ჩაირთვება, თავიდან გამოჩნდება)": "Remove this device? It will reappear when it reconnects.",
  "Firebase: წვდომა აკრძალულია (Rules)": "Firebase access denied",
  "Firebase-თან კავშირი ვერ დამყარდა (ინტერნეტი?)": "Could not connect to Firebase. Check your connection.",
  "რეპოში Latest Release არ არის": "No latest release found",
  "Token არასწორია ან ვადაგასულია": "Invalid or expired token",
  "მიმდინარე ვიდეო": "Current video",
  "ვიდეო არ არის": "No video",
  "ატვირთვა ვერ მოხერხდა": "Upload failed",
  "ქსელის შეცდომა ატვირთვისას": "Network error during upload",
  "ჯერ ჩასვით GitHub Token „პარამეტრებში“": "Add your GitHub token in Settings first",
  "აირჩიეთ .mp4 ფაილი": "Choose an .mp4 file",
  "Release-ის მოძებნა…": "Finding release…",
  "ატვირთვა…": "Uploading…",
  "ძველი ვიდეოს ჩანაცვლება…": "Replacing video…",
  "ძველი ვიდეოს წაშლა ვერ მოხერხდა": "Could not remove the previous video",
  "გადარქმევა ვერ მოხერხდა": "Could not rename the file",
  "✓ ვიდეო ჩანაცვლდა. მოწყობილობები 10 წუთში გადაერთვებიან.": "✓ Video replaced. Devices will switch at their next check.",
  "ჩასვით Token": "Enter a token",
  "Token არასწორია": "Invalid token",
  "რეპოზე წვდომა არ არის": "Repository access denied",
  "Token-ს ჩაწერის უფლება არ აქვს (Contents: Read and write)": "Token needs write access to repository contents",
  "✓ Token შენახულია და მუშაობს": "✓ Token verified and saved",
  "Token წაიშალა": "Token removed",
  "ვადასტურებ განრიგების შეცვლას (": "Replace existing schedules (",
  "თბილისის დრო · ცვლილება შეეხება სიაში ახლა მყოფ მოწყობილობებს, მათ შორის ოფლაინ მყოფებსაც.": "Tbilisi time · Applies to devices in this list, including offline devices.",
  "თბილისის დრო": "Tbilisi time",
  "გამოყენება (": "Apply (",
  "ბრძანება მოქმედებს 15 წუთი, ძილის დროსაც. ოფლაინ მოწყობილობა ამ პერიოდში კავშირის აღდგენისას მიიღებს მას. საჭიროა განახლებული კიოსკი.": "Play for up to 15 minutes outside scheduled hours. Offline devices can receive the request if they reconnect within that window. Requires an updated kiosk.",
  "▶ რეკლამის გაშვება": "▶ Play ad now",
  "ყველა მოწყობილობა": "All devices",
  "აირჩიეთ განსხვავებული დროები": "Choose different wake and sleep times",
  "ინახება…": "Saving…",
  "შენახვა ვერ მოხერხდა · HTTP ": "Save failed · HTTP ",
  "ბრძანება გაიგზავნა · გაშვება შეამოწმეთ მოწყობილობის სტატუსში.": "Request sent. Check the device status to confirm playback.",
  "შენახულია · ": "Saved · ",
  " მოწყობილობა · ": " devices · ",
  "ხელმისაწვდომია ახალი ვერსია · ": "Update available · ",
  " · ჩამოტვირთვა": " · Download",
  "ბოლო ვერსია გაქვს": "You are up to date",
  "შემოწმება ვერ მოხერხდა": "Update check failed",
  "წმ წინ": "s ago",
  "წთ წინ": "min ago",
  "სთ წინ": "h ago"
};
let lang = localStorage.getItem('language') === 'en' ? 'en' : 'ka';
const t = text => lang === 'en' && Object.prototype.hasOwnProperty.call(translations,text) ? translations[text] : text;
const switcher = document.getElementById('language');
const staticLabels = [];
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) {
  const node = walker.currentNode;
  const key = node.data.trim();
  if (key && Object.prototype.hasOwnProperty.call(translations,key)) staticLabels.push({node,key,original:node.data});
}
function setLanguage() {
  document.documentElement.lang = lang;
  for (const {node,key,original} of staticLabels) node.data = original.replace(key,t(key));
  switcher.textContent = lang === 'ka' ? 'EN' : 'ქარ';
}
setLanguage();
switcher.onclick = () => {
  lang = lang === 'ka' ? 'en' : 'ka';
  localStorage.setItem('language',lang);
  setLanguage();
  document.dispatchEvent(new Event('languagechanged'));
};
