// Only chapters listed by the recording source are available.
export const featuredReciters = [
  {
    id: 1000001, name: 'كامل يوسف البهتيمي', editions: [{
      id: 1, name: 'حفص عن عاصم · مجوّد', surahIds: [86, 90],
      base: 'https://media.way2quran.com/kaml-yusuf-al-bhtymy/hafs-an-asim/mujawwad/',
    }],
  },
  {
    id: 1000002, name: 'محمد الليثي', editions: [{
      id: 1, name: 'حفص عن عاصم', surahIds: [
        2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 24, 26,
        27, 28, 33, 39, 40, 41, 49, 59, 75, 81, 82, 83, 86, 87, 93,
      ],
      base: 'https://archive.org/download/muhammad-al-laithi/',
    }],
  },
  {
    id: 1000003, name: 'محمد عبد الوهاب الطنطاوي', editions: [{
      id: 1, name: 'حفص عن عاصم', surahIds: Array.from({ length: 114 }, (_, index) => index + 1),
      base: 'https://media.way2quran.com/mohamed-abdel-wahab-al-tantawi/hafs-an-asim/',
    }],
  },
];
