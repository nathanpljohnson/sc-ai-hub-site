const SVG = 'http://www.w3.org/2000/svg'
const STEPS = [[10, '10 or more'], [5, '5 to 9'], [1, '1 to 4'], [0, 'None']]
const AREAS_ON_MAP = { Greenville: 620, Spartanburg: 620, Columbia: 620, Charleston: 700, 'Myrtle Beach': 700, 'Rock Hill': 620 }
const EDGE = 60

let geo, loading, view, picked, listedFor
const shapes = new Map()
const counties = p => p.counties.split(/, | & /).filter(Boolean)

function svg(tag, attrs, parent, text) {
  const el = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (text) el.textContent = text
  return parent.appendChild(el)
}

function buildMap() {
  const board = $('map-svg')
  for (const chamber of ['Senate', 'House']) {
    const g = svg('g', { class: 'seats', 'data-chamber': chamber }, board)
    for (const [n, [d]] of Object.entries(geo[chamber])) {
      const id = chamber[0] + n
      shapes.set(id, svg('path', { d, 'data-seat': id }, g))
    }
  }
  svg('path', { class: 'county', d: Object.values(geo.counties).map(c => c[0]).join('') }, board)
  svg('path', { id: 'map-picked', d: '' }, board)
  svg('g', { id: 'map-labels' }, board)
  wholeState()
}

function wholeState() {
  view = { x: -EDGE, y: -EDGE, w: geo.width + EDGE * 2 }
}

const shape = () => (geo.height + EDGE * 2) / (geo.width + EDGE * 2)

function look(x, y, w) {
  const full = geo.width + EDGE * 2
  w = Math.min(full, Math.max(260, w))
  const h = w * shape()
  view = {
    w,
    x: Math.min(geo.width + EDGE - w, Math.max(-EDGE, x - w / 2)),
    y: Math.min(geo.height + EDGE - h, Math.max(-EDGE, y - h / 2)),
  }
  frame()
}

function zoom(by) {
  look(view.x + view.w / 2, view.y + view.w * shape() / 2, view.w * by)
}

function zoomTo(list) {
  if (!list.length) return
  const boxes = list.map(p => shapes.get(p.id).getBBox())
  const left = Math.min(...boxes.map(b => b.x)), right = Math.max(...boxes.map(b => b.x + b.width))
  const top = Math.min(...boxes.map(b => b.y)), bottom = Math.max(...boxes.map(b => b.y + b.height))
  look((left + right) / 2, (top + bottom) / 2, Math.max(right - left, (bottom - top) / shape()) * 1.15)
}

function uncheck() {
  for (const c of document.querySelectorAll('[name=com]')) c.checked = false
}

function mapFilters() {
  const form = new FormData($('map-filters'))
  return { ...Object.fromEntries(form), committees: form.getAll('com') }
}

const onTopic = f => data.bills.filter(b => !f.topic || b.topic === f.topic)
const sits = (p, key) => p.committees.some(c => `${p.chamber}|${c.name}` === key)
const billsFor = (p, f) => onTopic(f).filter(b => {
  const key = `${b.chamber}|${b.committee}`
  return sits(p, key) && (!f.committees.length || f.committees.includes(key))
})

function mapMatches(f) {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean)
  const roles = {
    chair: p => p.committees.some(c => /chair/i.test(c.role) && (!f.committees.length || f.committees.includes(`${p.chamber}|${c.name}`))),
    committee: onAI,
    sponsor: p => p.sponsored.some(s => !f.topic || bills.get(s.bill).topic === f.topic),
    mine: p => state.people[p.code],
  }
  return data.people.filter(p => p.chamber === f.chamber && words.every(w => p.hay.includes(w)) && inPlace(p, f.where) &&
    (!f.party || p.party === f.party) && (!f.county || counties(p).includes(f.county)) &&
    (!f.committees.length || f.committees.some(key => sits(p, key))) &&
    (!f.topic || f.role === 'sponsor' || billsFor(p, f).length) && (!f.role || roles[f.role](p)))
    .sort((a, b) => a.district - b.district)
}

/* Committee list */

function drawCommittees(f) {
  const now = `${f.chamber}|${f.topic}`
  if (listedFor === now) return
  listedFor = now
  const rows = committees().filter(c => c.chamber === f.chamber).map(c => {
    const members = data.people.filter(p => sits(p, c.key))
    return { ...c, here: onTopic(f).filter(b => `${b.chamber}|${b.committee}` === c.key), size: members.length, local: members.filter(p => p.greenville).length }
  }).sort((a, b) => b.here.length - a.here.length || a.name.localeCompare(b.name))
  const good = c => c.here.length || (c.name === REG_AI && !f.topic)
  const row = c => {
    const topics = Object.entries(c.here.reduce((n, b) => ({ ...n, [b.topic]: (n[b.topic] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1])
    const why = c.here.length ? topics.slice(0, 3).map(([t, n]) => `${t} (${n})`).join(', ') + (topics.length > 3 ? ' and more' : '')
      : c.name === REG_AI ? "The House's AI committee. No bill on this list has been sent to it yet." : ''
    return `<li><label><input type="checkbox" name="com" form="map-filters" value="${esc(c.key)}"${f.committees.includes(c.key) ? ' checked' : ''}>
<span><b>${esc(c.name)}</b>${c.here.length ? ` <span class="tally">${plural(c.here.length, 'bill')}</span>` : ''}
${why ? `<small>${esc(why)}</small>` : ''}<small>${plural(c.size, 'member')}, ${c.local} from Greenville County</small></span></label>
${c.here.length ? `<ul class="through">${c.here.map(b => `<li>${billLink(b.bill)}</li>`).join('')}</ul>` : ''}</li>`
  }
  const rest = rows.filter(c => !good(c))
  $('map-committees').innerHTML = `<ul class="watch">${rows.filter(good).map(row).join('')}</ul>
<details${rest.some(c => f.committees.includes(c.key)) ? ' open' : ''}><summary>Other ${esc(f.chamber)} committees (${rest.length})</summary>
<p class="quiet">None has a bill ${f.topic ? 'on this topic' : 'from this list'}.</p><ul class="watch">${rest.map(row).join('')}</ul></details>`
}

/* Painting */

function paint() {
  const f = mapFilters()
  drawCommittees(f)
  const list = mapMatches(f), on = new Set(list.map(p => p.id))
  for (const g of document.querySelectorAll('.seats')) g.style.display = g.dataset.chamber === f.chamber ? '' : 'none'
  for (const [id, el] of shapes) {
    if (id[0] !== f.chamber[0]) continue
    const p = people.get(id)
    el.setAttribute('class', !on.has(id) ? 'off' : f.color === 'party' ? p.party.toLowerCase() : `s${STEPS.findIndex(([n]) => billsFor(p, f).length >= n)}`)
  }
  const all = data.people.filter(p => p.chamber === f.chamber).length
  const word = f.chamber === 'Senate' ? 'senators' : 'House members'
  $('map-count').textContent = list.length === all ? `All ${all} ${word}` : list.length ? `${list.length} of ${all} ${word} highlighted` : 'No one matches. Try fewer filters.'
  countMore('map')
  $('map-clear').hidden = !(f.q || f.topic || f.where || f.party || f.county || f.role || f.committees.length)
  const key = (c, label) => `<li><i class="${c}"></i>${label}</li>`
  $('map-key').innerHTML = (f.color === 'party' ? key('democrat', 'Democrat') + key('republican', 'Republican')
    : `<li>${f.committees.length ? 'Bills in the committees you checked' : 'Bills in front of their committees'}:</li>` + STEPS.map(([, l], i) => key(`s${i}`, l)).reverse().join('')) +
    (list.length < all ? key('off', 'Not a match') : '') + (f.committees.length ? key('lead', 'Chair of a checked committee') : '')
  $('map-list').innerHTML = list.length ? `<section class="group"><h3>${list.length === all ? 'Everyone on the map' : 'Highlighted on the map'} <span>in district order</span></h3>${list.map(personRow).join('')}</section>` : ''
  if (picked && picked[0] !== f.chamber[0]) picked = null
  drawCard(f)
  frame()
}

function frame() {
  const board = $('map-svg')
  board.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.w * shape()}`)
  const unit = view.w / (board.clientWidth || 700)
  const close = view.w < geo.width
  board.classList.toggle('close', close)
  $('map-out').disabled = !close
  $('map-in').disabled = view.w <= 260
  $('map-picked').setAttribute('d', picked ? geo[people.get(picked).chamber][picked.slice(1)][0] : '')
  const f = mapFilters(), g = $('map-labels')
  g.replaceChildren()
  const places = Object.entries(geo.places).filter(([name]) => name !== 'Greenville' || close).map(([name, [x, y]]) => {
    const left = name === 'Myrtle Beach' || name === 'Greenville'
    const near = x + (left ? -9 : 9) * unit, far = near + (left ? -1 : 1) * name.length * 7.5 * unit
    return { name, x: near, y, left, from: Math.min(x, near, far), to: Math.max(x, near, far) }
  }).reduce((kept, l) => kept.some(k => Math.abs(k.y - l.y) < 15 * unit && l.from < k.to && l.to > k.from) ? kept : [...kept, l], [])
  const covered = (x, y) => places.some(l => Math.abs(l.y - y) < 15 * unit && x > l.from - 9 * unit && x < l.to + 9 * unit)
  for (const [id, el] of shapes) {
    if (id[0] !== f.chamber[0] || el.getAttribute('class') === 'off') continue
    const [, x, y, room] = geo[f.chamber][id.slice(1)]
    const chair = people.get(id).committees.some(c => c.role === 'Chair' && f.committees.includes(`${f.chamber}|${c.name}`))
    if (chair) svg('circle', { class: 'lead', cx: x, cy: y, r: 11 * unit }, g)
    if (chair || (room / unit > 9 && !covered(x, y))) svg('text', { class: chair || id === picked ? 'chair' : `on-${el.getAttribute('class')}`, x, y, 'font-size': 12 * unit, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g, id.slice(1))
  }
  for (const [name, [x, y]] of Object.entries(geo.places)) {
    const furman = name === 'Furman'
    svg('circle', { class: furman ? 'furman' : 'city', cx: x, cy: y, r: (furman ? 5.5 : 3) * unit }, g)
  }
  for (const l of places) svg('text', { class: 'place', x: l.x, y: l.y, 'font-size': 13 * unit, 'text-anchor': l.left ? 'end' : 'start', 'dominant-baseline': 'central' }, g, l.name)
}

function drawCard(f = mapFilters()) {
  const card = $('map-card'), p = people.get(picked)
  card.hidden = !p
  if (!p) return
  card.classList.toggle('right', geo[p.chamber][p.district][1] < view.x + view.w * .5)
  const through = billsFor(p, { ...f, committees: [] })
  card.innerHTML = `<button type="button" id="map-close" aria-label="Close">Close</button>
<h3>${esc(p.name)}</h3><p>${seat(p)}<br>${esc(p.counties)}</p>
<p>${p.committees.map(c => `${esc(c.name)}${c.role ? ` (${esc(c.role.toLowerCase())})` : ''}`).join('; ') || 'No committees listed'}${p.ai_role ? `; <b>${esc(p.ai_role)}</b>` : ''}</p>
${through.length ? `<details><summary>${plural(through.length, 'bill')} ${f.topic ? 'on this topic ' : ''}in front of their committees</summary><ul>${through.map(b => `<li>${billLink(b.bill)}</li>`).join('')}</ul></details>` : `<p>No bills ${f.topic ? 'on this topic' : 'from this list'} in front of their committees.</p>`}
<p><a href="#${p.id}"><b>Contact details and notes</b></a></p>`
}

function pick(id) {
  picked = id
  drawCard()
  frame()
}

async function loadMap() {
  try {
    const r = await fetch('map.json')
    if (!r.ok) throw new Error(r.status)
    geo = await r.json()
    buildMap()
  } catch {
    loading = null
    warn("The map didn't load. Check your connection and reload the page.")
  }
}

async function drawMap() {
  await (loading ??= loadMap())
  if (geo) paint()
}

async function openMap(target) {
  $('map-filters').reset()
  uncheck()
  listedFor = picked = null
  const p = people.get(target), b = [...bills.values()].find(x => x.key === target)
  $('map-filters').elements.chamber.value = (p || b).chamber
  show('map')
  await drawMap()
  if (!geo) return
  if (p) {
    pick(p.id)
    const [, x, y, room] = geo[p.chamber][p.district]
    const w = Math.max(500, room * 14)
    look(x - (matchMedia('(max-width: 820px)').matches ? 0 : w * .18), y, w)
    drawCard()
  } else {
    wholeState()
    const box = document.querySelector(`#map-committees input[value="${CSS.escape(`${b.chamber}|${b.committee}`)}"]`)
    if (box) box.checked = true
    paint()
  }
}

/* Mouse and touch */

function setUpMap() {
  const board = $('map-svg'), tip = $('map-tip'), form = $('map-filters')
  const names = [...new Set(data.people.flatMap(counties))].sort()
  form.elements.county.insertAdjacentHTML('beforeend', names.map(c => `<option>${esc(c)}</option>`).join(''))
  form.elements.topic.insertAdjacentHTML('beforeend', [...new Set(data.bills.map(b => b.topic))].sort().map(t => `<option>${esc(t)}</option>`).join(''))
  $('map-go').insertAdjacentHTML('beforeend', Object.keys(AREAS_ON_MAP).map(a => `<option>${a}</option>`).join(''))

  form.addEventListener('submit', e => e.preventDefault())
  document.addEventListener('input', e => {
    if (e.target.form !== form || !geo) return
    if (e.target.name === 'chamber') uncheck()
    paint()
    if (['where', 'county'].includes(e.target.name)) e.target.value ? zoomTo(mapMatches(mapFilters())) : (wholeState(), frame())
  })
  $('map-go').addEventListener('change', e => {
    const spot = geo.places[e.target.value]
    if (spot) look(...spot, AREAS_ON_MAP[e.target.value])
    else { wholeState(); frame() }
    e.target.value = ''
  })
  $('map-in').addEventListener('click', () => zoom(.6))
  $('map-out').addEventListener('click', () => zoom(1 / .6))
  $('map-clear').addEventListener('click', () => {
    const { chamber, color } = mapFilters()
    form.reset()
    uncheck()
    form.elements.chamber.value = chamber
    form.elements.color.value = color
    listedFor = null
    wholeState()
    paint()
  })
  $('map-card').addEventListener('click', e => { if (e.target.id === 'map-close') pick(null) })

  let from, moved
  board.addEventListener('pointerdown', e => {
    moved = false
    if (e.button === 0 && view.w < geo.width) from = { x: e.clientX, y: e.clientY, view: { ...view } }
  })
  board.addEventListener('pointermove', e => {
    if (from) {
      const dx = e.clientX - from.x, dy = e.clientY - from.y
      if (!moved && Math.hypot(dx, dy) < 5) return
      if (!moved) board.setPointerCapture(e.pointerId)
      moved = true
      tip.hidden = true
      const unit = view.w / board.clientWidth
      look(from.view.x + view.w / 2 - dx * unit, from.view.y + view.w * shape() / 2 - dy * unit, view.w)
      return
    }
    const id = e.target.dataset?.seat, p = people.get(id)
    tip.hidden = !p || e.pointerType === 'touch'
    if (tip.hidden) return
    const n = billsFor(p, mapFilters()).length
    tip.replaceChildren(...[[p.name, 'b'], [seat(p), 'span'], [p.counties, 'span'], [`${plural(n, 'bill')} in front of their committees`, 'span']].map(([t, tag]) => {
      const el = document.createElement(tag)
      el.textContent = t
      return el
    }))
    const box = board.parentElement.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top
    tip.style.left = `${Math.min(x + 14, box.width - tip.offsetWidth - 8)}px`
    tip.style.top = `${y + 18 + tip.offsetHeight > box.height ? y - tip.offsetHeight - 10 : y + 18}px`
  })
  const stop = () => { from = null }
  for (const type of ['pointerup', 'pointercancel']) board.addEventListener(type, stop)
  board.addEventListener('pointerleave', () => { tip.hidden = true })
  board.addEventListener('click', e => {
    if (!moved && e.target.dataset.seat) pick(e.target.dataset.seat)
  })
  board.addEventListener('wheel', e => {
    if (!e.ctrlKey) return
    e.preventDefault()
    zoom(Math.exp(e.deltaY / 100))
  }, { passive: false })
  new ResizeObserver(() => { if (geo && board.clientWidth) frame() }).observe(board)
}
