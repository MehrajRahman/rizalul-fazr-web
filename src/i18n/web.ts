// Text used only by the web version (the rest comes from the Android app's strings.xml).
export const WEB_EN = {
  web_alarm_note: 'The Fajr alarm is only in the Android app. On iPhone, set a normal alarm for the Fajr time above.',
  camera_starting: 'Starting the camera…',
  face_engine_loading: 'Loading face recognition… (first time can take a minute)',
  camera_blocked: 'Camera access is blocked. Allow the camera for this site in your browser settings (Safari: aA → Website Settings → Camera), then tap below.',
  camera_unsupported: 'This browser cannot use the camera here. Open the app over https in Safari or Chrome.',
  install_title: 'Install the app',
  install_ios: 'In Safari tap Share, then “Add to Home Screen”.',
  update_ready: 'A new version is ready.',
  reload: 'Reload',
  fajr_verse: '“Indeed, the recitation at dawn is ever witnessed.” — Al-Isra 17:78',
  attendance_times: 'Attendance time: {1} – {2}',
  late_open: 'Attendance is closed for organizers. As super admin you can add or remove marks until midnight tonight.',
  late_open_short: 'Closed · you can mark until midnight',
} as const

export const WEB_BN: Partial<Record<keyof typeof WEB_EN, string>> = {
  web_alarm_note: 'ফজরের অ্যালার্ম শুধু অ্যান্ড্রয়েড অ্যাপে আছে। আইফোনে উপরের ফজরের সময় দেখে সাধারণ অ্যালার্ম দিন।',
  camera_starting: 'ক্যামেরা চালু হচ্ছে…',
  face_engine_loading: 'মুখ চেনার ব্যবস্থা লোড হচ্ছে… (প্রথমবার এক মিনিট লাগতে পারে)',
  camera_blocked: 'ক্যামেরা ব্যবহারের অনুমতি বন্ধ। ব্রাউজারের সেটিংসে এই সাইটের জন্য ক্যামেরা চালু করুন (Safari: aA → Website Settings → Camera), তারপর নিচে চাপুন।',
  camera_unsupported: 'এই ব্রাউজারে এখানে ক্যামেরা চালানো যাচ্ছে না। Safari বা Chrome-এ https লিংক দিয়ে খুলুন।',
  install_title: 'অ্যাপটি ইনস্টল করুন',
  install_ios: 'Safari-তে Share চাপুন, তারপর “Add to Home Screen”।',
  update_ready: 'নতুন সংস্করণ এসেছে।',
  reload: 'আবার লোড করুন',
  fajr_verse: '“নিশ্চয়ই ফজরের কুরআন পাঠ (ফেরেশতাদের) উপস্থিতির সময়।” — সূরা বনী ইসরাঈল ১৭:৭৮',
  attendance_times: 'হাজিরার সময়: {1} – {2}',
  late_open: 'সংগঠকদের জন্য হাজিরা বন্ধ। সুপার অ্যাডমিন হিসেবে আপনি আজ রাত ১২টা পর্যন্ত হাজিরা দিতে বা বাদ দিতে পারবেন।',
  late_open_short: 'বন্ধ · আপনি রাত ১২টা পর্যন্ত দিতে পারবেন',
}
