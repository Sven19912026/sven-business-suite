import { useEffect, useRef, useState } from 'react'
import { Alert, Box, Button, Chip, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Paper, Stack, Tab, Tabs, TextField, Tooltip, Typography } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import EditIcon from '@mui/icons-material/Edit'
import DeleteIcon from '@mui/icons-material/Delete'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import PushPinIcon from '@mui/icons-material/PushPin'
import TaskAltIcon from '@mui/icons-material/TaskAlt'
import { collection, doc, query, serverTimestamp, where } from 'firebase/firestore'
import { trackedOnSnapshot as onSnapshot, trackedWriteBatch as writeBatch, trackedAddDoc as addDoc, trackedUpdateDoc as updateDoc } from '../firebaseUsage'
import { db } from '../firebase'
import { RichTextContent, RichTextEditor } from './RichText'
import { cleanRichTextForStorage, richTextToPlainText } from '../utils/richText'
import { STARTTHEMEN, gueltigeKalenderwoche, sortierteNotizen, verschobeneReihenfolge } from '../utils/notizen'

const SAMMLUNG = 'suiteNotizen'
const referenz = (id) => doc(db, SAMMLUNG, id)
const nachReihenfolge = (a, b) => (Number(a.reihenfolge) || 0) - (Number(b.reihenfolge) || 0) || a.id.localeCompare(b.id)

export default function NotizenIdeen({ user }) {
  return <Notizbuch key={user.uid} user={user} />
}

function Notizbuch({ user }) {
  const [daten, setDaten] = useState([])
  const [bereit, setBereit] = useState(false)
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [speichert, setSpeichert] = useState(false)
  const sperre = useRef(false)
  const [bereich, setBereich] = useState('arbeit')
  const [suche, setSuche] = useState('')
  const [suchbereich, setSuchbereich] = useState('aktuell')
  const [formular, setFormular] = useState(null)
  const [loeschen, setLoeschen] = useState(null)
  const [aufgabe, setAufgabe] = useState(null)
  const [gezogen, setGezogen] = useState(null)
  const schluessel = `suite-notizen-ansicht:${user.uid}`
  const [offen, setOffen] = useState(() => {
    try { return JSON.parse(localStorage.getItem(schluessel)) || {} } catch { return {} }
  })

  useEffect(() => onSnapshot(query(collection(db, SAMMLUNG), where('userId', '==', user.uid)), (snapshot) => {
    setDaten(snapshot.docs.map((item) => ({ ...item.data(), id: item.id })))
    setBereit(true)
  }, () => {
    setBereit(false)
    setFehler('Notizen konnten nicht geladen werden. Bitte Verbindung und Firebase-Zugriff prüfen.')
  }), [user.uid])

  function umklappen(id) {
    const neu = { ...offen, [id]: !offen[id] }
    setOffen(neu)
    try { localStorage.setItem(schluessel, JSON.stringify(neu)) } catch { /* Ansicht bleibt für diese Sitzung erhalten. */ }
  }

  async function speichern(aktion) {
    if (sperre.current) return
    sperre.current = true
    setSpeichert(true)
    setFehler('')
    setMeldung('')
    try { await aktion() } catch (error) {
      console.error('Notizen speichern:', error)
      setFehler('Die Änderung konnte nicht gespeichert werden. Deine Eingaben bleiben erhalten. Bitte erneut versuchen.')
    } finally { sperre.current = false; setSpeichert(false) }
  }

  const themen = daten.filter((item) => item.typ === 'thema' && item.bereich === bereich).sort(nachReihenfolge)
  const suchtext = suche.trim().toLocaleLowerCase('de')
  const alleBereiche = Boolean(suchtext) && suchbereich === 'alle'
  const sichtbareThemen = alleBereiche ? daten.filter((item) => item.typ === 'thema').sort(nachReihenfolge) : themen
  const notizenIn = (thema) => sortierteNotizen(daten.filter((item) => item.typ === 'notiz' && item.themaId === thema.id && item.bereich === thema.bereich))
  const passt = (notiz, thema) => !suchtext || `${thema.titel} ${notiz.titel} ${richTextToPlainText(notiz.inhalt)}`.toLocaleLowerCase('de').includes(suchtext)

  function neuesThema() {
    setFormular({ typ: 'thema', titel: '', farbe: '#3972d6', bereich, reihenfolge: Date.now() })
  }
  function neueNotiz(thema) {
    setFormular({ typ: 'notiz', titel: '', inhalt: '', themaId: thema.id, bereich: thema.bereich, angeheftet: false, reihenfolge: Date.now() })
  }
  function formularSpeichern() {
    if (!formular.titel.trim()) { setFehler('Bitte eine Überschrift eingeben.'); return }
    if (formular.typ === 'notiz' && !daten.some((item) => item.id === formular.themaId && item.typ === 'thema' && item.bereich === formular.bereich)) {
      setFehler('Das gewählte Thema ist nicht mehr vorhanden. Bitte ein anderes wählen.'); return
    }
    speichern(async () => {
      const { id, ...felder } = formular
      const neu = { ...felder, titel: felder.titel.trim(), userId: user.uid, aktualisiertAm: serverTimestamp() }
      if (neu.typ === 'notiz') neu.inhalt = cleanRichTextForStorage(neu.inhalt)
      if (id) await updateDoc(referenz(id), neu)
      else await addDoc(collection(db, SAMMLUNG), { ...neu, erstelltAm: serverTimestamp() })
      setFormular(null)
      setMeldung('Gespeichert.')
    })
  }
  function vorlagenAnlegen() {
    speichern(async () => {
      const batch = writeBatch(db)
      STARTTHEMEN.forEach((titel, index) => {
        // Feste IDs verhindern doppelte Startthemen bei paralleler Einrichtung.
        batch.set(referenz(`${user.uid}_${bereich}_start_${index}`), { typ: 'thema', titel, farbe: '#3972d6', bereich, reihenfolge: index, userId: user.uid, erstelltAm: serverTimestamp(), aktualisiertAm: serverTimestamp() })
      })
      await batch.commit()
    })
  }
  function endgueltigLoeschen() {
    speichern(async () => {
      const kinder = loeschen.typ === 'thema' ? notizenIn(loeschen) : []
      // Zuerst Kinder löschen, das Thema erst im letzten Batch entfernen.
      const ids = [...kinder.map((item) => item.id), loeschen.id]
      for (let i = 0; i < ids.length; i += 450) {
        const batch = writeBatch(db)
        ids.slice(i, i + 450).forEach((id) => batch.delete(referenz(id)))
        await batch.commit()
      }
      setLoeschen(null)
      setMeldung('Gelöscht.')
    })
  }
  function sortieren(items, id, zielId) {
    speichern(async () => {
      const ids = verschobeneReihenfolge(items, id, zielId)
      for (let i = 0; i < ids.length; i += 450) {
        const batch = writeBatch(db)
        ids.slice(i, i + 450).forEach((itemId, index) => batch.update(referenz(itemId), { reihenfolge: i + index, aktualisiertAm: serverTimestamp() }))
        await batch.commit()
      }
    })
  }
  function ablegen(event, thema, zielNotiz) {
    event.preventDefault()
    event.stopPropagation()
    const quelle = gezogen
    setGezogen(null)
    if (!quelle || speichert || suchtext) return
    if (quelle.typ === 'thema' && quelle.id !== thema.id) sortieren(themen, quelle.id, thema.id)
    if (quelle.typ === 'notiz') {
      const notiz = daten.find((item) => item.id === quelle.id)
      if (!notiz || notiz.bereich !== thema.bereich) return
      if (notiz.themaId !== thema.id) speichern(() => updateDoc(referenz(notiz.id), { themaId: thema.id, reihenfolge: Date.now(), aktualisiertAm: serverTimestamp() }))
      else if (zielNotiz && notiz.angeheftet === zielNotiz.angeheftet) sortieren(notizenIn(thema).filter((item) => Boolean(item.angeheftet) === Boolean(notiz.angeheftet)), notiz.id, zielNotiz.id)
    }
  }
  function sortierKnopf(item, items, richtung) {
    const index = items.findIndex((eintrag) => eintrag.id === item.id)
    const ziel = items[index + richtung]
    return <Tooltip title={richtung < 0 ? 'Nach oben' : 'Nach unten'}><span><IconButton size="small" aria-label={`${item.titel}: ${richtung < 0 ? 'nach oben' : 'nach unten'}`} disabled={speichert || !ziel || Boolean(suchtext)} onClick={() => sortieren(items, item.id, ziel.id)}>{richtung < 0 ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />}</IconButton></span></Tooltip>
  }
  function ziehgriff(item) {
    return <Tooltip title="Zum Sortieren ziehen"><span draggable={!speichert && !suchtext} onDragStart={(event) => { event.stopPropagation(); event.dataTransfer.setData('text/plain', item.id); event.dataTransfer.effectAllowed = 'move'; setGezogen({ id: item.id, typ: item.typ }) }} onDragEnd={() => setGezogen(null)} style={{ cursor: 'grab', display: 'inline-flex', touchAction: 'auto' }}><DragIndicatorIcon fontSize="small" color="action" /></span></Tooltip>
  }
  function aufgabeErstellen() {
    if (!aufgabe.titel.trim()) { setFehler('Bitte einen Aufgabentitel eingeben.'); return }
    if (aufgabe.planungsart === 'kw' && !gueltigeKalenderwoche(Number(aufgabe.kalenderjahr), Number(aufgabe.kalenderwoche))) {
      setFehler('Bitte eine gültige Kalenderwoche und ein gültiges Jahr eingeben.'); return
    }
    speichern(async () => {
      // Deterministische ID verhindert doppelte Übernahme bei erneutem Klick oder Verbindungsabbruch.
      const batch = writeBatch(db)
      batch.set(doc(db, 'suiteAufgaben', `notiz_${aufgabe.id}`), {
        userId: user.uid, titel: aufgabe.titel.trim(), beschreibung: '', notizen: cleanRichTextForStorage(aufgabe.inhalt),
        bereich: aufgabe.bereich, planungsart: aufgabe.planungsart,
        faelligAm: aufgabe.planungsart === 'tag' ? aufgabe.faelligAm : '',
        kalenderjahr: aufgabe.planungsart === 'kw' ? Number(aufgabe.kalenderjahr) : null,
        kalenderwoche: aufgabe.planungsart === 'kw' ? Number(aufgabe.kalenderwoche) : null,
        prioritaet: 'Mittel', status: 'Offen', erledigt: false, verantwortlich: '', kategorieId: '',
        wiederholung: 'Keine', offeneRueckmeldung: false, rahmenfarbe: '', unteraufgaben: [],
        manuelleReihenfolge: Date.now(), quellNotizId: aufgabe.id, erstelltAm: serverTimestamp(), aktualisiertAm: serverTimestamp(),
      })
      batch.update(referenz(aufgabe.id), { aufgabeId: `notiz_${aufgabe.id}`, aktualisiertAm: serverTimestamp() })
      await batch.commit()
      setAufgabe(null)
      setMeldung('Aufgabe angelegt. Du findest sie unter Aufgaben im gleichen Bereich. Die Notiz bleibt erhalten.')
    })
  }

  return <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 3 }, minWidth: 0 }}>
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <IconButton aria-label="Notizen & Ideen auf- oder zuklappen" aria-expanded={!offen.gesamtZu} onClick={() => umklappen('gesamtZu')}>{offen.gesamtZu ? <ExpandMoreIcon /> : <ExpandLessIcon />}</IconButton>
      <Typography variant="h6" sx={{ flex: 1 }}>Notizen &amp; Ideen</Typography>
      <Chip size="small" label={daten.filter((item) => item.typ === 'notiz' && item.bereich === bereich).length} aria-label="Anzahl Notizen im ausgewählten Bereich" />
    </Stack>
    {fehler && <Alert severity="error" role="alert" sx={{ mt: 1 }} onClose={() => setFehler('')}>{fehler}</Alert>}
    {meldung && <Alert severity="success" sx={{ mt: 1 }} onClose={() => setMeldung('')}>{meldung}</Alert>}
    <Collapse in={!offen.gesamtZu}>
      <Tabs value={bereich} onChange={(_, wert) => { setBereich(wert); setGezogen(null) }} aria-label="Notizbereich"><Tab value="arbeit" label="Arbeit" /><Tab value="privat" label="Privat" /></Tabs>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ my: 2 }}>
        <TextField size="small" fullWidth label="Notizen und Themen durchsuchen" value={suche} onChange={(event) => setSuche(event.target.value)} />
        <TextField select size="small" label="Suche in" value={suchbereich} onChange={(event) => setSuchbereich(event.target.value)} sx={{ minWidth: 170 }}><MenuItem value="aktuell">{bereich === 'arbeit' ? 'Arbeit' : 'Privat'}</MenuItem><MenuItem value="alle">Arbeit &amp; Privat</MenuItem></TextField>
        <Button startIcon={<AddIcon />} disabled={!bereit || speichert} onClick={neuesThema} sx={{ flexShrink: 0 }}>Neues Thema</Button>
      </Stack>
      {!bereit && <Typography color="text.secondary">Notizen werden geladen …</Typography>}
      {bereit && themen.length === 0 && !alleBereiche && <Box sx={{ p: 2, border: '1px dashed', borderColor: 'divider', borderRadius: 2 }}><Typography sx={{ mb: 1 }}>Dein Notizbereich für {bereich === 'arbeit' ? 'Arbeit' : 'Privat'} ist noch leer. Lege eigene Themen an oder beginne mit einer frei bearbeitbaren Vorlage.</Typography><Button disabled={speichert} onClick={vorlagenAnlegen}>Fünf Startthemen anlegen</Button></Box>}
      <Stack spacing={1.25}>
        {sichtbareThemen.map((thema) => {
          const notizen = notizenIn(thema)
          const treffer = notizen.filter((notiz) => passt(notiz, thema))
          if (suchtext && !treffer.length && !thema.titel.toLocaleLowerCase('de').includes(suchtext)) return null
          return <Paper key={thema.id} variant="outlined" onDragOver={(event) => event.preventDefault()} onDrop={(event) => ablegen(event, thema)} sx={{ borderLeft: `4px solid ${thema.farbe || '#3972d6'}`, p: 1, minWidth: 0 }}>
            <Stack direction="row" spacing={0.25} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              {ziehgriff(thema)}
              <IconButton size="small" aria-label={`${thema.titel} auf- oder zuklappen`} aria-expanded={Boolean(suchtext || offen[thema.id])} onClick={() => umklappen(thema.id)}>{suchtext || offen[thema.id] ? <ExpandLessIcon /> : <ExpandMoreIcon />}</IconButton>
              <Typography fontWeight={800} sx={{ minWidth: 60, flex: 1, overflowWrap: 'anywhere' }}>{thema.titel}{alleBereiche && <Typography component="span" variant="caption" color="text.secondary"> · {thema.bereich === 'arbeit' ? 'Arbeit' : 'Privat'}</Typography>}</Typography>
              <Chip size="small" label={notizen.length} />
              <IconButton size="small" aria-label={`Notiz zu ${thema.titel} hinzufügen`} disabled={speichert} onClick={() => neueNotiz(thema)}><AddIcon /></IconButton>
              <Box sx={{ display: 'flex', justifyContent: 'flex-end', flexBasis: { xs: '100%', sm: 'auto' } }}>
              {sortierKnopf(thema, themen, -1)}{sortierKnopf(thema, themen, 1)}
              <IconButton size="small" aria-label={`Thema ${thema.titel} bearbeiten`} disabled={speichert} onClick={() => setFormular({ ...thema })}><EditIcon fontSize="small" /></IconButton>
              <IconButton size="small" aria-label={`Thema ${thema.titel} löschen`} disabled={speichert} onClick={() => setLoeschen(thema)}><DeleteIcon fontSize="small" /></IconButton>
              </Box>
            </Stack>
            <Collapse in={Boolean(suchtext || offen[thema.id])}>
              {!notizen.length && <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>Noch keine Notizen. Über + kannst du eine hinzufügen.</Typography>}
              {treffer.map((notiz) => <Box key={notiz.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => ablegen(event, thema, notiz)} sx={{ mt: 1, p: 1, bgcolor: 'action.hover', borderRadius: 2 }}>
                <Stack direction="row" spacing={0.25} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  {ziehgriff(notiz)}
                  <IconButton size="small" aria-label={`${notiz.titel} auf- oder zuklappen`} aria-expanded={Boolean(suchtext || offen[notiz.id])} onClick={() => umklappen(notiz.id)}>{suchtext || offen[notiz.id] ? <ExpandLessIcon /> : <ExpandMoreIcon />}</IconButton>
                  <Typography sx={{ flex: 1, minWidth: 60, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }} fontWeight={700}>{notiz.titel}</Typography>
                  <IconButton size="small" aria-label={`${notiz.titel} ${notiz.angeheftet ? 'lösen' : 'anpinnen'}`} aria-pressed={Boolean(notiz.angeheftet)} color={notiz.angeheftet ? 'primary' : 'default'} disabled={speichert} onClick={() => speichern(() => updateDoc(referenz(notiz.id), { angeheftet: !notiz.angeheftet, aktualisiertAm: serverTimestamp() }))}><PushPinIcon fontSize="small" /></IconButton>
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end', flexBasis: { xs: '100%', sm: 'auto' } }}>
                  {sortierKnopf(notiz, notizen.filter((item) => Boolean(item.angeheftet) === Boolean(notiz.angeheftet)), -1)}{sortierKnopf(notiz, notizen.filter((item) => Boolean(item.angeheftet) === Boolean(notiz.angeheftet)), 1)}
                  <IconButton size="small" aria-label={`Notiz ${notiz.titel} bearbeiten oder verschieben`} disabled={speichert} onClick={() => setFormular({ ...notiz })}><EditIcon fontSize="small" /></IconButton>
                  <Tooltip title={notiz.aufgabeId ? 'Bereits als Aufgabe übernommen' : 'Als Aufgabe übernehmen'}><span><IconButton size="small" aria-label={`${notiz.titel} als Aufgabe übernehmen`} disabled={speichert || Boolean(notiz.aufgabeId)} onClick={() => setAufgabe({ ...notiz, planungsart: 'tag', faelligAm: '', kalenderjahr: new Date().getFullYear(), kalenderwoche: '' })}><TaskAltIcon fontSize="small" /></IconButton></span></Tooltip>
                  <IconButton size="small" aria-label={`Notiz ${notiz.titel} löschen`} disabled={speichert} onClick={() => setLoeschen(notiz)}><DeleteIcon fontSize="small" /></IconButton>
                  </Box>
                </Stack>
                <Collapse in={Boolean(suchtext || offen[notiz.id])}><RichTextContent value={notiz.inhalt} sx={{ p: 1, overflowWrap: 'anywhere' }} /></Collapse>
              </Box>)}
            </Collapse>
          </Paper>
        })}
      </Stack>
      {bereit && suchtext && !sichtbareThemen.some((thema) => thema.titel.toLocaleLowerCase('de').includes(suchtext) || notizenIn(thema).some((notiz) => passt(notiz, thema))) && <Typography color="text.secondary" sx={{ py: 2 }}>Keine Treffer.</Typography>}
    </Collapse>

    <Dialog open={Boolean(formular)} fullWidth maxWidth="md" onClose={() => { if (!speichert) setFormular(null) }}>
      <DialogTitle>{formular?.typ === 'thema' ? 'Thema bearbeiten' : 'Notiz bearbeiten'}</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        {fehler && <Alert severity="error">{fehler}</Alert>}
        <TextField autoFocus multiline minRows={1} fullWidth label="Überschrift" value={formular?.titel || ''} onChange={(event) => setFormular({ ...formular, titel: event.target.value })} />
        {formular?.typ === 'thema' ? <TextField type="color" label="Rahmenfarbe" value={formular.farbe || '#3972d6'} onChange={(event) => setFormular({ ...formular, farbe: event.target.value })} slotProps={{ inputLabel: { shrink: true } }} /> : <>
          <TextField select fullWidth label="Thema / Notiz verschieben" value={formular?.themaId || ''} onChange={(event) => setFormular({ ...formular, themaId: event.target.value, reihenfolge: Date.now() })}>{daten.filter((item) => item.typ === 'thema' && item.bereich === formular?.bereich).sort(nachReihenfolge).map((thema) => <MenuItem key={thema.id} value={thema.id}>{thema.titel}</MenuItem>)}</TextField>
          <RichTextEditor listen label="Inhalt" value={formular?.inhalt || ''} onChange={(inhalt) => setFormular({ ...formular, inhalt })} />
        </>}
      </Stack></DialogContent>
      <DialogActions><Button disabled={speichert} onClick={() => setFormular(null)}>Abbrechen</Button><Button disabled={speichert} variant="contained" onClick={formularSpeichern}>{speichert ? 'Speichert …' : 'Speichern'}</Button></DialogActions>
    </Dialog>
    <Dialog open={Boolean(loeschen)} onClose={() => { if (!speichert) setLoeschen(null) }}>
      <DialogTitle>{loeschen?.typ === 'thema' ? 'Thema mit allen Notizen löschen?' : 'Notiz löschen?'}</DialogTitle>
      <DialogContent>{fehler && <Alert severity="error">{fehler}</Alert>}„{loeschen?.titel}“ wird dauerhaft gelöscht. {loeschen?.typ === 'thema' && 'Alle enthaltenen Notizen werden ebenfalls gelöscht.'} Bereits übernommene Aufgaben bleiben erhalten.</DialogContent>
      <DialogActions><Button disabled={speichert} onClick={() => setLoeschen(null)}>Abbrechen</Button><Button color="error" disabled={speichert} onClick={endgueltigLoeschen}>Dauerhaft löschen</Button></DialogActions>
    </Dialog>
    <Dialog open={Boolean(aufgabe)} fullWidth maxWidth="sm" onClose={() => { if (!speichert) setAufgabe(null) }}>
      <DialogTitle>Als Aufgabe übernehmen</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        {fehler && <Alert severity="error">{fehler}</Alert>}
        <TextField multiline fullWidth label="Aufgabentitel" value={aufgabe?.titel || ''} onChange={(event) => setAufgabe({ ...aufgabe, titel: event.target.value })} />
        <TextField select label="Planungsart" value={aufgabe?.planungsart || 'tag'} onChange={(event) => setAufgabe({ ...aufgabe, planungsart: event.target.value })}><MenuItem value="tag">Datum</MenuItem><MenuItem value="kw">Kalenderwoche</MenuItem></TextField>
        {aufgabe?.planungsart === 'kw' ? <Stack direction="row" spacing={1}><TextField label="Jahr" type="number" value={aufgabe.kalenderjahr} onChange={(event) => setAufgabe({ ...aufgabe, kalenderjahr: event.target.value })} /><TextField label="Kalenderwoche" type="number" value={aufgabe.kalenderwoche} onChange={(event) => setAufgabe({ ...aufgabe, kalenderwoche: event.target.value })} /></Stack> : <TextField type="date" label="Datum (optional)" slotProps={{ inputLabel: { shrink: true } }} value={aufgabe?.faelligAm || ''} onChange={(event) => setAufgabe({ ...aufgabe, faelligAm: event.target.value })} />}
        <Typography variant="body2" color="text.secondary">Der Inhalt wird als formatierte Aufgabennotiz übernommen. Die ursprüngliche Notiz bleibt erhalten.</Typography>
      </Stack></DialogContent>
      <DialogActions><Button disabled={speichert} onClick={() => setAufgabe(null)}>Abbrechen</Button><Button disabled={speichert} variant="contained" onClick={aufgabeErstellen}>Aufgabe anlegen</Button></DialogActions>
    </Dialog>
  </Paper>
}
