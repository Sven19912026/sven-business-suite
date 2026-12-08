export const STARTTHEMEN = ['Gesprächsnotizen', 'Ideen', 'Verbesserungen Zukunft', 'Abläufe Zukunft', 'Aufgaben']

export function sortierteNotizen(items) {
  return [...items].sort((a, b) => Number(Boolean(b.angeheftet)) - Number(Boolean(a.angeheftet))
    || (Number(a.reihenfolge) || 0) - (Number(b.reihenfolge) || 0)
    || a.id.localeCompare(b.id))
}

export function verschobeneReihenfolge(items, id, zielId) {
  const ids = items.map((item) => item.id)
  const von = ids.indexOf(id)
  const nach = ids.indexOf(zielId)
  if (von < 0 || nach < 0 || von === nach) return ids
  ids.splice(von, 1)
  ids.splice(nach, 0, id)
  return ids
}

export function gueltigeKalenderwoche(jahr, woche) {
  if (!Number.isInteger(jahr) || jahr < 1900 || jahr > 9999 || !Number.isInteger(woche) || woche < 1) return false
  const ersterTag = new Date(Date.UTC(jahr, 0, 1)).getUTCDay()
  const schaltjahr = jahr % 4 === 0 && (jahr % 100 !== 0 || jahr % 400 === 0)
  return woche <= (ersterTag === 4 || (ersterTag === 3 && schaltjahr) ? 53 : 52)
}
