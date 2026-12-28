/**
 * What the signs of HANBIT say (pure). Everyday words, no real shop. Whatever is drawn in Hangul must stand here: only the pieces of the typeface
 * with these characters are in the game (`tools/vendor-fonts.mjs`), and they are loaded before a sign is painted.
 */

/** The street's name, on the landmark. */
export const HANBIT_NAME = '한빛거리';
/** Signs that stand out from a house, one above the other. */
export const HANBIT_SIDE_SIGNS = ['노래방', '치킨', '호프', '분식', '당구장', '만화방', '찜질방', '미용실', '약국', '학원', '고기집', '갈비', '냉면', '국밥', '커피', '안경', '꽃집', '여관', '사진관', '세탁소', '별밤', '달빛', '은하수', '행운'];
/** Broad signs, a floor's width. */
export const HANBIT_FLOOR_SIGNS = ['한빛노래방', '별밤호프', '달빛치킨', '은하수커피', '행운부동산', '금빛고기집', '새벽국밥', '한밤만화방', '무지개학원', '별빛당구장', '온돌찜질방', '하늘미용실', '오늘분식', '바다횟집', '초록약국', '골목냉면'];
/** Over the shop doors, one a design of the `sangga`. */
export const HANBIT_SHOP_SIGNS = ['한빛마트', '별밤치킨', '달빛다방', '행운복권', '금빛금방', '은하문구'];
/** On the tents in the street. */
export const HANBIT_TENT_SIGNS = ['포장마차', '떡볶이', '순대', '어묵', '호떡', '꼬치', '우동', '국수'];

/** On the big screen, beside words that are in the lists above. */
export const HANBIT_SCREEN_WORDS = { live: '생중계', chase: '추격 속보', tonight: '오늘 밤', race: '한밤의 질주' };

export const HANBIT_TEXT = [HANBIT_NAME, ...Object.values(HANBIT_SCREEN_WORDS), ...HANBIT_SIDE_SIGNS, ...HANBIT_FLOOR_SIGNS, ...HANBIT_SHOP_SIGNS, ...HANBIT_TENT_SIGNS].join('');
