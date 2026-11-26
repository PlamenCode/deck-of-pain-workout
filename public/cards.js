// Vector artwork stays sharp at every card size, without image downloads.
const symbols = ['♠', '♥', '♣', '♦'];
const rows = {
  2: [[50,16],[50,84]],
  3: [[50,16],[50,50],[50,84]],
  4: [[25,16],[75,16],[25,84],[75,84]],
  5: [[25,16],[75,16],[50,50],[25,84],[75,84]],
  6: [[25,16],[75,16],[25,50],[75,50],[25,84],[75,84]],
  7: [[25,16],[75,16],[50,33],[25,50],[75,50],[25,84],[75,84]],
  8: [[25,16],[75,16],[50,33],[25,50],[75,50],[50,67],[25,84],[75,84]],
  9: [[25,12],[75,12],[25,37],[75,37],[50,50],[25,63],[75,63],[25,88],[75,88]],
  10: [[25,12],[75,12],[50,25],[25,37],[75,37],[25,63],[75,63],[50,75],[25,88],[75,88]],
};
function portrait(rank, symbol, red) {
  const coat = red ? '#ad443b' : '#284b56';
  const crown = rank === 'J'
    ? '<path d="M27 24Q48 1 72 23L70 30H29Z" fill="#ad443b"/><path d="M57 17Q62 0 73 4L64 22" fill="#f5e4b7"/>'
    : '<path d="M28 13L39 21 50 9 61 21 72 13 67 32H33Z" fill="#c89c3b"/><path d="M34 27H66M39 23L40 29M50 17V29M61 23L60 29" stroke="#f6df8b" stroke-width="2"/>';
  const hair = rank === 'Q' ? '<path d="M32 30Q18 55 29 70L40 56 60 56 71 70Q82 51 68 30Z" fill="#c89c3b"/>' : '<path d="M32 31L29 53 39 59 62 57 71 46 66 31Z" fill="#463e2c"/>';
  const beard = rank === 'K' ? '<path d="M38 50L50 57 62 50 60 66 50 73 40 66Z" fill="#463e2c"/><path d="M43 55L50 59 57 55" fill="none" stroke="#e8cb88"/>' : '';
  const half = `<path d="M17 100L19 73 35 63 50 74 65 63 81 73 83 100Z" fill="${coat}" stroke="#233c3a" stroke-width="1.5"/><path d="M21 73L36 86 29 100H15ZM79 73L64 86 71 100H85Z" fill="#c89c3b"/><path d="M37 68L50 79 63 68 58 95H42Z" fill="#e6c56f"/><path d="M50 79V100M28 83L43 96M72 83L57 96" stroke="#eddba2" stroke-width="2"/>${hair}<path d="M36 30H64L62 51 50 60 38 51Z" fill="#efdbac" stroke="#65553b" stroke-width="1"/><path d="M40 38H46M54 38H60M50 40L48 47H53M45 51Q50 54 55 51" fill="none" stroke="#3b4438" stroke-width="1.5"/>${beard}${crown}<path d="M13 39V94" stroke="#c89c3b" stroke-width="3"/><path d="M13 32L18 41 13 48 8 41Z" fill="${coat}" stroke="#c89c3b"/><text x="80" y="54" font-size="18" fill="${red?'#ad443b':'#183b34'}" text-anchor="middle">${symbol}</text>`;
  return `<svg class="court-art" viewBox="0 0 100 200" aria-hidden="true"><rect x="1" y="1" width="98" height="198" rx="2" fill="#f3e8c9" stroke="#b99a56"/><path d="M5 5H95V195H5Z" fill="none" stroke="#d3bc7f"/>${half}<g transform="rotate(180 50 100)">${half}</g><path d="M12 100H88" stroke="#b99a56" stroke-width="2"/></svg>`;
}
export function cardFace(card) {
  const {rank,suit} = card;
  const symbol = symbols[suit];
  if (!symbol || !['A','2','3','4','5','6','7','8','9','10','J','Q','K'].includes(rank)) return '';
  const corner=`<span>${rank}</span><small>${symbol}</small>`;
  let center;
  if (['J','Q','K'].includes(rank)) center=portrait(rank,symbol,suit%2);
  else if (rank==='A') center=`<div class="ace-art"><span>${symbol}</span><small>DECK OF PAIN</small></div>`;
  else center=`<svg class="pip-art" viewBox="0 0 100 100" aria-hidden="true">${rows[rank].map(([x,y])=>`<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central"${y>50?` transform="rotate(180 ${x} ${y})"`:''}>${symbol}</text>`).join('')}</svg>`;
  return `<div class="corner">${corner}</div>${center}<div class="corner lower">${corner}</div>`;
}
