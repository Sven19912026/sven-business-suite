export function isoWoche(datum) {
  const tag = new Date(`${datum}T12:00:00Z`)
  tag.setUTCDate(tag.getUTCDate() + 4 - (tag.getUTCDay() || 7))
  const jahr = tag.getUTCFullYear()
  const woche = Math.ceil((((tag - new Date(Date.UTC(jahr, 0, 1))) / 86400000) + 1) / 7)
  return { jahr, woche, schluessel: `KW:${jahr}:${String(woche).padStart(2, '0')}` }
}

export function kategorienGruppieren(aufgaben, kategorien) {
  const ids = new Set(kategorien.map((item) => item.id))
  const wurzeln = kategorien.filter((item) => !item.parentId || !ids.has(item.parentId))
  const gruppen = wurzeln.map((item) => {
    const kinder = kategorien.filter((kind) => kind.parentId === item.id)
      .map((kind) => ({ ...kind, aufgaben: aufgaben.filter((aufgabe) => aufgabe.kategorieId === kind.id) }))
    const direkteAufgaben = aufgaben.filter((aufgabe) => aufgabe.kategorieId === item.id)
    return { ...item, direkteAufgaben, kinder, anzahl: direkteAufgaben.length + kinder.reduce((summe, kind) => summe + kind.aufgaben.length, 0) }
  }).filter((item) => item.anzahl)
  const unbekannte = aufgaben.filter((aufgabe) => !ids.has(aufgabe.kategorieId))
  if (unbekannte.length) gruppen.push({ id: 'ohne-kategorie', name: 'Ohne Kategorie', direkteAufgaben: unbekannte, kinder: [], anzahl: unbekannte.length })
  return gruppen
}

export function aufgabenPlanGruppen(aufgaben) {
  const tage = new Map()
  const wochen = new Map()
  const ohne = []
  const quarantaene = []
  for (const aufgabe of aufgaben) {
    if (aufgabe.quarantaene === true) { quarantaene.push(aufgabe); continue }
    if (aufgabe.planungsart === 'kw') {
      const key = `KW:${aufgabe.kalenderjahr}:${String(aufgabe.kalenderwoche).padStart(2, '0')}`
      if (!wochen.has(key)) wochen.set(key, [])
      wochen.get(key).push(aufgabe)
    } else if (aufgabe.faelligAm) {
      const key = isoWoche(aufgabe.faelligAm).schluessel
      if (!tage.has(key)) tage.set(key, new Map())
      const daten = tage.get(key)
      if (!daten.has(aufgabe.faelligAm)) daten.set(aufgabe.faelligAm, [])
      daten.get(aufgabe.faelligAm).push(aufgabe)
    } else ohne.push(aufgabe)
  }
  return {
    tage: [...tage].sort(([a], [b]) => a.localeCompare(b)).map(([id, daten]) => ({ id, tage: [...daten].sort(([a], [b]) => a.localeCompare(b)).map(([datum, items]) => ({ datum, aufgaben: items })), anzahl: [...daten.values()].reduce((summe, items) => summe + items.length, 0) })),
    wochen: [...wochen].sort(([a], [b]) => a.localeCompare(b)).map(([id, items]) => ({ id, aufgaben: items })),
    ohne, quarantaene,
  }
}

export function planungVerschieben(aufgabe, ziel) {
  if (ziel.art === 'quarantaene') return { quarantaene: true }
  if (ziel.art === 'zurueck') return { quarantaene: false }
  if (ziel.art === 'kategorie') return { kategorieId: ziel.kategorieId }
  const planung = ziel.art === 'kw'
    ? { planungsart: 'kw', faelligAm: '', kalenderjahr: Number(ziel.jahr), kalenderwoche: Number(ziel.woche) }
    : { planungsart: 'tag', faelligAm: ziel.art === 'tag' ? ziel.datum : '', kalenderjahr: null, kalenderwoche: null }
  return { ...planung, quarantaene: false, ...(ziel.kategorieId ? { kategorieId: ziel.kategorieId } : {}) }
}
