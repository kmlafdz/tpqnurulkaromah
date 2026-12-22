import type { GameDifficulty } from '@/lib/islamicQuizBank';

export interface JuzAmmaVerse {
  number: number;
  arabic: string;
  latin: string;
  translation: string;
}

export interface JuzAmmaSurah {
  id: string;
  surahNumber: number;
  name: string;
  arabicName: string;
  difficulty: GameDifficulty;
  verses: JuzAmmaVerse[];
}

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicNumber(num: number): string {
  return String(num)
    .split('')
    .map((ch) => ARABIC_DIGITS[Number(ch)] ?? ch)
    .join('');
}

export const JUZ_AMMA_BANK: JuzAmmaSurah[] = [
  // ── MUDAH (3 - 5 Ayat): 8 Surat ──────────────────────────────────────────
  {
    id: 'al-kautsar',
    surahNumber: 108,
    name: 'Al-Kautsar',
    arabicName: 'الكوثر',
    difficulty: 'mudah',
    verses: [
      { number: 1, arabic: 'إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ', latin: 'Innā a‘ṭainākal-kauṡar', translation: 'Sungguh, Kami telah memberimu nikmat yang banyak.' },
      { number: 2, arabic: 'فَصَلِّ لِرَبِّكَ وَانْحَرْ', latin: 'Fa ṣalli lirabbika wanḥar', translation: 'Maka laksanakanlah shalat karena Tuhanmu, dan berkurbanlah.' },
      { number: 3, arabic: 'إِنَّ شَانِئَكَ هُوَ الْأَبْتَرُ', latin: 'Inna syāni’aka huwal-abtar', translation: 'Sungguh, orang yang membencimu dialah yang terputus.' },
    ],
  },
  {
    id: 'al-asr',
    surahNumber: 103,
    name: 'Al-Asr',
    arabicName: 'العصر',
    difficulty: 'mudah',
    verses: [
      { number: 1, arabic: 'وَالْعَصْرِ', latin: 'Wal-‘aṣr', translation: 'Demi masa.' },
      { number: 2, arabic: 'إِنَّ الْإِنْسَانَ لَفِي خُسْرٍ', latin: 'Innal-insāna lafī khusr', translation: 'Sungguh, manusia berada dalam kerugian.' },
      { number: 3, arabic: 'إِلَّا الَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ وَتَوَاصَوْا بِالْحَقِّ وَتَوَاصَوْا بِالصَّبْرِ', latin: 'Illallażīna āmanū wa ‘amiluṣ-ṣāliḥāti wa tawāṣau bil-ḥaqqi wa tawāṣau biṣ-ṣabr', translation: 'Kecuali orang beriman, beramal shalih, saling menasihati dalam kebenaran dan kesabaran.' },
    ],
  },
  {
    id: 'an-nasr',
    surahNumber: 110,
    name: 'An-Nasr',
    arabicName: 'النصر',
    difficulty: 'mudah',
    verses: [
      { number: 1, arabic: 'إِذَا جَاءَ نَصْرُ اللَّهِ وَالْفَتْحُ', latin: 'Iżā jā’a naṣrullāhi wal-fatḥ', translation: 'Apabila telah datang pertolongan Allah dan kemenangan.' },
      { number: 2, arabic: 'وَرَأَيْتَ النَّاسَ يَدْخُلُونَ فِي دِينِ اللَّهِ أَفْوَاجًا', latin: 'Wa ra’aitan-nāsa yadkhulūna fī dīnillāhi afwājā', translation: 'Dan engkau melihat manusia berbondong-bondong masuk agama Allah.' },
      { number: 3, arabic: 'فَسَبِّحْ بِحَمْدِ رَبِّكَ وَاسْتَغْفِرْهُ ۚ إِنَّهُ كَانَ تَوَّابًا', latin: 'Fasabbiḥ biḥamdi rabbika wastagfirh, innahū kāna tawwābā', translation: 'Maka bertasbihlah dengan memuji Tuhanmu dan mohon ampunlah, sungguh Dia Maha Penerima taubat.' },
    ],
  },
  {
    id: 'al-ikhlas',
    surahNumber: 112,
    name: 'Al-Ikhlas',
    arabicName: 'الإخلاص',
    difficulty: 'mudah',
    verses: [
      { number: 1, arabic: 'قُلْ هُوَ اللَّهُ أَحَدٌ', latin: 'Qul huwallāhu aḥad', translation: 'Katakanlah, Dialah Allah Yang Maha Esa.' },
      { number: 2, arabic: 'اللَّهُ الصَّمَدُ', latin: 'Allāhuṣ-ṣamad', translation: 'Allah tempat meminta segala sesuatu.' },
      { number: 3, arabic: 'لَمْ يَلِدْ وَلَمْ يُولَدْ', latin: 'Lam yalid wa lam yūlad', translation: 'Dia tidak beranak dan tidak pula diperanakkan.' },
      { number: 4, arabic: 'وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ', latin: 'Wa lam yakul lahū kufuwan aḥad', translation: 'Dan tidak ada sesuatu yang setara dengan Dia.' },
    ],
  },
  {
    id: 'quraisy',
    surahNumber: 106,
    name: 'Quraisy',
    arabicName: 'قريش',
    difficulty: 'mudah',
    verses: [
      { number: 1, arabic: 'لِإِيلَافِ قُرَيْشٍ', latin: 'Li’īlāfi quraisyi', translation: 'Karena kebiasaan orang-orang Quraisy.' },
      { number: 2, arabic: 'إِيلَافِهِمْ رِحْلَةَ الشِّتَاءِ وَالصَّيْفِ', latin: 'Īlāfihim riḥlatasy-syitā’i waṣ-ṣaif', translation: 'Kebiasaan mereka bepergian pada musim dingin dan musim panas.' },
      { number: 3, arabic: 'فَلْيَعْبُدُوا رَبَّ هَٰذَا الْبَيْتِ', latin: 'Falya‘budū rabba hāżal-bait', translation: 'Maka hendaklah mereka menyembah Tuhan pemilik rumah ini (Ka‘bah).' },
      { number: 4, arabic: 'الَّذِي أَطْعَمَهُمْ مِنْ جُوعٍ وَآمَنَهُمْ مِنْ خَوْفٍ', latin: 'Allażī aṭ‘amahum min jū‘iw wa āmanahum min khauf', translation: 'Yang telah memberi makanan dari lapar dan mengamankan dari rasa takut.' },
    ],
  },
  {
    id: 'al-falaq',
    surahNumber: 113,
    name: 'Al-Falaq',
    arabicName: 'الفلق',
    difficulty: 'mudah',
    verses: [
      { number: 1, arabic: 'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ', latin: 'Qul a‘ūżu birabbil-falaq', translation: 'Katakanlah, aku berlindung kepada Tuhan yang menguasai subuh.' },
      { number: 2, arabic: 'مِنْ شَرِّ مَا خَلَقَ', latin: 'Min syarri mā khalaq', translation: 'Dari kejahatan makhluk yang Dia ciptakan.' },
      { number: 3, arabic: 'وَمِنْ شَرِّ غَاسِقٍ إِذَا وَقَبَ', latin: 'Wa min syarri gāsiqin iżā waqab', translation: 'Dan dari kejahatan malam apabila telah gelap gulita.' },
      { number: 4, arabic: 'وَمِنْ شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ', latin: 'Wa min syarrin-naffāṡāti fil-‘uqad', translation: 'Dan dari kejahatan para penyihir yang meniup pada buhul-buhul.' },
      { number: 5, arabic: 'وَمِنْ شَرِّ حَاسِدٍ إِذَا حَسَدَ', latin: 'Wa min syarri ḥāsidin iżā ḥasad', translation: 'Dan dari kejahatan orang yang dengki apabila ia dengki.' },
    ],
  },
  {
    id: 'al-lahab',
    surahNumber: 111,
    name: 'Al-Lahab',
    arabicName: 'المسد',
    difficulty: 'mudah',
    verses: [
      { number: 1, arabic: 'تَبَّتْ يَدَا أَبِي لَهَبٍ وَتَبَّ', latin: 'Tabbat yadā abī lahabiw wa tabb', translation: 'Binasalah kedua tangan Abu Lahab dan benar-benar binasa dia.' },
      { number: 2, arabic: 'مَا أَغْنَىٰ عَنْهُ مَالُهُ وَمَا كَسَبَ', latin: 'Mā agnā ‘anhu māluhū wa mā kasab', translation: 'Tidaklah berguna baginya hartanya dan apa yang dia usahakan.' },
      { number: 3, arabic: 'سَيَصْلَىٰ نَارًا ذَاتَ لَهَبٍ', latin: 'Sayaṣlā nāran żāta lahab', translation: 'Kelak dia akan masuk ke dalam api yang bergejolak.' },
      { number: 4, arabic: 'وَامْرَأَتُهُ حَمَّالَةَ الْحَطَبِ', latin: 'Wamra’atuhū ḥammālatal-ḥaṭab', translation: 'Dan begitu pula istrinya, pembawa kayu bakar.' },
      { number: 5, arabic: 'فِي جِيدِهَا حَبْلٌ مِنْ مَسَدٍ', latin: 'Fī jīdihā ḥablum mim masad', translation: 'Di lehernya ada tali dari sabut yang dipintal.' },
    ],
  },
  {
    id: 'al-fil',
    surahNumber: 105,
    name: 'Al-Fil',
    arabicName: 'الفيل',
    difficulty: 'mudah',
    verses: [
      { number: 1, arabic: 'أَلَمْ تَرَ كَيْفَ فَعَلَ رَبُّكَ بِأَصْحَابِ الْفِيلِ', latin: 'Alam tara kaifa fa‘ala rabbuka bi’aṣḥābil-fīl', translation: 'Tidakkah engkau perhatikan bagaimana Tuhanmu bertindak terhadap pasukan bergajah?' },
      { number: 2, arabic: 'أَلَمْ يَجْعَلْ كَيْدَهُمْ فِي تَضْلِيلٍ', latin: 'Alam yaj‘al kaidahum fī taḍlīl', translation: 'Bukankah Dia telah menjadikan tipu daya mereka sia-sia?' },
      { number: 3, arabic: 'وَأَرْسَلَ عَلَيْهِمْ طَيْرًا أَبَابِيلَ', latin: 'Wa arsala ‘alaihim ṭairan abābīl', translation: 'Dan Dia mengirimkan kepada mereka burung yang berbondong-bondong.' },
      { number: 4, arabic: 'تَرْمِيهِمْ بِحِجَارَةٍ مِنْ سِجِّيلٍ', latin: 'Tarmīhim biḥijāratim min sijjīl', translation: 'Yang melempari mereka dengan batu dari tanah liat yang dibakar.' },
      { number: 5, arabic: 'فَجَعَلَهُمْ كَعَصْفٍ مَأْكُولٍ', latin: 'Fa ja‘alahum ka‘aṣfim ma’kūl', translation: 'Sehingga mereka dijadikan-Nya seperti daun-daun yang dimakan ulat.' },
    ],
  },

  // ── SEDANG (6 - 8 Ayat): 8 Surat ─────────────────────────────────────────
  {
    id: 'an-nas',
    surahNumber: 114,
    name: 'An-Nas',
    arabicName: 'الناس',
    difficulty: 'sedang',
    verses: [
      { number: 1, arabic: 'قُلْ أَعُوذُ بِرَبِّ النَّاسِ', latin: 'Qul a‘ūżu birabbin-nās', translation: 'Katakanlah, aku berlindung kepada Tuhannya manusia.' },
      { number: 2, arabic: 'مَلِكِ النَّاسِ', latin: 'Malikin-nās', translation: 'Raja manusia.' },
      { number: 3, arabic: 'إِلَٰهِ النَّاسِ', latin: 'Ilāhin-nās', translation: 'Sembahan manusia.' },
      { number: 4, arabic: 'مِنْ شَرِّ الْوَسْوَاسِ الْخَنَّاسِ', latin: 'Min syarril-waswāsil-khannās', translation: 'Dari kejahatan bisikan setan yang bersembunyi.' },
      { number: 5, arabic: 'الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ', latin: 'Allażī yuwaswisu fī ṣudūrin-nās', translation: 'Yang membisikkan kejahatan ke dalam dada manusia.' },
      { number: 6, arabic: 'مِنَ الْجِنَّةِ وَالنَّاسِ', latin: 'Minal-jinnati wan-nās', translation: 'Dari golongan jin dan manusia.' },
    ],
  },
  {
    id: 'al-kafirun',
    surahNumber: 109,
    name: 'Al-Kafirun',
    arabicName: 'الكافرون',
    difficulty: 'sedang',
    verses: [
      { number: 1, arabic: 'قُلْ يَا أَيُّهَا الْكَافِرُونَ', latin: 'Qul yā ayyuhal-kāfirūn', translation: 'Katakanlah, wahai orang-orang kafir.' },
      { number: 2, arabic: 'لَا أَعْبُدُ مَا تَعْبُدُونَ', latin: 'Lā a‘budu mā ta‘budūn', translation: 'Aku tidak akan menyembah apa yang kamu sembah.' },
      { number: 3, arabic: 'وَلَا أَنْتُمْ عَابِدُونَ مَا أَعْبُدُ', latin: 'Wa lā antum ‘ābidūna mā a‘bud', translation: 'Dan kamu bukan penyembah apa yang aku sembah.' },
      { number: 4, arabic: 'وَلَا أَنَا عَابِدٌ مَا عَبَدْتُمْ', latin: 'Wa lā ana ‘ābidum mā ‘abadtum', translation: 'Dan aku tidak pernah menjadi penyembah apa yang kamu sembah.' },
      { number: 5, arabic: 'وَلَا أَنْتُمْ عَابِدُونَ مَا أَعْبُدُ', latin: 'Wa lā antum ‘ābidūna mā a‘bud', translation: 'Dan kamu tidak pernah pula menjadi penyembah apa yang aku sembah.' },
      { number: 6, arabic: 'لَكُمْ دِينُكُمْ وَلِيَ دِينِ', latin: 'Lakum dīnukum wa liya dīn', translation: 'Untukmu agamamu, dan untukku agamaku.' },
    ],
  },
  {
    id: 'al-maun',
    surahNumber: 107,
    name: "Al-Ma'un",
    arabicName: 'الماعون',
    difficulty: 'sedang',
    verses: [
      { number: 1, arabic: 'أَرَأَيْتَ الَّذِي يُكَذِّبُ بِالدِّينِ', latin: 'Ara’aitallażī yukażżibu bid-dīn', translation: 'Tahukah kamu orang yang mendustakan agama?' },
      { number: 2, arabic: 'فَذَٰلِكَ الَّذِي يَدُعُّ الْيَتِيمَ', latin: 'Fa żālikallażī yadu‘‘ul-yatīm', translation: 'Maka itulah orang yang menghardik anak yatim.' },
      { number: 3, arabic: 'وَلَا يَحُضُّ عَلَىٰ طَعَامِ الْمِسْكِينِ', latin: 'Wa lā yaḥuḍḍu ‘alā ṭa‘āmil-miskīn', translation: 'Dan tidak mendorong memberi makan orang miskin.' },
      { number: 4, arabic: 'فَوَيْلٌ لِلْمُصَلِّينَ', latin: 'Fawailul lil-muṣallīn', translation: 'Maka celakalah orang yang shalat.' },
      { number: 5, arabic: 'الَّذِينَ هُمْ عَنْ صَلَاتِهِمْ سَاهُونَ', latin: 'Allażīna hum ‘an ṣalātihim sāhūn', translation: 'Yaitu orang-orang yang lalai terhadap shalatnya.' },
      { number: 6, arabic: 'الَّذِينَ هُمْ يُرَاءُونَ', latin: 'Allażīna hum yurā’ūn', translation: 'Yang berbuat riya (ingin dipuji).' },
      { number: 7, arabic: 'وَيَمْنَعُونَ الْمَاعُونَ', latin: 'Wa yamna‘ūnal-mā‘ūn', translation: 'Dan enggan memberikan bantuan.' },
    ],
  },
  {
    id: 'al-qadr',
    surahNumber: 97,
    name: 'Al-Qadr',
    arabicName: 'القدر',
    difficulty: 'sedang',
    verses: [
      { number: 1, arabic: 'إِنَّا أَنْزَلْنَاهُ فِي لَيْلَةِ الْقَدْرِ', latin: 'Innā anzalnāhu fī lailatil-qadr', translation: 'Sesungguhnya Kami telah menurunkannya (Al-Quran) pada malam kemuliaan.' },
      { number: 2, arabic: 'وَمَا أَدْرَاكَ مَا لَيْلَةُ الْقَدْرِ', latin: 'Wa mā adrāka mā lailatul-qadr', translation: 'Dan tahukah kamu apakah malam kemuliaan itu?' },
      { number: 3, arabic: 'لَيْلَةُ الْقَدْرِ خَيْرٌ مِنْ أَلْفِ شَهْرٍ', latin: 'Lailatul-qadri khairum min alfi syahr', translation: 'Malam kemuliaan itu lebih baik daripada seribu bulan.' },
      { number: 4, arabic: 'تَنَزَّلُ الْمَلَائِكَةُ وَالرُّوحُ فِيهَا بِإِذْنِ رَبِّهِمْ مِنْ كُلِّ أَمْرٍ', latin: 'Tanazzalul-malā’ikatu war-rūḥu fīhā bi’iżni rabbihim min kulli amr', translation: 'Pada malam itu turun para malaikat dan Jibril dengan izin Tuhannya untuk mengatur segala urusan.' },
      { number: 5, arabic: 'سَلَامٌ هِيَ حَتَّىٰ مَطْلَعِ الْفَجْرِ', latin: 'Salāmun hiya ḥattā maṭla‘il-fajr', translation: 'Sejahteralah malam itu sampai terbit fajar.' },
    ],
  },
  {
    id: 'at-tin',
    surahNumber: 95,
    name: 'At-Tin',
    arabicName: 'التين',
    difficulty: 'sedang',
    verses: [
      { number: 1, arabic: 'وَالتِّينِ وَالزَّيْتُونِ', latin: 'Wat-tīni waz-zaitūn', translation: 'Demi buah Tin dan buah Zaitun.' },
      { number: 2, arabic: 'وَطُورِ سِينِينَ', latin: 'Wa ṭūri sīnīn', translation: 'Demi gunung Sinai.' },
      { number: 3, arabic: 'وَهَٰذَا الْبَلَدِ الْأَمِينِ', latin: 'Wa hāżal-baladil-amīn', translation: 'Dan demi negeri (Makkah) yang aman ini.' },
      { number: 4, arabic: 'لَقَدْ خَلَقْنَا الْإِنْسَانَ فِي أَحْسَنِ تَقْوِيمٍ', latin: 'Laqad khalaqnal-insāna fī aḥsani taqwīm', translation: 'Sungguh, Kami telah menciptakan manusia dalam bentuk sebaik-baiknya.' },
      { number: 5, arabic: 'ثُمَّ رَدَدْنَاهُ أَسْفَلَ سَافِلِينَ', latin: 'Ṡumma radadnāhu asfala sāfilīn', translation: 'Kemudian Kami kembalikan dia ke tempat yang serendah-rendahnya.' },
      { number: 6, arabic: 'إِلَّا الَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ فَلَهُمْ أَجْرٌ غَيْرُ مَمْنُونٍ', latin: 'Illallażīna āmanū wa ‘amiluṣ-ṣāliḥāti falahum ajrun gairu mamnūn', translation: 'Kecuali orang beriman dan beramal shalih, bagi mereka pahala tiada putus.' },
      { number: 7, arabic: 'فَمَا يُكَذِّبُكَ بَعْدُ بِالدِّينِ', latin: 'Famā yukażżibuka ba‘du bid-dīn', translation: 'Maka apa yang menyebabkan mereka mendustakan hari pembalasan?' },
      { number: 8, arabic: 'أَلَيْسَ اللَّهُ بِأَحْكَمِ الْحَاكِمِينَ', latin: 'Alaisallāhu bi’aḥkamil-ḥākimīn', translation: 'Bukankah Allah hakim yang paling adil?' },
    ],
  },
  {
    id: 'al-insyirah',
    surahNumber: 94,
    name: 'Al-Insyirah',
    arabicName: 'الشرح',
    difficulty: 'sedang',
    verses: [
      { number: 1, arabic: 'أَلَمْ نَشْرَحْ لَكَ صَدْرَكَ', latin: 'Alam nasyraḥ laka ṣadrak', translation: 'Bukankah Kami telah melapangkan dadamu?' },
      { number: 2, arabic: 'وَوَضَعْنَا عَنْكَ وِزْرَكَ', latin: 'Wa waḍa‘nā ‘anka wizrak', translation: 'Dan Kami pun telah menurunkan bebanmu darimu.' },
      { number: 3, arabic: 'الَّذِي أَنْقَضَ ظَهْرَكَ', latin: 'Allażī anqaḍa ẓahrak', translation: 'Yang memberatkan punggungmu.' },
      { number: 4, arabic: 'وَرَفَعْنَا لَكَ ذِكْرَكَ', latin: 'Wa rafa‘nā laka żikrak', translation: 'Dan Kami tinggikan sebutan namamu bagimu.' },
      { number: 5, arabic: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا', latin: 'Fa inna ma‘al-‘usri yusrā', translation: 'Maka sesungguhnya bersama kesulitan ada kemudahan.' },
      { number: 6, arabic: 'إِنَّ مَعَ الْعُسْرِ يُسْرًا', latin: 'Inna ma‘al-‘usri yusrā', translation: 'Sesungguhnya bersama kesulitan ada kemudahan.' },
      { number: 7, arabic: 'فَإِذَا فَرَغْتَ فَانْصَبْ', latin: 'Fa iżā faragta fanṣab', translation: 'Maka apabila engkau telah selesai dari satu urusan, tetaplah bekerja keras.' },
      { number: 8, arabic: 'وَإِلَىٰ رَبِّكَ فَارْغَبْ', latin: 'Wa ilā rabbika fargab', translation: 'Dan hanya kepada Tuhanmulah engkau berharap.' },
    ],
  },
  {
    id: 'at-takatsur',
    surahNumber: 102,
    name: 'At-Takatsur',
    arabicName: 'التكاثر',
    difficulty: 'sedang',
    verses: [
      { number: 1, arabic: 'أَلْهَاكُمُ التَّكَاثُرُ', latin: 'Alhākumut-takāṡur', translation: 'Bermegah-megahan telah melalaikan kamu.' },
      { number: 2, arabic: 'حَتَّىٰ زُرْتُمُ الْمَقَابِرَ', latin: 'Ḥattā zurtumul-maqābir', translation: 'Sampai kamu masuk ke dalam kubur.' },
      { number: 3, arabic: 'كَلَّا سَوْفَ تَعْلَمُونَ', latin: 'Kallā saufa ta‘lamūn', translation: 'Sekali-kali tidak! Kelak kamu akan mengetahui.' },
      { number: 4, arabic: 'ثُمَّ كَلَّا سَوْفَ تَعْلَمُونَ', latin: 'Ṡumma kallā saufa ta‘lamūn', translation: 'Kemudian sekali-kali tidak! Kelak kamu akan mengetahui.' },
      { number: 5, arabic: 'كَلَّا لَوْ تَعْلَمُونَ عِلْمَ الْيَقِينِ', latin: 'Kallā lau ta‘lamūna ‘ilmal-yaqīn', translation: 'Sekali-kali tidak! Sekiranya kamu mengetahui dengan pasti.' },
      { number: 6, arabic: 'لَتَرَوُنَّ الْجَحِيمَ', latin: 'Latarawunnal-jaḥīm', translation: 'Niscaya kamu benar-benar akan melihat neraka Jahim.' },
      { number: 7, arabic: 'ثُمَّ لَتَرَوُنَّهَا عَيْنَ الْيَقِينِ', latin: 'Ṡumma latarawunnahā ‘ainal-yaqīn', translation: 'Kemudian kamu benar-benar akan melihatnya dengan mata kepala sendiri.' },
      { number: 8, arabic: 'ثُمَّ لَتُسْأَلُنَّ يَوْمَئِذٍ عَنِ النَّعِيمِ', latin: 'Ṡumma latus’alunna yauma’iżin ‘anin-na‘īm', translation: 'Kemudian kamu benar-benar akan ditanya pada hari itu tentang kenikmatan.' },
    ],
  },
  {
    id: 'az-zalzalah',
    surahNumber: 99,
    name: 'Az-Zalzalah',
    arabicName: 'الزلزلة',
    difficulty: 'sedang',
    verses: [
      { number: 1, arabic: 'إِذَا زُلْزِلَتِ الْأَرْضُ زِلْزَالَهَا', latin: 'Iżā zulzilatil-arḍu zilzālahā', translation: 'Apabila bumi diguncangkan dengan guncangan yang dahsyat.' },
      { number: 2, arabic: 'وَأَخْرَجَتِ الْأَرْضُ أَثْقَالَهَا', latin: 'Wa akhrajatil-arḍu aṡqālahā', translation: 'Dan bumi telah mengeluarkan beban-beban beratnya.' },
      { number: 3, arabic: 'وَقَالَ الْإِنْسَانُ مَا لَهَا', latin: 'Wa qālal-insānu mā lahā', translation: 'Dan manusia bertanya, apa yang terjadi pada bumi ini?' },
      { number: 4, arabic: 'يَوْمَئِذٍ تُحَدِّثُ أَخْبَارَهَا', latin: 'Yauma’iżin tuḥaddiṡu akhbārahā', translation: 'Pada hari itu bumi menyampaikan beritanya.' },
      { number: 5, arabic: 'بِأَنَّ رَبَّكَ أَوْحَىٰ لَهَا', latin: 'Bi’anna rabbaka auḥā lahā', translation: 'Karena sesungguhnya Tuhanmu telah memerintahkan kepadanya.' },
      { number: 6, arabic: 'يَوْمَئِذٍ يَصْدُرُ النَّاسُ أَشْتَاتًا لِيُرَوْا أَعْمَالَهُمْ', latin: 'Yauma’iżiy yaṣdurun-nāsu asytātal liyurau a‘mālahum', translation: 'Pada hari itu manusia keluar berkelompok untuk diperlihatkan amal mereka.' },
      { number: 7, arabic: 'فَمَنْ يَعْمَلْ مِثْقَالَ ذَرَّةٍ خَيْرًا يَرَهُ', latin: 'Famay ya‘mal miṡqāla żarratin khairay yarah', translation: 'Maka barangsiapa mengerjakan kebaikan seberat zarrah, niscaya dia melihatnya.' },
      { number: 8, arabic: 'وَمَنْ يَعْمَلْ مِثْقَالَ ذَرَّةٍ شَرًّا يَرَهُ', latin: 'Wa may ya‘mal miṡqāla żarratin syarray yarah', translation: 'Dan barangsiapa mengerjakan kejahatan seberat zarrah, niscaya dia melihatnya.' },
    ],
  },

  // ── SULIT (9 - 11 Ayat, Teks Arab Saja): 4 Surat ─────────────────────────
  {
    id: 'al-humazah',
    surahNumber: 104,
    name: 'Al-Humazah',
    arabicName: 'الهمزة',
    difficulty: 'sulit',
    verses: [
      { number: 1, arabic: 'وَيْلٌ لِكُلِّ هُمَزَةٍ لُمَزَةٍ', latin: 'Wailul likulli humazatil lumazah', translation: 'Celakalah bagi setiap pengumpat dan pencela.' },
      { number: 2, arabic: 'الَّذِي جَمَعَ مَالًا وَعَدَّدَهُ', latin: 'Allażī jama‘a mālaw wa ‘addadah', translation: 'Yang mengumpulkan harta dan menghitung-hitungnya.' },
      { number: 3, arabic: 'يَحْسَبُ أَنَّ مَالَهُ أَخْلَدَهُ', latin: 'Yaḥsabu anna mālahū akhladah', translation: 'Dia mengira bahwa hartanya dapat mengekalkannya.' },
      { number: 4, arabic: 'كَلَّا ۖ لَيُنْبَذَنَّ فِي الْحُطَمَةِ', latin: 'Kallā layumbażanna fil-ḥuṭamah', translation: 'Sekali-kali tidak! Pasti dia akan dilemparkan ke dalam Hutamah.' },
      { number: 5, arabic: 'وَمَا أَدْرَاكَ مَا الْحُطَمَةُ', latin: 'Wa mā adrāka mal-ḥuṭamah', translation: 'Dan tahukah kamu apakah Hutamah itu?' },
      { number: 6, arabic: 'نَارُ اللَّهِ الْمُوقَدَةُ', latin: 'Nārullāhil-mūqadah', translation: 'Yaitu api Allah yang dinyalakan.' },
      { number: 7, arabic: 'الَّتِي تَطَّلِعُ عَلَى الْأَفْئِدَةِ', latin: 'Allatī taṭṭali‘u ‘alal-af’idah', translation: 'Yang membakar sampai ke hati.' },
      { number: 8, arabic: 'إِنَّهَا عَلَيْهِمْ مُؤْصَدَةٌ', latin: 'Innahā ‘alaihim mu’ṣadah', translation: 'Sungguh, api itu ditutup rapat atas diri mereka.' },
      { number: 9, arabic: 'فِي عَمَدٍ مُمَدَّدَةٍ', latin: 'Fī ‘amadim mumaddadah', translation: 'Diikat pada tiang-tiang yang panjang.' },
    ],
  },
  {
    id: 'ad-duha',
    surahNumber: 93,
    name: 'Ad-Duha',
    arabicName: 'الضحى',
    difficulty: 'sulit',
    verses: [
      { number: 1, arabic: 'وَالضُّحَىٰ', latin: 'Waḍ-ḍuḥā', translation: 'Demi waktu dhuha.' },
      { number: 2, arabic: 'وَاللَّيْلِ إِذَا سَجَىٰ', latin: 'Wal-laili iżā sajā', translation: 'Dan demi malam apabila telah sunyi.' },
      { number: 3, arabic: 'مَا وَدَّعَكَ رَبُّكَ وَمَا قَلَىٰ', latin: 'Mā wadda‘aka rabbuka wa mā qalā', translation: 'Tuhanmu tidak meninggalkan engkau dan tidak pula membencimu.' },
      { number: 4, arabic: 'وَلَلْآخِرَةُ خَيْرٌ لَكَ مِنَ الْأُولَىٰ', latin: 'Wa lal-ākhiratu khairul laka minal-ūlā', translation: 'Dan sungguh, yang kemudian itu lebih baik bagimu daripada yang permulaan.' },
      { number: 5, arabic: 'وَلَسَوْفَ يُعْطِيكَ رَبُّكَ فَتَرْضَىٰ', latin: 'Wa lasaufa yu‘ṭīka rabbuka fatarḍā', translation: 'Dan kelak Tuhanmu pasti memberikan karunia-Nya kepadamu sehingga engkau puas.' },
      { number: 6, arabic: 'أَلَمْ يَجِدْكَ يَتِيمًا فَآوَىٰ', latin: 'Alam yajidka yatīman fa’āwā', translation: 'Bukankah Dia mendapatimu sebagai anak yatim, lalu Dia melindungi?' },
      { number: 7, arabic: 'وَوَجَدَكَ ضَالًّا فَهَدَىٰ', latin: 'Wa wajadaka ḍāllan fahadā', translation: 'Dan Dia mendapatimu bingung, lalu Dia memberi petunjuk.' },
      { number: 8, arabic: 'وَوَجَدَكَ عَائِلًا فَأَغْنَىٰ', latin: 'Wa wajadaka ‘ā’ilan fa agnā', translation: 'Dan Dia mendapatimu kekurangan, lalu Dia memberi kecukupan.' },
      { number: 9, arabic: 'فَأَمَّا الْيَتِيمَ فَلَا تَقْهَرْ', latin: 'Fa ammal-yatīma falā taqhar', translation: 'Maka terhadap anak yatim janganlah engkau berlaku sewenang-wenang.' },
      { number: 10, arabic: 'وَأَمَّا السَّائِلَ فَلَا تَنْهَرْ', latin: 'Wa ammas-sā’ila falā tanhar', translation: 'Dan terhadap orang yang meminta-minta janganlah engkau menghardik.' },
      { number: 11, arabic: 'وَأَمَّا بِنِعْمَةِ رَبِّكَ فَحَدِّثْ', latin: 'Wa ammā bini‘mati rabbika faḥaddiṡ', translation: 'Dan terhadap nikmat Tuhanmu hendaklah engkau nyatakan dengan bersyukur.' },
    ],
  },
  {
    id: 'al-qariah',
    surahNumber: 101,
    name: "Al-Qari'ah",
    arabicName: 'القارعة',
    difficulty: 'sulit',
    verses: [
      { number: 1, arabic: 'الْقَارِعَةُ', latin: 'Al-qāri‘ah', translation: 'Hari Kiamat.' },
      { number: 2, arabic: 'مَا الْقَارِعَةُ', latin: 'Mal-qāri‘ah', translation: 'Apakah hari Kiamat itu?' },
      { number: 3, arabic: 'وَمَا أَدْرَاكَ مَا الْقَارِعَةُ', latin: 'Wa mā adrāka mal-qāri‘ah', translation: 'Dan tahukah kamu apakah hari Kiamat itu?' },
      { number: 4, arabic: 'يَوْمَ يَكُونُ النَّاسُ كَالْفَرَاشِ الْمَبْثُوثِ', latin: 'Yauma yakūnun-nāsu kal-farāsyil-mabṡūṡ', translation: 'Pada hari itu manusia seperti laron yang beterbangan.' },
      { number: 5, arabic: 'وَتَكُونُ الْجِبَالُ كَالْعِهْنِ الْمَنْفُوشِ', latin: 'Wa takūnul-jibālu kal-‘ihnil-manfūsy', translation: 'Dan gunung-gunung seperti bulu yang dihambur-hamburkan.' },
      { number: 6, arabic: 'فَأَمَّا مَنْ ثَقُلَتْ مَوَازِينُهُ', latin: 'Fa ammā man ṡaqulat mawāzīnuh', translation: 'Maka barangsiapa berat timbangan kebaikannya.' },
      { number: 7, arabic: 'فَهُوَ فِي عِيشَةٍ رَاضِيَةٍ', latin: 'Fahuwa fī ‘īsyatir rāḍiyah', translation: 'Maka dia berada dalam kehidupan yang memuaskan.' },
      { number: 8, arabic: 'وَأَمَّا مَنْ خَفَّتْ مَوَازِينُهُ', latin: 'Wa ammā man khaffat mawāzīnuh', translation: 'Dan barangsiapa ringan timbangan kebaikannya.' },
      { number: 9, arabic: 'فَأُمُّهُ هَاوِيَةٌ', latin: 'Fa ummuhū hāwiyah', translation: 'Maka tempat kembalinya adalah neraka Hawiyah.' },
      { number: 10, arabic: 'وَمَا أَدْرَاكَ مَا هِيَهْ', latin: 'Wa mā adrāka mā hiyah', translation: 'Dan tahukah kamu apakah neraka Hawiyah itu?' },
      { number: 11, arabic: 'نَارٌ حَامِيَةٌ', latin: 'Nārun ḥāmiyah', translation: 'Yaitu api yang sangat panas.' },
    ],
  },
  {
    id: 'al-adiyat',
    surahNumber: 100,
    name: "Al-'Adiyat",
    arabicName: 'العاديات',
    difficulty: 'sulit',
    verses: [
      { number: 1, arabic: 'وَالْعَادِيَاتِ ضَبْحًا', latin: 'Wal-‘ādiyāti ḍabḥā', translation: 'Demi kuda perang yang berlari kencang terengah-engah.' },
      { number: 2, arabic: 'فَالْمُورِيَاتِ قَدْحًا', latin: 'Fal-mūriyāti qadḥā', translation: 'Dan kuda yang memercikkan bunga api dengan pukulan kuku kakinya.' },
      { number: 3, arabic: 'فَالْمُغِيرَاتِ صُبْحًا', latin: 'Fal-mugīrāti ṣubḥā', translation: 'Dan kuda yang menyerang dengan tiba-tiba pada waktu pagi.' },
      { number: 4, arabic: 'فَأَثَرْنَ بِهِ نَقْعًا', latin: 'Fa aṡarna bihī naq‘ā', translation: 'Sehingga menerbangkan debu.' },
      { number: 5, arabic: 'فَوَسَطْنَ بِهِ جَمْعًا', latin: 'Fawasaṭna bihī jam‘ā', translation: 'Lalu menyerbu ke tengah-tengah kumpulan musuh.' },
      { number: 6, arabic: 'إِنَّ الْإِنْسَانَ لِرَبِّهِ لَكَنُودٌ', latin: 'Innal-insāna lirabbihī lakanūd', translation: 'Sungguh, manusia itu sangat ingkar kepada Tuhannya.' },
      { number: 7, arabic: 'وَإِنَّهُ عَلَىٰ ذَٰلِكَ لَشَهِيدٌ', latin: 'Wa innahū ‘alā żālika lasyahīd', translation: 'Dan sesungguhnya dia menyaksikan keingkarannya itu.' },
      { number: 8, arabic: 'وَإِنَّهُ لِحُبِّ الْخَيْرِ لَشَدِيدٌ', latin: 'Wa innahū liḥubbil-khairi lasyadīd', translation: 'Dan sesungguhnya cintanya kepada harta benar-benar berlebihan.' },
      { number: 9, arabic: 'أَفَلَا يَعْلَمُ إِذَا بُعْثِرَ مَا فِي الْقُبُورِ', latin: 'Afalā ya‘lamu iżā bu‘ṡira mā fil-qubūr', translation: 'Maka tidakkah dia mengetahui apabila apa yang di kubur dibangkitkan?' },
      { number: 10, arabic: 'وَحُصِّلَ مَا فِي الصُّدُورِ', latin: 'Wa ḥuṣṣila mā fiṣ-ṣudūr', translation: 'Dan apa yang tersimpan di dalam dada dilahirkan?' },
      { number: 11, arabic: 'إِنَّ رَبَّهُمْ بِهِمْ يَوْمَئِذٍ لَخَبِيرٌ', latin: 'Inna rabbahum bihim yauma’iżil lakhabīr', translation: 'Sungguh, Tuhan mereka pada hari itu Maha Mengetahui keadaan mereka.' },
    ],
  },
];

export const SUSUN_DIFFICULTY_META: Record<
  GameDifficulty,
  {
    label: string;
    subtitle: string;
    multiplier: number;
    timePerVerseSec: number;
    showLatin: boolean;
    showTranslation: boolean;
    badgeClass: string;
  }
> = {
  mudah: {
    label: 'Mudah',
    subtitle: '3–5 Ayat • Arab + Latin + Arti',
    multiplier: 1,
    timePerVerseSec: 12,
    showLatin: true,
    showTranslation: true,
    badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  },
  sedang: {
    label: 'Sedang',
    subtitle: '6–8 Ayat • Arab + Arti',
    multiplier: 1.5,
    timePerVerseSec: 10,
    showLatin: false,
    showTranslation: true,
    badgeClass: 'bg-amber-100 text-amber-700 border-amber-200',
  },
  sulit: {
    label: 'Sulit',
    subtitle: '9–11 Ayat • Teks Arab Saja',
    multiplier: 2,
    timePerVerseSec: 9,
    showLatin: false,
    showTranslation: false,
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
  },
};

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class JuzAmmaShuffleBag {
  private pool: JuzAmmaSurah[];
  private bag: JuzAmmaSurah[] = [];

  constructor(difficulty: GameDifficulty) {
    this.pool = JUZ_AMMA_BANK.filter((s) => s.difficulty === difficulty);
    if (this.pool.length === 0) this.pool = [...JUZ_AMMA_BANK];
    this.bag = shuffle(this.pool);
  }

  next(): JuzAmmaSurah {
    if (this.bag.length === 0) {
      this.bag = shuffle(this.pool);
    }
    return this.bag.pop()!;
  }
}

export function shuffleVerses(verses: JuzAmmaVerse[]): JuzAmmaVerse[] {
  if (verses.length <= 1) return [...verses];
  let out = shuffle(verses);
  // Avoid accidentally presenting verses already in exact sorted order
  if (out.every((v, i) => v.number === verses[i].number)) {
    out = [...out.slice(1), out[0]];
  }
  return out;
}
