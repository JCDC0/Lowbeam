/**
 * The game's two typefaces as CSS font stacks, and `loadFonts`, which waits until they are ready
 * so the canvas textures drawn while the world builds (signs, plazas, stations, dashboards) use
 * them and not a fallback. `display` falls back to the Japanese face so mixed strings find kanji.
 *
 * - `display`: Lowbeam Display (Michroma), for Latin letters and digits.
 * - `jp`: M PLUS 1p, for Japanese text on signs and in the UI.
 * - `kr`: Do Hyeon, for the Korean signs in HANBIT. Nothing of the HUD or the menus uses it.
 */

import { HANBIT_TEXT } from '../world/kuroshio/hanbit-signs.js';

const JP_STACK = '"M PLUS 1p", "Yu Gothic", "Meiryo", "MS Gothic", "Noto Sans CJK JP", sans-serif';

export const FONT = {
  display: `"Lowbeam Display", "Michroma", ${JP_STACK}`,
  jp: JP_STACK,
  /** For the signs of HANBIT only (`signFont`). */
  kr: `"Do Hyeon", ${JP_STACK}`,
};

/** The typeface a sign is painted in: Hangul has its own. @param {string} text @param {number} px */
export const signFont = (text, px) => (/[\u1100-\u11ff\uac00-\ud7a3]/.test(text) ? `400 ${Math.round(px * 1.08)}px ${FONT.kr}` : `700 ${px}px ${FONT.jp}`);

/**
 * Draws bold text on a canvas by stroking 0.045 em under the fill in the current fill color,
 * matching the CSS `.heavy` class because Michroma has a single weight.
 * @param {CanvasRenderingContext2D} g
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {number} px
 * @param {number} [maxWidth]
 */
export function heavyText(g, text, x, y, px, maxWidth) {
  if (typeof g.strokeText === 'function') {
    const prevStroke = g.strokeStyle;
    const prevWidth = g.lineWidth;
    const prevJoin = g.lineJoin;
    g.strokeStyle = g.fillStyle;
    g.lineWidth = px * 0.045;
    g.lineJoin = 'round';
    if (maxWidth !== undefined) g.strokeText(text, x, y, maxWidth);
    else g.strokeText(text, x, y);
    g.strokeStyle = prevStroke;
    g.lineWidth = prevWidth;
    g.lineJoin = prevJoin;
  }
  if (maxWidth !== undefined) g.fillText(text, x, y, maxWidth);
  else g.fillText(text, x, y);
}

/**
 * Every Japanese string the canvas textures draw, so the font pieces holding their characters are
 * fetched before the textures are (the CJK face is split by unicode-range).
 */
export const JP_TEXT = 'ラーメン居酒屋薬局書店喫茶理容酒寿司カラオケスナックホテル' +
  'ETC専用一般北東港湾岸普通大型円カメラ稼働中黒鉄高速パーソナルカード受付中速度違反取締中' +
  'きつね石油ほしセルフレギュラーハイオク軽油入口出口タイヤオイルバッテリー洗車コーティング' +
  '警察本部黒鉄外回り内回り国道18号港通り西通り東通り東工業地帯北町西町都心湾岸線黒鉄線' +
  '銀座町新町港町東町浜町埠頭中央通り内環状線外環状線森林地帯黒峠花崎岬北海岸上池' +
  '安全第一パチンコ黒潮町水道タラ港潮見西浦漁本マグロ' +
  '龍門街福春茶樓老王當押中華酒家廣東藥堂會館香味麵烤鴨點心金軒順昌隆興記粥粉肉新園' +
  '非常電話延長料所星島稲穂かぜだるまト湊白棚田橋路風ゾサキ沖谷磯山麓ダム実雲奥峰空下楓霞ネ湯' +
  '畦湖畔畑師んぼ端裏坂杉沢土手川渡段崖霧社貯頂階雪抜横丁古小倉庫提灯南竹行台堰滝壺板集落温泉' +
  '瑞の神鳥岩平野場岳プウェ展望エベ駅市丘力発産シたアガミ蝕洞砂方面ワ茜百貨族天文郊ジャョ';

/** Resolves once the faces are loaded (or after `timeout` ms, so a missing file never blocks the game). */
export async function loadFonts(timeout = 4000) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const want = [
    ['400 32px "Lowbeam Display"', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'],
    ['400 32px "M PLUS 1p"', `ABC${JP_TEXT}`],
    ['700 32px "M PLUS 1p"', `ABC${JP_TEXT}`],
    ['400 32px "Do Hyeon"', HANBIT_TEXT],
  ];
  const all = Promise.all(want.map(([font, text]) => document.fonts.load(font, text).catch(() => [])));
  await Promise.race([all, new Promise((r) => setTimeout(r, timeout))]);
}
