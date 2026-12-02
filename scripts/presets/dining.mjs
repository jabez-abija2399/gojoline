import { t, img, link, birr, save } from "./lib.mjs";

// Fine dining by candlelight: the "noir" art direction turns the page dark from these light-first
// colours (the accent becomes the room, the background the ink, the primary the brass).
const reserve = link("Reserve a table", "ጠረጴዛ ያስይዙ", "/reserve");

save("dining", {
  name: t("ESAT", "እሳት"),
  tagline: t("A kitchen built around a wood fire. Dinner, Tuesday to Saturday, in Bole.", "በእንጨት እሳት ዙሪያ የተገነባ ወጥ ቤት። እራት፣ ከማክሰኞ እስከ ቅዳሜ፣ በቦሌ።"),
  languages: ["en", "am"],
  theme: { primary: "#B07A45", accent: "#2A211A", background: "#F4EEE4", text: "#1E1813", font: "elegant", radius: "none", style: "noir" },
  business: {
    phone: "+251 911 000 000",
    telegram: "yourbusiness",
    address: t("Off Bole Road, Addis Ababa", "ከቦሌ መንገድ ገባ ብሎ፣ አዲስ አበባ"),
    hours: [
      { days: t("Tuesday to Saturday", "ከማክሰኞ እስከ ቅዳሜ"), time: t("Dinner, 6:30 pm to 11:00 pm", "እራት፣ ከምሽቱ 12:30 እስከ 5 ሰዓት") },
      { days: t("Sunday and Monday", "እሁድና ሰኞ"), time: t("Closed", "ዝግ") },
    ],
  },
  pages: [
    {
      path: "/",
      title: t("Home", "መነሻ"),
      nav: t("ESAT", "እሳት"),
      description: t("ESAT: a wood-fire kitchen in Bole, Addis Ababa. A seasonal menu from the highlands, by candlelight.", "እሳት፦ በቦሌ፣ አዲስ አበባ የእንጨት እሳት ወጥ ቤት። ከደጋው የሚመጣ የወቅቱ ምግብ፣ በሻማ ብርሃን።"),
      sections: [
        {
          type: "hero",
          id: "top",
          variant: "immersive",
          eyebrow: t("Bole · Addis Ababa", "ቦሌ · አዲስ አበባ"),
          heading: t("Fire, smoke and time", "እሳት፣ ጭስና ጊዜ"),
          subheading: t("A small room, one wood fire, and a menu that changes with the highland seasons.", "ትንሽ አዳራሽ፣ አንድ የእንጨት እሳት፣ እና ከደጋው ወቅቶች ጋር የሚቀየር ምግብ።"),
          image: img("cafe-hero-clay-pot-dish", "A row of black clay pots of food with green herbs against a dark background", "በጨለማ ዳራ ፊት አረንጓዴ ቅጠል የተደረገባቸው በምግብ የተሞሉ ጥቁር የሸክላ ድስቶች"),
          primaryAction: reserve,
          secondaryAction: link("The menu", "ምግቡ", "#menu"),
        },
        { type: "quote", id: "philosophy", quote: t("We cook what the highlands give us this week: slowly, over wood, and only as much as we can serve well.", "ደጋው በዚህ ሳምንት የሰጠንን እናበስላለን፦ ቀስ ብለን፣ በእንጨት፣ በደንብ ልናቀርብ የምንችለውን ያህል ብቻ።") },
        {
          type: "cards",
          id: "signatures",
          layout: "feature",
          eyebrow: t("From the fire", "ከእሳቱ"),
          heading: t("Signature dishes", "ልዩ ምግቦቻችን"),
          items: [
            {
              image: img("cafe-card-tibs-injera", "A black clay plate of beef tibs, kitfo and fresh cheese beside rolled injera and mitmita", "በጥቁር የሸክላ ሳህን ጥብስ፣ ክትፎና አይብ ከተጠቀለለ እንጀራና ሚጥሚጣ አጠገብ"),
              subtitle: t("Highland beef", "የደጋ የበሬ ሥጋ"),
              title: t("Ember tibs", "የፍም ጥብስ"),
              description: t("Highland beef seared on the embers, with aged butter, rosemary and teff injera.", "የደጋ የበሬ ሥጋ በፍም ላይ ተጠብሶ፣ ከቆየ ቅቤ፣ ከጥብስ ቅጠልና ከጤፍ እንጀራ ጋር።"),
            },
            {
              image: img("cafe-card-injera-veg-plate", "A white plate with rolled injera, red lentil stew, yellow split peas and collard greens", "የተጠቀለለ እንጀራ፣ ቀይ የምስር ወጥ፣ ቢጫ ክክና ጎመን ያለበት ነጭ ሳህን"),
              subtitle: t("The fasting table", "የጾም ገበታ"),
              title: t("Seven slow stews", "ሰባት ቀስ ብለው የበሰሉ ወጦች"),
              description: t("Lentils, split peas and greens cooked low for hours, served together the way they are on a fasting Wednesday.", "ምስር፣ ክክና ጎመን ለሰዓታት በዝቅተኛ እሳት በስለው፣ በጾም ረቡዕ እንደሚቀርቡት አብረው የሚቀርቡ።"),
            },
            {
              image: img("cafe-card-jebena-pour", "Coffee being poured from a clay jebena into a white cup on a tray scattered with beans", "ቡና በተበተነበት ትሪ ላይ ከሸክላ ጀበና ወደ ነጭ ስኒ የሚቀዳ ቡና"),
              subtitle: t("To finish", "ለመጨረሻ"),
              title: t("Coffee from the embers", "ከፍሙ የሚመጣ ቡና"),
              description: t("Beans roasted at the table over the last of the fire, ground by hand and poured three times.", "በእሳቱ ቅሪት ላይ በጠረጴዛው አጠገብ የሚቆሉ፣ በእጅ የሚወቀጡና ሦስት ጊዜ የሚቀዱ ፍሬዎች።"),
            },
          ],
        },
        {
          type: "about",
          id: "kitchen",
          eyebrow: t("The kitchen", "ወጥ ቤቱ"),
          heading: t("A kitchen built around one fire", "በአንድ እሳት ዙሪያ የተገነባ ወጥ ቤት"),
          body: t(
            "Almost everything we serve is cooked over wood, the way the cooks who taught us cooked at home.\n\nThe menu is written on Tuesday morning, after the market, and it ends when the week's produce does.",
            "ያስተማሩን ምግብ አብሳዮች በቤታቸው እንደሚያበስሉት የምናቀርበው አብዛኛው ነገር በእንጨት እሳት ይበስላል።\n\nምግቡ የሚጻፈው ማክሰኞ ጠዋት ከገበያ በኋላ ነው፤ የሚያልቀውም የሳምንቱ ምርት ሲያልቅ ነው።",
          ),
          image: img("cafe-about-roasted-beans-pan", "Hands holding a clay pan of freshly roasted coffee beans with a metal stirrer", "አዲስ የተቆላ ቡና ያለበትን የሸክላ መጥበሻ ከብረት ማማሰያ ጋር የያዙ እጆች"),
          imageSide: "end",
        },
        {
          type: "menu",
          id: "menu",
          eyebrow: t("This season", "የዚህ ወቅት"),
          heading: t("The menu", "ምግቡ"),
          intro: t("Five courses for the table, or choose from the fire. Tell us when you book if you are fasting.", "ለገበታው አምስት ዓይነት ምግብ፣ ወይም ከእሳቱ ይምረጡ። ሲያስይዙ የሚጾሙ ከሆነ ይንገሩን።"),
          categories: [
            {
              name: t("To begin", "ለመጀመሪያ"),
              items: [
                { name: t("Ayib with herbs and honey", "አይብ ከቅጠላ ቅጠልና ከማር ጋር"), description: t("Fresh cheese, wild thyme, highland honey", "ትኩስ አይብ፣ የዱር ጤና አዳም፣ የደጋ ማር"), price: birr(650) },
                { name: t("Smoked shiro", "የተጨሰ ሽሮ"), description: t("Chickpea, smoked over wood, with crisp injera", "በእንጨት የተጨሰ ሽምብራ፣ ከደረቅ እንጀራ ጋር"), price: birr(580), tag: t("Fasting", "የጾም") },
              ],
            },
            {
              name: t("From the fire", "ከእሳቱ"),
              items: [
                { name: t("Ember tibs", "የፍም ጥብስ"), description: t("Highland beef, aged butter, rosemary", "የደጋ የበሬ ሥጋ፣ የቆየ ቅቤ፣ ጥብስ ቅጠል"), price: birr(1450) },
                { name: t("Lake fish in banana leaf", "በእንሰት ቅጠል የተጠቀለለ የሐይቅ ዓሣ"), description: t("Lake tilapia, green chilli, lemon", "የሐይቅ ቆሮሶ፣ አረንጓዴ ቃሪያ፣ ሎሚ"), price: birr(1250) },
                { name: t("Seven slow stews", "ሰባት ቀስ ብለው የበሰሉ ወጦች"), description: t("For two, with the morning's injera", "ለሁለት፣ ከጠዋቱ እንጀራ ጋር"), price: birr(1800), tag: t("Fasting", "የጾም") },
              ],
            },
            {
              name: t("To finish", "ለመጨረሻ"),
              items: [
                { name: t("Honey and teff cake", "የማርና የጤፍ ኬክ"), description: t("Warm, with spiced cream", "ሞቅ ያለ፣ ከቅመም ክሬም ጋር"), price: birr(520) },
                { name: t("Coffee from the embers", "ከፍሙ የሚመጣ ቡና"), description: t("Three rounds, roasted at the table", "ሦስት ዙር፣ በጠረጴዛው አጠገብ የሚቆላ"), price: birr(400) },
              ],
            },
            {
              name: t("The table", "ገበታው"),
              items: [{ name: t("Five courses for the table", "ለገበታው አምስት ዓይነት"), description: t("The kitchen's choice, Tuesday to Saturday", "የወጥ ቤቱ ምርጫ፣ ከማክሰኞ እስከ ቅዳሜ"), price: birr(4200), unit: t("per guest", "ለአንድ እንግዳ") }],
            },
          ],
        },
        {
          type: "gallery",
          id: "room",
          layout: "mosaic",
          eyebrow: t("The room", "አዳራሹ"),
          heading: t("Evenings at the table", "ምሽቶች በገበታው ዙሪያ"),
          images: [
            img("cafe-about-ceremony-incense", "A coffee ceremony: a jebena pouring into small cups beside smoking incense", "የቡና ሥነ ሥርዓት፦ ከዕጣን ጭስ አጠገብ ከጀበና ወደ ትናንሽ ስኒዎች የሚቀዳ ቡና"),
            img("cafe-gallery-cini-cups-tray", "Small cini coffee cups on an engraved metal tray", "በተቀረጸ የብረት ትሪ ላይ ትናንሽ የሲኒ ስኒዎች"),
            img("cafe-hero-coffee-ceremony-pour", "Coffee poured from a black clay jebena into rows of small cups set in a carved wooden chest", "ከጥቁር የሸክላ ጀበና በተቀረጸ የእንጨት ሳጥን ውስጥ በተደረደሩ ትናንሽ ስኒዎች የሚቀዳ ቡና"),
            img("cafe-gallery-bread-baskets", "Hands cutting round ceremonial bread in a woven basket among other baskets", "በሌሎች ሰፌዶች መካከል በተሸመነ ሰፌድ ውስጥ ክብ የበዓል ዳቦ የሚቆርጡ እጆች"),
          ],
        },
        {
          type: "testimonials",
          id: "guests",
          eyebrow: t("Guests", "እንግዶች"),
          heading: t("After dinner", "ከእራት በኋላ"),
          items: [
            { quote: t("The tibs came off the embers still crackling. The best meal I have had in Addis.", "ጥብሱ ከፍሙ ሲወርድ ገና ይንጣጣ ነበር። በአዲስ አበባ የበላሁት ምርጥ ምግብ።"), name: "Liya B.", role: t("Anniversary dinner", "የጋብቻ በዓል እራት") },
            { quote: t("A fasting menu that nobody at our table wanted to share.", "በገበታችን ማንም ሊያካፍል ያልፈለገው የጾም ምግብ።"), name: "Henok A.", role: t("Dinner with family", "ከቤተሰብ ጋር እራት") },
            { quote: t("Quiet, warm and unhurried. They let the evening be long.", "ጸጥ ያለ፣ ሞቅ ያለና የማይቸኩል። ምሽቱ እንዲረዝም ይፈቅዳሉ።"), name: "Marta K.", role: t("Visiting from Nairobi", "ከናይሮቢ የመጣች") },
          ],
        },
        {
          type: "cta",
          id: "reserve",
          heading: t("A table by the fire is waiting", "በእሳቱ አጠገብ ያለ ጠረጴዛ እየጠበቀዎ ነው"),
          body: t("Book a few days ahead.", "ከጥቂት ቀናት በፊት ያስይዙ።"),
          image: img("hotel-about-coffee-ceremony-host", "A host in a white dress pouring coffee from a clay jebena into rows of small cups on a carved stand", "ነጭ ልብስ የለበሰች አስተናጋጅ ከሸክላ ጀበና በተቀረጸ ማስቀመጫ ላይ በተደረደሩ ትናንሽ ስኒዎች ቡና ስትቀዳ"),
          primaryAction: reserve,
          secondaryAction: link("Call us", "ይደውሉልን", "tel:+251911000000"),
        },
      ],
    },
    {
      path: "/reserve",
      title: t("Reserve", "ያስይዙ"),
      nav: t("Reserve", "ያስይዙ"),
      description: t("Reserve a table at ESAT in Bole. Dinner Tuesday to Saturday; we confirm by phone or Telegram.", "በቦሌ በሚገኘው እሳት ጠረጴዛ ያስይዙ። እራት ከማክሰኞ እስከ ቅዳሜ፤ በስልክ ወይም በቴሌግራም እናረጋግጣለን።"),
      sections: [
        {
          type: "form",
          id: "table",
          kind: "booking",
          eyebrow: t("Reservations", "ቦታ ማስያዝ"),
          heading: t("Reserve a table", "ጠረጴዛ ያስይዙ"),
          intro: t("Tell us the evening and how many you are. We confirm by phone or Telegram within a few hours.", "ምሽቱንና ስንት እንደሆናችሁ ይንገሩን። በጥቂት ሰዓታት ውስጥ በስልክ ወይም በቴሌግራም እናረጋግጣለን።"),
          fields: [
            { name: "name", label: t("Your name", "ስምዎ"), type: "text", required: true },
            { name: "phone", label: t("Phone number", "ስልክ ቁጥር"), type: "tel", required: true },
            { name: "date", label: t("Evening", "ምሽት"), type: "date", required: true },
            { name: "time", label: t("Time", "ሰዓት"), type: "time", required: true },
            { name: "guests", label: t("Guests", "የእንግዶች ብዛት"), type: "number", required: true, min: 1, max: 20 },
            { name: "notes", label: t("Fasting, allergies or an occasion?", "ጾም፣ አለርጂ ወይም ልዩ ቀን?"), type: "textarea" },
          ],
          submitLabel: t("Request the table", "ጠረጴዛውን ጠይቅ"),
          successMessage: t("Thank you. We will confirm your table shortly.", "እናመሰግናለን። ጠረጴዛዎን በቅርቡ እናረጋግጣለን።"),
        },
        { type: "contact", id: "contact", eyebrow: t("Find us", "ያግኙን"), heading: t("Dinner, Tuesday to Saturday", "እራት፣ ከማክሰኞ እስከ ቅዳሜ"), intro: t("For groups of more than eight, call us.", "ከስምንት በላይ ለሆኑ ቡድኖች ይደውሉልን።") },
        { type: "map", id: "map", heading: t("Find us", "ያግኙን") },
      ],
    },
  ],
});
