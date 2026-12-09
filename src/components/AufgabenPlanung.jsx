import { useState } from 'react'
import { Box, Button, IconButton, Stack, Tooltip, Typography } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import KompaktAbschnitt from './KompaktAbschnitt'
import { aufgabenPlanGruppen, isoWoche, kategorienGruppieren } from '../utils/aufgabenPlanung'

const kwName = (id) => { const [, jahr, woche] = id.split(':'); return `KW ${Number(woche)} / ${jahr}` }
const datumName = (datum) => new Date(`${datum}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })

export default function AufgabenPlanung({ aufgaben, kategorien, heute, renderAufgabe, onNeu, onDrop, ausgewaehlterTag, onAlleTage, bereich }) {
  const [ansicht, setAnsicht] = useState(0)
  const gruppen = aufgabenPlanGruppen(aufgaben)
  function plus(planung = '', kategorie = '') {
    return <Tooltip title="Aufgabe hinzufügen"><IconButton size="small" color="primary" aria-label={`Neue Aufgabe${kategorie ? ` in ${kategorien.find((item) => item.id === kategorie)?.name || 'Kategorie'}` : ''}${planung ? ` für ${planung.startsWith('KW:') ? kwName(planung) : datumName(planung)}` : ' ohne Datum'}`} onClick={() => onNeu(kategorie, 'Mittel', planung)}><AddIcon fontSize="small" /></IconButton></Tooltip>
  }
  function kategorienIn(items, planung, kontext) {
    const gruppiert = kategorienGruppieren(items, kategorien)
    if (!items.length) return <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>Keine Aufgaben. Über + hinzufügen oder eine Aufgabe hierher verschieben.</Typography>
    return <Stack spacing={0.75}>{gruppiert.map((gruppe) => <KompaktAbschnitt key={`${kontext}-${gruppe.id}`} titel={gruppe.name} anzahl={gruppe.anzahl} aktionen={gruppe.id !== 'ohne-kategorie' && kontext !== 'quarantaene' ? plus(planung, gruppe.id) : undefined} onDrop={gruppe.id !== 'ohne-kategorie' ? (event) => onDrop(event, { art: 'kategorie', kategorieId: gruppe.id }) : undefined}>
      <Stack spacing={0.75}>
        {gruppe.direkteAufgaben.map(renderAufgabe)}
        {gruppe.kinder.filter((kind) => kind.aufgaben.length).map((kind) => <KompaktAbschnitt key={kind.id} titel={kind.name} anzahl={kind.aufgaben.length} aktionen={kontext !== 'quarantaene' ? plus(planung, kind.id) : undefined} onDrop={(event) => onDrop(event, { art: 'kategorie', kategorieId: kind.id })}><Stack spacing={0.75}>{kind.aufgaben.map(renderAufgabe)}</Stack></KompaktAbschnitt>)}
      </Stack>
    </KompaktAbschnitt>)}</Stack>
  }
  const tagesAnzahl = gruppen.tage.reduce((summe, woche) => summe + woche.anzahl, 0)
  const wochenAnzahl = gruppen.wochen.reduce((summe, woche) => summe + woche.aufgaben.length, 0)
  return <Box sx={{ minWidth: 0 }}>
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}><Typography fontWeight={800}>Aufgabenübersicht</Typography><Button size="small" onClick={() => setAnsicht((wert) => wert + 1)}>Alles einklappen</Button></Stack>
    <Stack spacing={1} key={`${bereich}-${ansicht}`}>
      <KompaktAbschnitt titel="Tagesaufgaben" anzahl={tagesAnzahl} farbe="primary.main" aktionen={plus(heute)}>
        {ausgewaehlterTag && <Button size="small" onClick={onAlleTage}>Tagesfilter aufheben · alle Tage anzeigen</Button>}
        <Stack spacing={0.75}>{gruppen.tage.map((woche) => {
          const tage = ausgewaehlterTag ? woche.tage.filter((tag) => tag.datum === ausgewaehlterTag) : woche.tage
          if (!tage.length) return null
          return <KompaktAbschnitt key={woche.id} titel={kwName(woche.id)} anzahl={tage.reduce((summe, tag) => summe + tag.aufgaben.length, 0)}><Stack spacing={0.75}>{tage.map((tag) => <KompaktAbschnitt key={tag.datum} titel={`${datumName(tag.datum)}${tag.datum === heute ? ' · Heute' : tag.datum < heute && tag.aufgaben.some((item) => !item.erledigt) ? ' · Überfällig' : ''}`} anzahl={tag.aufgaben.length} aktionen={plus(tag.datum)} farbe={tag.datum < heute && tag.aufgaben.some((item) => !item.erledigt) ? 'error.main' : 'divider'} onDrop={(event) => onDrop(event, { art: 'tag', datum: tag.datum })}>{kategorienIn(tag.aufgaben, tag.datum, tag.datum)}</KompaktAbschnitt>)}</Stack></KompaktAbschnitt>
        })}</Stack>
        {!gruppen.tage.length && <Typography variant="body2" color="text.secondary">Keine Tagesaufgaben.</Typography>}
      </KompaktAbschnitt>
      <KompaktAbschnitt titel="Wochenaufgaben" anzahl={wochenAnzahl} farbe="info.main" aktionen={plus(isoWoche(heute).schluessel)}>
        <Stack spacing={0.75}>{gruppen.wochen.map((woche) => <KompaktAbschnitt key={woche.id} titel={kwName(woche.id)} anzahl={woche.aufgaben.length} aktionen={plus(woche.id)} onDrop={(event) => { const [, jahr, kw] = woche.id.split(':'); onDrop(event, { art: 'kw', jahr, woche: kw }) }}>{kategorienIn(woche.aufgaben, woche.id, woche.id)}</KompaktAbschnitt>)}</Stack>
        {!gruppen.wochen.length && <Typography variant="body2" color="text.secondary">Keine Wochenaufgaben. Mit + eine Kalenderwoche auswählen.</Typography>}
      </KompaktAbschnitt>
      <KompaktAbschnitt titel="Ohne Datum" anzahl={gruppen.ohne.length} aktionen={plus()} onDrop={(event) => onDrop(event, { art: 'ohne' })}>{kategorienIn(gruppen.ohne, '', 'ohne')}</KompaktAbschnitt>
      <KompaktAbschnitt titel="Quarantäne" anzahl={gruppen.quarantaene.length} farbe="warning.main" onDrop={(event) => onDrop(event, { art: 'quarantaene' })} hinweis={<Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Zurückgestellt und aus der aktiven Planung ausgeblendet. „Zurückholen“ stellt die bisherige Planung wieder her; „Verschieben“ erlaubt ein neues Ziel.</Typography>}>{kategorienIn(gruppen.quarantaene, '', 'quarantaene')}</KompaktAbschnitt>
    </Stack>
  </Box>
}
