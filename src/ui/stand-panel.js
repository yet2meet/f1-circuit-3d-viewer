import { t as tr, L } from '../engine/i18n.js';

export const minPrice = (spec) => { const prices = Object.values(spec.zones).map((z) => z.price).filter((p) => p != null); return prices.length ? Math.min(...prices) : null; };
const sideName = (b) => (b.side === 't1' ? tr('（1 号弯一侧）', ' (Turn 1 side)') : b.side === 't16' ? tr('（16 号弯一侧）', ' (Turn 16 side)') : '');
export const mainColor = (spec) => spec.color || Object.values(spec.zones).slice(-1)[0].color;
export const badgeCls = (code) => code.includes(' ') ? 'badge stack' : code.length >= 4 ? 'badge xs' : code.length === 3 ? 'badge sm' : 'badge';
export const badgeHtml = (code) => {
  const i = code.indexOf(' ');
  return i > 0 ? `${code.slice(0, i)}<small>${code.slice(i + 1)}</small>` : code;
};
const X_ICON = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';

export function mountStandPanel(detail, { circuit, fmtPrice, passLong, seatName, isMobile, maxSeats, signal, onAction, getArrivalInfo = null }) {
  const modeledZones = circuit.unpriced || circuit.modeledZones;
  function zoneRow(z) {
    const sub = z.day ? `${tr('周五', 'Fri')} ${fmtPrice(z.day.fri)} · ${tr('周六', 'Sat')} ${fmtPrice(z.day.sat)} · ${tr('周日', 'Sun')} ${fmtPrice(z.day.sun)}` : L(z, 'note') || '';
    return `<div class="zone"><i style="background:${z.color}"></i>
      <div class="zone-main"><b>${L(z, 'name')}</b><em class="tag${z.price == null ? '' : ' ok'}">${L(z, 'tag') || tr('官方票价', 'Official')}</em><span>${sub}</span></div>
      ${circuit.unpriced ? '' : `<div class="zone-price">${fmtPrice(z.price)}</div>`}</div>`;
  }
  function render(s, mode, selected, spectating) {
    if (!s) { detail.classList.add('hidden'); return; }
    detail.classList.remove('hidden');
    const spec = s.spec;
    const head = `<div class="d-head"><div class="${badgeCls(spec.code)}" style="background:${mainColor(spec)}">${badgeHtml(spec.code)}</div>
      <div><h2>${L(spec, 'name')}</h2><p>${L(spec, 'turns')}</p></div>
      <button class="close" data-act="close" aria-label="${tr('关闭', 'Close')}">${X_ICON}</button></div>`;

    if (mode === 'seats') {
      const picked = [...selected.values()];
      const rows = picked.map((p) => {
        const seat = p.stand.seats[p.idx], z = p.stand.spec.zones[seat.zone];
        return `<div class="seat-row" data-act="view" data-key="${p.stand.spec.id}:${p.idx}" title="${tr('点击切换到该座位视角', 'View from this seat')}"><i style="background:${z.color}"></i>
          <div>${seatName(p.stand, seat)}<small>${L(z, 'name')}${circuit.unpriced || z.price == null ? '' : ` · ${passLong()}`}</small></div>${circuit.unpriced ? '' : `<b>${fmtPrice(z.price)}</b>`}
          <button data-act="remove" data-key="${p.stand.spec.id}:${p.idx}" aria-label="${tr('移除', 'Remove')}">${X_ICON}</button></div>`;
      }).join('');
      // 票区快速定位：只列官方票区（A 看台的 A上 被铂金区分成 1 号弯一侧和 16 号弯一侧两段）
      const zoneCount = new Set(s.blocks.map((b) => b.zone)).size;
      const seen = new Set();
      const chipList = s.blocks.filter((b) => { const k = b.detail ?? b.zone + b.side; if (seen.has(k)) return false; seen.add(k); return true; })
        .sort((x, y) => y.tier - x.tier);
      const sections = zoneCount > 1
        ? `<div class="sec-title">${modeledZones ? tr('模型分区 · 点击定位', 'Model sections · tap to locate') : tr('官方票区 · 点击定位', 'Official zones · tap to locate')}</div>
          <div class="chips wide">${chipList.map((b) => `<button class="chip" data-act="block" data-b="${b.idx}" style="--c:${spec.zones[b.zone].color}">${b.detail ?? L(spec.zones[b.zone], 'name')}${sideName(b)}</button>`).join('')}</div>`
        : modeledZones
          ? `<div class="sec-title">${tr('模型区域', 'Model area')}</div><p class="d-desc" style="margin:0 2px 12px">${tr('当前看台按一个模型区域展示。', 'This grandstand uses one model section.')}</p>`
          : `<div class="sec-title">${tr('官方票区', 'Official zone')}</div><p class="d-desc" style="margin:0 2px 12px">${tr(`整座看台为同一票区：${Object.values(spec.zones)[0].name}。官方未公布更细的分区编号。`, `The whole stand is one zone: ${L(Object.values(spec.zones)[0], 'name')}. No finer section numbers are published officially.`)}</p>`;
      detail.innerHTML = `<div class="d-scroll">${head}
        <div class="legend" style="margin-top:16px">
          ${Object.values(spec.zones).map((z) => `<span><i style="background:${z.color}"></i>${L(z, 'name')}${circuit.unpriced ? '' : ` ${fmtPrice(z.price)}`}</span>`).join('')}
        </div>
        ${sections}
        <div class="sec-title" style="margin-top:14px">${tr('已标记座位', 'Marked seats')}（${picked.length}/${maxSeats}）</div>
        ${rows || `<div class="cart-empty">${isMobile() ? tr('轻点标记，轻点两下入座', 'Tap to pin, double-tap to sit') : tr('点选标记，双击入座', 'Click to pin, double-click to sit')}</div>`}
        <p class="seat-note">${tr('排号、座号为模型内按位置的计数（从前往后数排、面向赛道从左往右数座），不是票面座号。', 'Row and seat numbers are counted by position in the model (rows front to back, seats left to right facing the track) and are not the numbers printed on tickets.')}</p>
        <div class="actions">
          <button class="btn primary" data-act="seatview" ${picked.length ? '' : 'disabled'}>${tr('座位视角', 'Seat view')}</button>
          <div class="btn-row">
            <button class="btn ghost" data-act="back">${tr('返回看台', 'Back to stand')}</button>
          </div>
        </div></div>`;
      return;
    }

    const gateTxt = L(spec, 'gate');
    const splitStats = gateTxt.length > 12;
    const gateCard = `<div class="stat${splitStats ? ' wide' : ''}"><small>${tr('入口', 'Entrance')}</small><b>${gateTxt}</b></div>`;
    const stats = spec.type === 'seats'
      ? `${gateCard}
         <div class="stat"><small>${tr('模型座位', 'Seats (model)')}</small><b>${s.seats.length.toLocaleString()}</b></div>
         <div class="stat"><small>${modeledZones ? tr('模型分区', 'Model sections') : tr('官方票区', 'Zones')}</small><b>${new Set(s.blocks.map((b) => b.zone)).size}${tr(' 个', '')}</b></div>`
      : spec.type === 'block'
      ? `${gateCard}
         <div class="stat"><small>${tr('通行票区', 'Access zones')}</small><b>${L(spec, 'access')}</b></div>
         <div class="stat"><small>${tr('3D 体量', '3D volume')}</small><b>${tr('示意', 'Schematic')}</b></div>`
      : `${gateCard}
         <div class="stat"><small>${tr('类型', 'Type')}</small><b>${spec.type === 'grass' ? tr('草地', 'Grass') : spec.type === 'walkabout' ? tr('站票区', 'Walkabout') : tr('款待', 'Hospitality')}</b></div>
         <div class="stat"><small>${spec.spectator ? tr('观赛区', 'Viewing area') : tr('座位', 'Seating')}</small><b>${spec.spectator?.grandstand ? tr('看台座席', 'Grandstand seat') : spec.spectator ? tr('观赛露台', 'Viewing terrace') : spec.type === 'grass' || spec.type === 'walkabout' ? tr('不对号', 'Unreserved') : tr('包厢', 'Suite')}</b></div>`;
    const arrival = getArrivalInfo?.(s);
    const arrivalHtml = arrival ? `
      <div class="arrival-card">
        <div class="arr-head">
          <svg viewBox="0 0 24 24"><path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>
          <b>${tr('入场指引', 'How to Arrive')}</b>
          <span>${tr(`约 ${arrival.walkMin} 分钟`, `~${arrival.walkMin} min`)}${arrival.distMeters ? ` · ${arrival.distMeters} m` : ''}</span>
        </div>
        <div class="arr-gate">${L(arrival.gate, 'name')}</div>
        ${arrival.transit ? `<div class="arr-sub">${tr('交通：', 'Transit: ')}${L(arrival.transit, 'name')}</div>` : ''}
        ${arrival.tip || arrival.tipEn ? `<div class="arr-tip">${L(arrival, 'tip')}</div>` : ''}
      </div>` : '';
    detail.innerHTML = `<div class="d-scroll">${head}
      <p class="d-desc">${L(spec, 'desc')}</p>
      <div class="stats${splitStats ? ' split' : ''}">${stats}</div>
      ${arrivalHtml}
      ${spec.grouped ? `<div class="sec-title">${tr('选择分区', 'Choose a section')}</div><div class="chips wide">${(s.sectionBlocks ?? s.blocks).map((b) => `<button class="chip" data-act="group-zone" data-b="${b.idx}" style="--c:${spec.zones[b.zone].color}">${L(spec.zones[b.zone], 'name')}</button>`).join('')}</div>` : ''}
      ${circuit.unpriced ? '' : `<div class="sec-title">${tr('票价 · ', 'Prices · ')}${minPrice(spec) == null ? tr('官方渠道', 'Official channels') : passLong()}</div>${Object.values(spec.zones).map(zoneRow).join('')}`}
      <div class="actions">
        ${spec.type === 'seats'
          ? `<button class="btn primary" data-act="seats"><svg viewBox="0 0 24 24"><path d="M6 11V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4M4 13a2 2 0 0 1 4 0v2h8v-2a2 2 0 0 1 4 0v5H4zM7 18v2M17 18v2"/></svg>${tr('进入选座', 'Choose seats')}</button>`
          : spec.type === 'block'
          ? `<button class="btn ghost" disabled>${tr('座位模型未建：官网未公布看台范围与座位图', 'No seat model: the website publishes no stand extent or seat map')}</button>`
          : spec.spectator
          ? `<button class="btn primary" data-act="${spectating ? 'back' : 'spectator'}">${spectating ? tr('返回场馆', 'Back to venue') : spec.spectator.grandstand ? tr('看台观赛视角', 'Grandstand view') : tr('露台观赛视角', 'Terrace view')}</button>`
          : `<button class="btn ghost" disabled>${spec.type === 'grass' ? tr('草地票不对号入座', 'Grass areas are unreserved') : spec.type === 'walkabout' ? tr('站票区不对号入座', 'Walkabout areas are unreserved') : tr('款待套票需官方渠道预订', 'Hospitality is booked through official channels')}</button>`}
      </div></div>`;
  }
  detail.addEventListener('click', (e) => {
    const button = e.target.closest('[data-act]');
    if (button) onAction(button.dataset);
  }, { signal });
  return { render };
}
