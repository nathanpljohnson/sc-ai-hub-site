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

/* Filters. Boxes checked in one section widen the search; different sections narrow it. */

const HOW = { intro: 'Introduced', co: 'Cosponsored', front: 'In front of their committee' }
const FACETS = [
  ['how', 'Connection to a bill', () => [['intro', 'Introduced it'], ['co', 'Cosponsored it'], ['front', "It's in front of their committee"]]],
  ['furman', 'Furman connection', () => [['furman', 'Represents Furman'], ['alum', 'Went to Furman'], ['near', 'District within 10 miles'], ['around', 'District within 20 miles']]],
  ['topic', 'Bill topic', () => [...new Set([...bills.values()].map(b => b.topic))].sort((a, b) => a.startsWith('Other') - b.startsWith('Other') || a.localeCompare(b)).map(t => [t, t])],
  ['county', 'County', () => [...new Set(data.people.flatMap(counties))].sort().map(c => [c, c])],
  ['party', 'Party', () => [['Democrat', 'Democrat'], ['Republican', 'Republican']]],
  ['role', 'Role', () => [['chair', 'Chair or vice chair'], ['ai', 'On an SI committee'], ['mine', 'On my list']]],
  ['com', 'Committee'],
]
const OPEN = ['how', 'furman', 'com']
const sits = (p, key) => p.committees.some(c => `${p.chamber}|${c.name}` === key)
const TESTS = {
  com: sits,
  furman: (p, v) => v === 'alum' ? p.alum : inPlace(p, v),
  county: (p, v) => counties(p).includes(v),
  party: (p, v) => p.party === v,
  role: (p, v, f) => v === 'ai' ? onAI(p) : v === 'mine' ? state.people[p.code] :
    p.committees.some(c => /chair/i.test(c.role) && (!f.com.length || f.com.includes(`${p.chamber}|${c.name}`))),
}

function mapFilters() {
  const form = new FormData($('map-filters')), f = Object.fromEntries(form)
  for (const [name] of FACETS) f[name] = form.getAll(name)
  f.words = f.q.toLowerCase().split(/\s+/).filter(Boolean)
  return f
}

const says = (text, f) => f.words.every(w => text.includes(w))

function linksFor(p, f) {
  const named = says(p.who, f)
  return p.links.filter(({ b, how, text }) => (f.session === 'both' || (b.kind === 'now') === (f.session === 'now')) &&
    (!f.how.length || f.how.includes(how)) && (!f.topic.length || f.topic.includes(b.topic)) &&
    (how !== 'front' || !f.com.length || f.com.includes(`${b.chamber}|${b.committee}`)) && (named || says(text, f)))
}
const countBills = links => new Set(links.map(l => l.b.key)).size

function matches(p, f) {
  if (p.chamber !== f.chamber) return false
  for (const name in TESTS) if (f[name].length && !f[name].some(v => TESTS[name](p, v, f))) return false
  return !(f.how.length || f.topic.length || !says(p.who, f)) || linksFor(p, f).length > 0
}

const mapMatches = f => data.people.filter(p => matches(p, f)).sort((a, b) => a.district - b.district)

const option = (name, value, label, more = '') => `<li><label><input type="checkbox" name="${name}" value="${esc(value)}" data-label="${esc(label)}"><span>${esc(label)}${more}</span><small class="n"></small></label>`

function buildFacets() {
  $('map-facets').innerHTML = FACETS.map(([name, title, options]) => `<details class="facet"${OPEN.includes(name) ? ' open' : ''}><summary>${title}<span></span></summary>
<div id="facet-${name}">${options ? `<ul class="watch">${options().map(([v, label]) => option(name, v, label) + '</li>').join('')}</ul>` : ''}</div></details>`).join('')
  $('facet-how').insertAdjacentHTML('beforeend', '<p class="quiet" id="how-note"></p>')
}

function buildCommittees(chamber) {
  if (listedFor === chamber) return
  listedFor = chamber
  const list = committees().filter(c => c.chamber === chamber)
  const row = c => {
    const here = data.bills.filter(b => `${b.chamber}|${b.committee}` === c.key), local = data.people.filter(p => p.greenville && sits(p, c.key)).length
    const note = c.name === REG_AI && !here.length ? "The House's SI committee. No bills yet. " : here.length ? `${plural(here.length, 'bill')}, ` : ''
    return option('com', c.key, c.name, `<small>${note}${plural(local, 'member')} from Greenville County</small>`) +
      (here.length ? `<ul class="through">${here.map(b => `<li>${billLink(b.bill)}</li>`).join('')}</ul>` : '') + '</li>'
  }
  const main = c => c.bills || c.name === REG_AI, rest = list.filter(c => !main(c))
  $('facet-com').innerHTML = `<ul class="watch">${list.filter(main).map(row).join('')}</ul>
<details class="plain"><summary>Committees with no bills yet (${rest.length})</summary><ul class="watch">${rest.map(row).join('')}</ul></details>`
}

function drawFacets(f) {
  for (const box of document.querySelectorAll('#map-facets input')) {
    const n = data.people.filter(p => matches(p, { ...f, [box.name]: [box.value] })).length
    box.closest('label').querySelector('.n').textContent = n
    box.closest('li').classList.toggle('none', !n)
  }
  const shared = data.bills.filter(b => b.sponsors.length > 1).length
  $('how-note').textContent = f.session === 'now' ? `Only ${shared} of the ${data.bills.length} bills for 2027–28 ${shared === 1 ? 'has' : 'have'} cosponsors so far. Last session has more.`
    : 'Committees are only counted for 2027–28 bills.'
  for (const [name] of FACETS) $(`facet-${name}`).previousElementSibling.querySelector('span').textContent = f[name].length ? ` (${f[name].length} on)` : ''
  const on = [...document.querySelectorAll('#map-facets input:checked')]
  $('map-chips').innerHTML = on.map(b => `<button type="button" data-name="${b.name}" data-value="${esc(b.value)}" aria-label="Remove filter: ${esc(b.dataset.label)}">${esc(b.dataset.label)} <span aria-hidden="true">×</span></button>`).join('')
  document.querySelector('#map-panel > summary').textContent = on.length ? `Map filters (${on.length} active)` : 'Map filters'
}

const linkWords = links => Object.entries(HOW).map(([how, label]) => {
  const ids = links.filter(l => l.how === how).map(l => l.b.bill)
  return ids.length && `${label}: ${ids.slice(0, 4).join(', ')}${ids.length > 4 ? ` and ${ids.length - 4} more` : ''}`
}).filter(Boolean).join('. ')

/* Painting */

function paint() {
  buildCommittees($('map-filters').elements.chamber.value)
  const f = mapFilters()
  drawFacets(f)
  const list = mapMatches(f), on = new Set(list.map(p => p.id))
  for (const g of document.querySelectorAll('.seats')) g.style.display = g.dataset.chamber === f.chamber ? '' : 'none'
  for (const [id, el] of shapes) {
    if (id[0] !== f.chamber[0]) continue
    const p = people.get(id)
    el.setAttribute('class', !on.has(id) ? 'off' : f.color === 'party' ? p.party.toLowerCase() : `s${STEPS.findIndex(([n]) => countBills(linksFor(p, f)) >= n)}`)
  }
  const all = data.people.filter(p => p.chamber === f.chamber).length
  const word = f.chamber === 'Senate' ? 'senators' : 'House members'
  $('map-count').textContent = list.length === all ? `All ${all} ${word}` : list.length ? `${list.length} of ${all} ${word} highlighted` : `No ${word} match. Try fewer filters${f.session === 'now' ? ' or last session' : ''}.`
  const byBill = f.how.length || f.topic.length || f.words.length || f.session !== 'now'
  $('map-clear').hidden = !(byBill || Object.keys(TESTS).some(name => f[name].length))
  const key = (c, label) => `<li><i class="${c}"></i>${label}</li>`
  $('map-key').innerHTML = (f.color === 'party' ? key('democrat', 'Democrat') + key('republican', 'Republican')
    : `<li>${{ intro: 'Bills they introduced', co: 'Bills they cosponsored', front: 'Bills in front of their committees' }[f.how.length === 1 && f.how[0]] || 'Bills they sponsor or have in committee'}:</li>` + STEPS.map(([, l], i) => key(`s${i}`, l)).reverse().join('')) +
    (list.length < all ? key('off', 'Not a match') : '') + (f.com.length ? key('lead', 'Chair of a checked committee') : '')
  $('map-list').innerHTML = list.length ? `<section class="group"><h3>${list.length === all ? 'Everyone on the map' : 'Highlighted on the map'} <span>in district order</span></h3>${list.map(p => personRow(p, byBill && linkWords(linksFor(p, f)))).join('')}</section>` : ''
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
    const chair = people.get(id).committees.some(c => c.role === 'Chair' && f.com.includes(`${f.chamber}|${c.name}`))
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
  const links = linksFor(p, { ...f, com: [], q: '', words: [] })
  card.innerHTML = `<button type="button" id="map-close" aria-label="Close">Close</button>
<h3>${esc(p.name)}</h3><p>${seat(p)}<br>${esc(p.counties)}</p>
<p>${p.committees.map(c => `${esc(c.name)}${c.role ? ` (${esc(c.role.toLowerCase())})` : ''}`).join('; ') || 'No committees listed'}${p.ai_role ? `; <b>${esc(p.ai_role)}</b>` : ''}</p>
${links.length ? `<details><summary>${plural(countBills(links), 'matching bill')}</summary>${Object.entries(HOW).map(([how, label]) => {
    const here = links.filter(l => l.how === how)
    return here.length ? `<b>${label}</b><ul>${here.map(l => `<li>${billLink(l.b.bill)}</li>`).join('')}</ul>` : ''
  }).join('')}</details>` : '<p>No matching bills.</p>'}
<p><a href="#${p.id}"><b>Contact details and notes</b></a></p>`
}

function pick(id) {
  picked = id
  drawCard()
  frame()
}

async function loadMap() {
  try {
    const r = await fetch('map.json', { cache: 'no-cache' })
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
  picked = null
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
    const box = document.querySelector(`#facet-com input[value="${CSS.escape(`${b.chamber}|${b.committee}`)}"]`)
    if (box) box.checked = true
    paint()
  }
}

/* Mouse and touch */

function setUpMap() {
  const board = $('map-svg'), tip = $('map-tip'), form = $('map-filters')
  for (const p of data.people) {
    p.who = [p.name, p.party, p.chamber, `district ${p.district}`, p.id, p.home, p.counties, p.ai_role, ...p.committees.map(c => c.name)].join(' ').toLowerCase()
    p.links = [...[...p.sponsored, ...p.past].map(s => [s.bill, s.lead ? 'intro' : 'co']), ...inFront(p).map(b => [b.bill, 'front'])].map(([id, how]) => {
      const b = bills.get(id)
      return { b, how, text: [b.bill, slug(b.bill), b.name, b.topic].join(' ').toLowerCase() }
    })
  }
  buildFacets()
  const small = matchMedia('(max-width: 820px)'), fold = () => { $('map-panel').open = !small.matches }
  small.addEventListener('change', fold)
  fold()
  $('map-go').insertAdjacentHTML('beforeend', Object.keys(AREAS_ON_MAP).map(a => `<option>${a}</option>`).join(''))

  form.addEventListener('submit', e => e.preventDefault())
  document.addEventListener('input', e => {
    if (e.target.form !== form || !geo) return
    paint()
    const f = mapFilters()
    if (['furman', 'county'].includes(e.target.name)) f.furman.length || f.county.length ? zoomTo(mapMatches(f)) : (wholeState(), frame())
  })
  $('map-go').addEventListener('change', e => {
    const spot = geo.places[e.target.value]
    if (spot) look(...spot, AREAS_ON_MAP[e.target.value])
    else { wholeState(); frame() }
    e.target.value = ''
  })
  $('map-in').addEventListener('click', () => zoom(.6))
  $('map-out').addEventListener('click', () => zoom(1 / .6))
  $('map-chips').addEventListener('click', e => {
    const b = e.target.closest('button')
    if (!b) return
    const box = [...form.elements[b.dataset.name]].find(x => x.value === b.dataset.value)
    box.checked = false
    box.dispatchEvent(new Event('input', { bubbles: true }))
    ;($('map-chips').querySelector('button') || form.elements.q).focus()
  })
  $('map-clear').addEventListener('click', () => {
    const { chamber, color } = mapFilters()
    form.reset()
    form.elements.chamber.value = chamber
    form.elements.color.value = color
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
    const n = countBills(linksFor(p, mapFilters()))
    tip.replaceChildren(...[[p.name, 'b'], [seat(p), 'span'], [p.counties, 'span'], [plural(n, 'matching bill'), 'span']].map(([t, tag]) => {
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
