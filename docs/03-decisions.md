# سجل القرارات
| ID | التاريخ | القرار | من قرره |
|---|---|---|---|
| D-01 | 2026-12-27 | الثلاث لغات أساسية في كل شيء | صاحب المشروع |
| D-02 | 2026-12-27 | اعتماد خريطة المراحل 0–11 وبدء التنفيذ | صاحب المشروع |
| D-03 | 2026-12-27 | العمل على GitHub | صاحب المشروع |
| D-04 | 2026-12-27 | وثائق المشروع بالعربية (افتراض قابل للتغيير) | Claude |
| D-05 | 2026-12-27 | المنتج الأول: الطلبات والموافقات (مقترح ضمن الخريطة المعتمدة) | Claude، واعتمده صاحب المشروع |
| D-06 | 2026-12-27 | المنتج الأول: الحضور والدرجات (يحل محل D-05 "الطلبات والموافقات") | Claude اقترح، وصاحب المشروع اعتمد |
| D-07 | 2026-12-27 | موقع ويب متجاوب PWA أولًا، دون تطبيق منفصل الآن | Claude، استجابة لسؤال صاحب المشروع |
| D-08 | 2026-12-27 | تقسيم أعمال السنة يحدده الدكتور والمعيد لكل مقرر وكلية؛ لا قالب ثابت | صاحب المشروع |
| D-09 | 2026-12-27 | مصدر تسجيل الطلاب هو SIS. حتى إذن الربط: استيراد ملف مُصدَّر، وببيانات افتراضية أثناء التطوير | صاحب المشروع (المصدر)، Claude (طريقة الاستيراد) |
| D-10 | 2026-12-27 | الدكتور يختار: حساب في الموقع أو استلام PDF | صاحب المشروع |
| D-11 | 2026-12-27 | بناء الموقع التجريبي بأكبر قدر من المزايا دون انتظار اعتماد شاشات 0.3 | صاحب المشروع |
| D-12 | 2026-12-27 | كل طالب له QR والمعيد يمسحه، مع طرق أخرى للتسجيل | صاحب المشروع |
| D-13 | 2026-12-27 | النسخة التجريبية: Node بلا إطار عمل وتخزين JSON؛ اختيار الإطار وقاعدة البيانات يبقى لمرحلة المعمارية | Claude |
| D-14 | 2026-12-27 | لا بيانات وهمية في الموقع إطلاقًا | صاحب المشروع |
| D-15 | 2026-12-27 | تصميم منظم مثل Hando وبألوان الجامعة | صاحب المشروع |
| D-16 | 2026-12-27 | الحسابات للمعيدين والطلبة فقط (يحل محل D-10: الدكتور يستلم PDF أو Excel من المعيد) | صاحب المشروع |
| D-17 | 2026-12-27 | خريطة تفاعلية متاحة لأي شخص دون تسجيل | صاحب المشروع |
| D-18 | 2026-12-27 | رفع النسخة على المستودع العام ونشر الموقع على Vercel بقاعدة بيانات | صاحب المشروع |

- D-20 (2026-12-30): sign-in is by email and password, and the site is simplified (owner's request). The email is not verified because no mail service is set up.
- D-19 (2026-12-28): product renamed ERU ONE; professor role returns (changes D-16); colors white, blue, red (replaces university navy); keep the current stack (see 09-eru-one.md).
- D-21 (2026-12-31): the scope is only the features in the owner's latest list, for assistants and students. The interactive map is cancelled for now (replaces D-17 and the roadmap in 09-eru-one.md).
- D-22 (2026-12-31, Claude): one Google Sheet per course, written by an Apps Script web app the owner deploys once. The site holds no Google credentials.
- D-23 (2026-12-31, Claude, told to the owner): a student sees grades only after an assistant confirms the account, because the ID typed at sign-up is not proven.
- D-24 (2026-12-31, Claude, told to the owner): on the hosted site, assistant sign-up needs `TA_CODE`.
- D-25 (2026-12-31): the name ERU ONE is dropped (changes D-19); the site shows "Egyptian Russian University" and the campus picture the owner sent. A second short name is proposed to the owner and is not used until approved.
- D-26 (2026-12-31): light, dark or the phone's look, chosen per device.
- D-27 (2026-12-31): Russian is paused; the site is Arabic and English for now (changes D-01).
- D-28 (2026-12-31): the owner dislikes the picture opening. The picture is dropped; a drawn scene between a student and an assistant turns into the university name (changes D-25).
- D-29 (2026-12-31): an assistant can make a whole weekday a day off or a research day. It is empty and silent; its entries are kept, not deleted (Claude's choice, told to the owner).
- D-30 (2026-12-31): students see the timetables of the assistants who teach them (adds to the D-21 list). Only after the account is confirmed, as with grades (Claude's choice, told to the owner).
- D-31 (2026-12-31): the course sheet is a real Excel file laid out like the sheet the owner showed (read only, never edited, nothing copied from its data). The .xlsx, the Google sheet and the on-screen table come from one description, `public/workbook.js`.
- D-32 (2026-12-31): names (people, courses, grade items) are written in English in both languages of the screen.
- D-33 (2026-12-31, Claude, told to the owner): the total is quizzes + weeks attended (one mark each) + other scores + bonus − minus. To be changed if attendance is marked differently. The unlabelled column of the shown sheet is left out, and its logo spot stays empty until the owner sends the image.
- D-34 (2026-12-31): the Google Sheet with an online link is what the department wants; the .xlsx stays as a second choice. The columns are the course's own grade items, and students go by ID.
- D-35 (2026-12-31, how students ask was Claude's choice, told to the owner): a late student asks with a six-character student code of the course, separate from the assistants' code, and an assistant decides. A list of all courses to pick from was not offered, so that nobody sends requests to courses they were not given.
- D-36 (2026-12-31): the student in the opening is one of three at random (man, woman with her hair down, woman in a headscarf), instead of the one young man chosen earlier that day.
- D-37 (2026-12-31): the assistant in the opening is also one of three; the pair is random from nine. Never showing the same pair twice in a row is Claude's choice, told to the owner.
- D-38 (2026-12-31): the opening follows the person: their own face, the other at random. Asking at sign-up (required) and changing it on the account page was Claude's choice, told to the owner. The face is stored in the account and told only to its owner. A headscarf can hint at religion, so it must be part of the university's privacy review (law 151/2020) before real students use it; keeping it on the device only is the alternative.
- D-39 (2026-12-31): a website people add to the home screen, not an APK: it works on iPhone, updates itself, and grades need a server either way. Free plans only: Vercel Hobby (personal, non-commercial use) and Neon Free. If the university adopts the site, the hosting plan has to be reviewed.
- D-40 (2026-12-31): notifications are web push, sent as urgent. WhatsApp was not chosen because its official sending is paid. The Google script stays the clock: Vercel's free schedules may run up to 15 minutes late, too late for a reminder ten minutes before a section.
- D-41 (2026-12-31): the quotation is new with every opening, not once a day as the pasted notes said: the owner's own message asked for that. The category is stored and not shown. Following his notes on attribution, only quotations with a known source carry a bare name; the rest say "attributed to". Fourteen authors were corrected from published research (Quote Investigator, Monticello, D23 and others). A line of a John Lennon song was left out because song lyrics need permission.
- D-42 (2026-12-31): the credit line and its WhatsApp link (wa.me/7med_reda) were asked for by the owner for every page.
- D-43 (2026-12-31): quotations by Cristiano Ronaldo and founders, and true stories of failure or poverty, were asked for by the owner. Only stories confirmed on a page (mostly Wikipedia) or in the person's own words were kept. Hiding the name until the story is read was Claude's choice, told to the owner.
- D-44 (2026-12-31): names follow the language of the screen (this does not change D-32, which is about people, courses and grade items inside the system). Links go to Wikipedia; its pictures are not shown inside the site, so nothing is loaded from other sites until someone opens the link.
- D-45 (2026-12-31): press and hold works on everything, as the owner asked. What each thing says was Claude's choice, told to the owner. A held password is never shown or offered for copying, and a student still sees only their own data.
- D-46 (2026-12-31): a term has 12 weeks and week 6 is the midterm week, empty for students and assistants. The site cannot know when a term starts, so an assistant says once which week it is and it counts from there; a student follows the assistants who teach them. This, and the week turning over on Friday, was Claude's choice, told to the owner.
- D-47 (2026-12-31): the assistant chooses where a minus comes off, anywhere except the midterm. The Final can be chosen because only the midterm was excluded. Attendance and a grade item need at least that much, so nothing goes below zero; the bonus can. The total of D-33 does not change.
- D-48 (2026-12-31): the quotations and the opening can each be turned off by the user. The opening's choice is also kept on the device, so it is known before signing in.
- D-49 (2026-12-31): the owner's file "Legends, entrepreneurs and extraordinary life stories" was read as content for the library. What was new was added; of its quotations, only those found at their source carry a bare name. Left out: a line with no sign that Bill Gates ever said it, one usually credited to John Wooden and not Ronaldo, "If you can dream it", which a Disney designer wrote and not Walt Disney, a film line about dying, and what was already in the library. The separate section the file describes was not built, because the owner asked for a simple site; it was offered to him.
- D-50 (2026-12-31): every new account waits for the owner's approval on an admin page with a box for students and one for assistants, as he asked (replaces D-24 and `TA_CODE`). Assistants give their own ID, students their full name and ID as on the card.
- D-51 (2026-12-31, Claude, told to the owner): the admin's email and password are settings of the site, typed by the owner on Vercel. They are not an account, because an email is not verified here and an account can be made with any address.
- D-52 (2026-12-31, Claude, told to the owner): the admin's approval opens the site, not the grades. D-23 and D-30 stay: classmates know each other's names and IDs, so an assistant still confirms a student, by the first scan or with one button.
- D-53 (2026-12-31, Claude): two requests with one ID are never approved together, and a waiting request does not reserve an ID, so nobody can block a colleague by signing up first. A rejected person may ask again with the same email.
- D-54 (2026-12-31): the owner found the blue gradients AI-made and asked for new icons and shapes, done the way the big social apps do them. Blue and violet are gone everywhere (changes D-15 and D-19). Black and white with the red of the university's logo as the only accent was Claude's choice, told to the owner.
- D-55 (2026-12-31, Claude, told to the owner): what was taken from those apps is how they work, not what they own: neutral colours with one accent, outline and solid icons, plain lists, flat blocks behind written statuses, and pictures of people. No logo or icon of a company is copied. Icons and typefaces carry open licenses, kept in `public/licenses/`.
- D-56 (2026-12-31, Claude, told to the owner): the emoji faces of D-38 are replaced by the drawn figures of the opening, because he asked for the emojis to change too. The three choices are the same, and a figure is still told only to its owner.
- D-57 (2026-12-31): the late student's request and confirming students are gone, as the owner asked, because they confuse assistants (replaces D-23, D-35, D-52 and the condition in D-30). The ID alone links an account to what is recorded for it. What follows was told to the owner: the admin's approval is now the only check of who a student is. So "approve all" leaves out a name unlike the one on the list (Claude's choice), and a code sent to the student's university email at sign-up was offered. It needs the Google script, and limiting the address alone would prove nothing, because emails are not verified.
- D-58 (2026-12-31): bonus goes on marks, never past what they are out of, and need not all be used; the midterm is allowed though rare (owner's request). Only a marked item can take it, and bonus that no longer fits goes back by itself (Claude's choice). D-33's total does not change.
- D-59 (2026-12-31): the owner asked for a way to delete a course. Only whoever made it can delete it for everyone, others can leave, and it can come back for seven days: Claude's choice, told to the owner, because a term of marks is at stake. Section number and term are gone (changes D-31's course card).
- D-60 (2026-12-31): an assistant is asked in by their ID and accepts; the join code stays as the second way (owner's request).
- D-61 (2026-12-31): a WhatsApp name or number belongs to the account and is optional (owner's request). It replaces the one written per course. Only a student's own assistants see theirs.
- D-62 (2026-12-31): a PDF of marks with names and IDs, to be sent to the course's group, was asked for by the owner. It shows every student's mark to the whole group, unlike the rest of the site, so "ID only" was added as a choice and told to the owner. The site sends nothing by itself.
- D-63 (2026-12-31, Claude): boxes other than those for signing in are text areas, because Chromium takes any input for a possible user name and Google's password manager then opens over it. Read in Chromium's source; to be confirmed on the owner's phone.
- D-64 (2026-12-31): a person can delete their account for good, with their password (owner's request). A student's marks stay with the assistants, who keep the record; courses with no other assistant go with an assistant's account, after a warning that names them.
