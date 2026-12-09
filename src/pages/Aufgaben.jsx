// UPDATE: Einklappbare Prioritätsgruppen und manuelle Drag-and-Drop-Sortierung
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import CategoryIcon from '@mui/icons-material/Category'
import DeleteIcon from '@mui/icons-material/Delete'
import EditIcon from '@mui/icons-material/Edit'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import TaskAltIcon from '@mui/icons-material/TaskAlt'
import TodayIcon from '@mui/icons-material/Today'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import AssignmentIcon from '@mui/icons-material/Assignment'
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined'
import WorkIcon from '@mui/icons-material/Work'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import DriveFileMoveIcon from '@mui/icons-material/DriveFileMove'
import RestoreIcon from '@mui/icons-material/Restore'
import AufgabenPlanung from '../components/AufgabenPlanung'
import KompaktAbschnitt from '../components/KompaktAbschnitt'
import TagesplanAbschnitte from '../components/TagesplanAbschnitte'
import { isoWoche, planungVerschieben } from '../utils/aufgabenPlanung'
import {
  collection,
  doc,
  query,
  serverTimestamp,
  where,
} from "firebase/firestore";
import {
  trackedAddDoc as addDoc,
  trackedDeleteDoc as deleteDoc,
  trackedOnSnapshot as onSnapshot,
  trackedSetDoc as setDoc,
  trackedUpdateDoc as updateDoc,
  trackedWriteBatch as writeBatch,
} from "../firebaseUsage";
import { auth, db } from '../firebase'
import { RichTextContent, RichTextEditor } from '../components/RichText'
import { cleanRichTextForStorage, richTextToPlainText } from '../utils/richText'

const STANDARD_KATEGORIE = 'Allgemein'
const PRIORITAETEN = ['Hoch', 'Mittel', 'Niedrig']
const LEERE_AUFGABE = {
  titel: '',
  beschreibung: '',
  notizen: '',
  verantwortlich: '',
  kategorieId: '',
  prioritaet: 'Mittel',
  status: 'Offen',
  faelligAm: '',
  planungsart: 'tag',
  quarantaene: false,
  kalenderwoche: '',
  kalenderjahr: '',
  wiederholung: 'Keine',
  erledigt: false,
  bereich: '',
  offeneRueckmeldung: false,
  rahmenfarbe: '',
  unteraufgaben: [],
}


function planungsSchluessel(aufgabe) {
  return aufgabe.planungsart === 'kw'
    ? `KW:${aufgabe.kalenderjahr}:${String(aufgabe.kalenderwoche).padStart(2, '0')}`
    : (aufgabe.faelligAm || '')
}

function planungAusSchluessel(value) {
  if (!value.startsWith('KW:')) return { planungsart: 'tag', faelligAm: value, kalenderjahr: null, kalenderwoche: null }
  const [, jahr, woche] = value.split(':')
  return { planungsart: 'kw', faelligAm: '', kalenderjahr: Number(jahr), kalenderwoche: Number(woche) }
}

function kwGueltig(jahr, woche) {
  if (!Number.isInteger(jahr) || jahr < 1900 || jahr > 9999 || !Number.isInteger(woche) || woche < 1 || woche > 53) return false
  const tag = new Date(Date.UTC(jahr, 0, 1)).getUTCDay()
  const schaltjahr = jahr % 4 === 0 && (jahr % 100 !== 0 || jahr % 400 === 0)
  return woche <= 52 || tag === 4 || (tag === 3 && schaltjahr)
}

function heuteIso() {
  const datum = new Date()
  const offset = datum.getTimezoneOffset()
  return new Date(datum.getTime() - offset * 60000).toISOString().slice(0, 10)
}

function datumFormatieren(value) {
  if (!value) return 'Kein Termin'
  const datum = new Date(`${value}T00:00:00`)
  return Number.isNaN(datum.getTime())
    ? value
    : datum.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
}

function datumsGruppeFormatieren(value) {
  if (value?.startsWith('KW:')) { const [, jahr, woche] = value.split(':'); return `KW ${Number(woche)} / ${jahr}` }
  if (!value) return 'Ohne Fälligkeitsdatum'
  const datum = new Date(`${value}T00:00:00`)
  return Number.isNaN(datum.getTime())
    ? value
    : datum.toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
}

function zeitstempelFormatieren(value) {
  if (!value) return 'Zeitpunkt nicht verfügbar'
  const datum = typeof value?.toDate === 'function'
    ? value.toDate()
    : value?.seconds
      ? new Date(value.seconds * 1000)
      : new Date(value)
  return Number.isNaN(datum.getTime())
    ? 'Zeitpunkt nicht verfügbar'
    : datum.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })
}

function prioritaetsFarbe(prioritaet) {
  if (prioritaet === 'Hoch') return 'error'
  if (prioritaet === 'Niedrig') return 'success'
  return 'warning'
}

function naechstesDatum(value, wiederholung) {
  if (!value || wiederholung === 'Keine') return ''
  const datum = new Date(`${value}T00:00:00`)
  if (wiederholung === 'Täglich') datum.setDate(datum.getDate() + 1)
  if (wiederholung === 'Wöchentlich') datum.setDate(datum.getDate() + 7)
  if (wiederholung === 'Monatlich') datum.setMonth(datum.getMonth() + 1)
  if (wiederholung === 'Jährlich') datum.setFullYear(datum.getFullYear() + 1)
  const offset = datum.getTimezoneOffset()
  return new Date(datum.getTime() - offset * 60000).toISOString().slice(0, 10)
}

function unteraufgabenNormalisieren(value) {
  if (!Array.isArray(value)) return []

  return value
    .map((unteraufgabe, index) => ({
      id: String(unteraufgabe?.id || `unteraufgabe-${index}`),
      titel: String(unteraufgabe?.titel || '').trim(),
      notiz: String(unteraufgabe?.notiz || ''),
      erledigt: unteraufgabe?.erledigt === true,
      erstelltAm: unteraufgabe?.erstelltAm || '',
    }))
    .filter((unteraufgabe) => unteraufgabe.titel)
}

function neueUnteraufgabeId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return `unteraufgabe-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

const MAX_TAGESABLAUF_SEITEN = 4

function tagesablaufDokumentId(userId, bereich, datum) {
  return `${String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '-')}-${bereich}-${datum}`
}

function tagesablaufSeitenNormalisieren(data) {
  const gespeicherteSeiten = Array.isArray(data?.seiten)
    ? data.seiten.map((inhalt) => String(inhalt || ''))
    : [String(data?.inhalt || '')]

  const seiten = gespeicherteSeiten.slice(0, MAX_TAGESABLAUF_SEITEN)
  return seiten.length ? seiten : ['']
}

function Kennzahl({ icon, label, wert }) {
  return (
    <Paper variant="outlined" sx={{ p: 1.25 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={0.75} sx={{ alignItems: 'center', justifyContent: 'center' }}>
        <Box sx={{ display: { xs: 'none', sm: 'block' } }}>{icon}</Box>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 900 }}>{wert}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', fontSize: { xs: '0.72rem', sm: '0.8rem' } }}>{label}</Typography>
        </Box>
      </Stack>
    </Paper>
  )
}

export default function Aufgaben() {
  const user = auth.currentUser
  const [aufgaben, setAufgaben] = useState([])
  const [kategorien, setKategorien] = useState([])
  const [aufgabenGeladen, setAufgabenGeladen] = useState(false)
  const [kategorienGeladen, setKategorienGeladen] = useState(false)
  const [fehler, setFehler] = useState('')
  const [suche, setSuche] = useState('')
  const [filterKategorie, setFilterKategorie] = useState('Alle')
  const [filterStatus, setFilterStatus] = useState('Offen')
  const [sortierung, setSortierung] = useState('Fälligkeit')
  const [kalenderMonat, setKalenderMonat] = useState(() => heuteIso().slice(0, 7))
  const [kalenderTag, setKalenderTag] = useState('')
  const [rueckmeldungsUebersichtOffen, setRueckmeldungsUebersichtOffen] = useState(false)
  const [heute, setHeute] = useState(() => heuteIso())
  const [bereich, setBereich] = useState(() => {
    const aktuelleUserId = auth.currentUser?.uid
    if (!aktuelleUserId) return 'arbeit'

    const gespeichert = localStorage.getItem(`sven-suite-aufgaben-bereich-${aktuelleUserId}`)
    return gespeichert === 'privat' ? 'privat' : 'arbeit'
  })

  const [aufgabeDialog, setAufgabeDialog] = useState(false)
  const [aufgabeId, setAufgabeId] = useState(null)
  const [aufgabeForm, setAufgabeForm] = useState(LEERE_AUFGABE)

  const [kategorieDialog, setKategorieDialog] = useState(false)
  const [kategorieId, setKategorieId] = useState(null)
  const [kategorieName, setKategorieName] = useState('')
  const [kategorieBereich, setKategorieBereich] = useState('arbeit')
  const [kategorieParentId, setKategorieParentId] = useState('')
  const [verschiebenForm, setVerschiebenForm] = useState(null)

  const [loeschKategorie, setLoeschKategorie] = useState(null)
  const [loeschBestaetigung, setLoeschBestaetigung] = useState('')
  const [verschiebeAufgaben, setVerschiebeAufgaben] = useState(false)
  const [speichert, setSpeichert] = useState(false)
  const [erledigteOffen, setErledigteOffen] = useState(false)
  const [offeneAufgaben, setOffeneAufgaben] = useState({})
  const [manuelleSortierung, setManuelleSortierung] = useState(() => {
    const aktuelleUserId = auth.currentUser?.uid
    if (!aktuelleUserId) return false
    return localStorage.getItem(`sven-suite-aufgaben-manuell-${aktuelleUserId}`) === 'true'
  })
  const [gezogeneAufgabeId, setGezogeneAufgabeId] = useState('')
  const [dragUeberAufgabeId, setDragUeberAufgabeId] = useState('')
  const [gezogeneUnteraufgabe, setGezogeneUnteraufgabe] = useState({ aufgabeId: '', unteraufgabeId: '' })
  const [dragUeberUnteraufgabeId, setDragUeberUnteraufgabeId] = useState('')
  const [sortierungSpeichert, setSortierungSpeichert] = useState(false)
  const [unteraufgabeEingaben, setUnteraufgabeEingaben] = useState({})
  const [unteraufgabeNotizEingaben, setUnteraufgabeNotizEingaben] = useState({})
  const [unteraufgabeNotizEntwuerfe, setUnteraufgabeNotizEntwuerfe] = useState({})
  const [unteraufgabeSpeichertId, setUnteraufgabeSpeichertId] = useState('')
  const [offeneUnteraufgabeNotizen, setOffeneUnteraufgabeNotizen] = useState({})
  const [tagesablaufDatum, setTagesablaufDatum] = useState(() => heuteIso())
  const [tagesablaufSeiten, setTagesablaufSeiten] = useState([''])
  const [tagesablaufEntwuerfe, setTagesablaufEntwuerfe] = useState([''])
  const [tagesablaufAbschnitte, setTagesablaufAbschnitte] = useState([])
  const [tagesablaufAbschnittEntwuerfe, setTagesablaufAbschnittEntwuerfe] = useState([])
  const [tagesablaufSeite, setTagesablaufSeite] = useState(0)
  const [tagesablaufOffen, setTagesablaufOffen] = useState(false)
  const [tagesablaufGeladen, setTagesablaufGeladen] = useState(false)
  const [tagesablaufSpeichert, setTagesablaufSpeichert] = useState(false)
  const laufendeKategorieBereinigungen = useRef(new Set())
  const laufendeRueckmeldungsUebertragungen = useRef(new Set())

  useEffect(() => {
    let tageswechselTimer = null

    const datumAktualisieren = () => {
      setHeute(heuteIso())
    }

    const naechstenTageswechselPlanen = () => {
      if (tageswechselTimer) window.clearTimeout(tageswechselTimer)
      const jetzt = new Date()
      const naechsterTag = new Date(jetzt)
      naechsterTag.setHours(24, 0, 1, 0)
      tageswechselTimer = window.setTimeout(() => {
        datumAktualisieren()
        naechstenTageswechselPlanen()
      }, Math.max(1000, naechsterTag.getTime() - jetzt.getTime()))
    }

    const sichtbarkeitPruefen = () => {
      if (document.visibilityState === 'visible') datumAktualisieren()
    }

    datumAktualisieren()
    naechstenTageswechselPlanen()
    window.addEventListener('focus', datumAktualisieren)
    document.addEventListener('visibilitychange', sichtbarkeitPruefen)

    return () => {
      if (tageswechselTimer) window.clearTimeout(tageswechselTimer)
      window.removeEventListener('focus', datumAktualisieren)
      document.removeEventListener('visibilitychange', sichtbarkeitPruefen)
    }
  }, [])

  useEffect(() => {
    if (!user) return undefined
    const aufgabenQuery = query(collection(db, 'suiteAufgaben'), where('userId', '==', user.uid))
    const kategorienQuery = query(collection(db, 'aufgabenKategorien'), where('userId', '==', user.uid))

    const unsubAufgaben = onSnapshot(
      aufgabenQuery,
      (snapshot) => {
        setAufgaben(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))
        setAufgabenGeladen(true)
      },
      () => setFehler('Aufgaben konnten nicht geladen werden. Prüfe die Firestore-Regeln.'),
    )
    const unsubKategorien = onSnapshot(
      kategorienQuery,
      (snapshot) => {
        setKategorien(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))
        setKategorienGeladen(true)
      },
      () => setFehler('Kategorien konnten nicht geladen werden. Prüfe die Firestore-Regeln.'),
    )
    return () => { unsubAufgaben(); unsubKategorien() }
  }, [user])

  useEffect(() => {
    if (!user || !aufgabenGeladen || !heute) return

    const zuUebertragen = aufgaben.filter((aufgabe) => (
      aufgabe.offeneRueckmeldung === true
      && aufgabe.quarantaene !== true
      && aufgabe.erledigt !== true
      && Boolean(aufgabe.faelligAm)
      && aufgabe.faelligAm < heute
      && !laufendeRueckmeldungsUebertragungen.current.has(aufgabe.id)
    ))

    if (!zuUebertragen.length) return

    zuUebertragen.forEach((aufgabe) => laufendeRueckmeldungsUebertragungen.current.add(aufgabe.id))

    Promise.all(zuUebertragen.map((aufgabe) => updateDoc(doc(db, 'suiteAufgaben', aufgabe.id), {
      faelligAm: heute,
      rueckmeldungUebertragenAm: serverTimestamp(),
      aktualisiertAm: serverTimestamp(),
    })))
      .catch((error) => {
        console.error(error)
        setFehler('Offene Rückmeldungen konnten nicht automatisch auf den aktuellen Tag übertragen werden.')
      })
      .finally(() => {
        zuUebertragen.forEach((aufgabe) => laufendeRueckmeldungsUebertragungen.current.delete(aufgabe.id))
      })
  }, [aufgaben, aufgabenGeladen, heute, user])


  useEffect(() => {
    if (!user || !tagesablaufDatum) return undefined

    const tagesablaufRef = doc(
      db,
      'aufgabenTagesablaeufe',
      tagesablaufDokumentId(user.uid, bereich, tagesablaufDatum),
    )

    return onSnapshot(
      tagesablaufRef,
      (snapshot) => {
        const seiten = snapshot.exists()
          ? tagesablaufSeitenNormalisieren(snapshot.data())
          : ['']
        setTagesablaufSeiten(seiten)
        setTagesablaufEntwuerfe(seiten)
        const abschnitte = Array.isArray(snapshot.data()?.abschnitte)
          ? snapshot.data().abschnitte.map((item, index) => ({ id: String(item.id || `abschnitt-${index}`), titel: String(item.titel || ''), inhalt: String(item.inhalt || '') }))
          : []
        setTagesablaufAbschnitte(abschnitte)
        setTagesablaufAbschnittEntwuerfe(abschnitte)
        setTagesablaufSeite((aktuelleSeite) => Math.min(aktuelleSeite, seiten.length - 1))
        setTagesablaufGeladen(true)
      },
      (error) => {
        console.error(error)
        setTagesablaufGeladen(true)
        setFehler('Tagesablauf konnte nicht geladen werden. Prüfe die Firestore-Regeln.')
      },
    )
  }, [user, bereich, tagesablaufDatum])

  useEffect(() => {
    if (!user) return

    const standardKategorien = [
      { id: `allgemein-${user.uid}-arbeit`, bereich: 'arbeit' },
      { id: `allgemein-${user.uid}-privat`, bereich: 'privat' },
    ]

    Promise.all(standardKategorien.map((eintrag) => setDoc(
      doc(db, 'aufgabenKategorien', eintrag.id),
      {
        userId: user.uid,
        name: STANDARD_KATEGORIE,
        bereich: eintrag.bereich,
        system: true,
        aktualisiertAm: serverTimestamp(),
      },
      { merge: true },
    ))).catch((error) => {
      console.error(error)
      setFehler('Die Standardkategorien konnten nicht angelegt werden.')
    })
  }, [user])


  useEffect(() => {
    if (!user || !aufgabenGeladen || !kategorienGeladen) return

    const allgemeinName = STANDARD_KATEGORIE.toLocaleLowerCase('de-DE')

    ;['arbeit', 'privat'].forEach((zielBereich) => {
      const standardId = `allgemein-${user.uid}-${zielBereich}`
      const allgemeinKategorien = kategorien.filter((kategorie) => (
        (kategorie.bereich || 'arbeit') === zielBereich
        && String(kategorie.name || '').trim().toLocaleLowerCase('de-DE') === allgemeinName
      ))
      const standardKategorieVorhanden = allgemeinKategorien.some((kategorie) => kategorie.id === standardId)
      const doppelteKategorien = allgemeinKategorien.filter((kategorie) => kategorie.id !== standardId)

      if (!standardKategorieVorhanden || !doppelteKategorien.length) return

      const doppelteIds = new Set(doppelteKategorien.map((kategorie) => kategorie.id))
      const bereinigungsId = `${zielBereich}:${[...doppelteIds].sort().join(',')}`
      if (laufendeKategorieBereinigungen.current.has(bereinigungsId)) return
      laufendeKategorieBereinigungen.current.add(bereinigungsId)

      const batch = writeBatch(db)
      aufgaben
        .filter((aufgabe) => doppelteIds.has(aufgabe.kategorieId))
        .forEach((aufgabe) => batch.update(doc(db, 'suiteAufgaben', aufgabe.id), {
          kategorieId: standardId,
          aktualisiertAm: serverTimestamp(),
        }))
      doppelteKategorien.forEach((kategorie) => {
        batch.delete(doc(db, 'aufgabenKategorien', kategorie.id))
      })

      batch.commit().catch((error) => {
        laufendeKategorieBereinigungen.current.delete(bereinigungsId)
        console.error(error)
        setFehler('Die doppelte Kategorie „Allgemein“ konnte nicht automatisch bereinigt werden.')
      })
    })
  }, [aufgaben, aufgabenGeladen, kategorien, kategorienGeladen, user])

  const bereichKategorien = useMemo(
    () => kategorien.filter((item) => (item.bereich || 'arbeit') === bereich),
    [kategorien, bereich],
  )

  const sortierteKategorien = useMemo(() => {
    const eindeutigeKategorien = new Map()
    const standardId = `allgemein-${user?.uid}-${bereich}`

    bereichKategorien.forEach((kategorie) => {
      const schluessel = String(kategorie.name || '').trim().toLocaleLowerCase('de-DE')
      const vorhanden = eindeutigeKategorien.get(schluessel)

      if (!vorhanden || kategorie.id === standardId) {
        eindeutigeKategorien.set(schluessel, kategorie)
      }
    })

    const alle = [...eindeutigeKategorien.values()].sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'))
    const wurzeln = alle.filter((item) => !item.parentId || !alle.some((parent) => parent.id === item.parentId))
    const geordnet = wurzeln.flatMap((item) => [item, ...alle.filter((kind) => kind.parentId === item.id)])
    return [...geordnet, ...alle.filter((item) => !geordnet.some((eintrag) => eintrag.id === item.id))]
  }, [bereichKategorien, bereich, user?.uid])
  const standardKategorie = bereichKategorien.find((item) => item.id === `allgemein-${user?.uid}-${bereich}`)
    || bereichKategorien.find((item) => String(item.name || '').trim().toLocaleLowerCase('de-DE') === STANDARD_KATEGORIE.toLocaleLowerCase('de-DE'))
  const manuelleSortierungSchluessel = user ? `sven-suite-aufgaben-manuell-${user.uid}` : ''
  const bereichSchluessel = user ? `sven-suite-aufgaben-bereich-${user.uid}` : ''
  const bereichName = bereich === 'privat' ? 'Privat' : 'Arbeit'
  const tagesablaufEntwurf = tagesablaufEntwuerfe[tagesablaufSeite] || ''
  const tagesablaufSeitenAnzahl = tagesablaufEntwuerfe.length
  const tagesablaufHatAenderungen = JSON.stringify(tagesablaufEntwuerfe) !== JSON.stringify(tagesablaufSeiten)
    || JSON.stringify(tagesablaufAbschnittEntwuerfe) !== JSON.stringify(tagesablaufAbschnitte)

  function tagesablaufEntwurfAktualisieren(inhalt) {
    setTagesablaufEntwuerfe((vorher) => vorher.map((seite, index) => (
      index === tagesablaufSeite ? inhalt : seite
    )))
  }

  function tagesablaufSeiteHinzufuegen() {
    if (tagesablaufEntwuerfe.length >= MAX_TAGESABLAUF_SEITEN) return
    const neueSeite = tagesablaufEntwuerfe.length
    setTagesablaufEntwuerfe((vorher) => [...vorher, ''])
    setTagesablaufSeite(neueSeite)
    setTagesablaufOffen(true)
  }

  // Nur Aufgaben mit einer ausdrücklichen Bereichszuordnung werden angezeigt.
  // Bestehende Aufgaben ohne "bereich" bleiben unverändert und werden nicht automatisch migriert.
  const bereichAufgaben = useMemo(
    () => aufgaben.filter((aufgabe) => aufgabe.bereich === bereich),
    [aufgaben, bereich],
  )

  const kennzahlen = useMemo(() => ({
    offen: bereichAufgaben.filter((a) => !a.erledigt && !a.quarantaene).length,
    heute: bereichAufgaben.filter((a) => !a.erledigt && !a.quarantaene && a.faelligAm === heute).length,
    ueberfaellig: bereichAufgaben.filter((a) => !a.erledigt && !a.quarantaene && a.faelligAm && a.faelligAm < heute).length,
    erledigt: bereichAufgaben.filter((a) => a.erledigt).length,
  }), [bereichAufgaben, heute])


  const letzteErledigte = useMemo(() => [...bereichAufgaben]
    .filter((aufgabe) => aufgabe.erledigt && !aufgabe.quarantaene)
    .sort((a, b) => {
      const aZeit = a.erledigtAm?.seconds || a.aktualisiertAm?.seconds || 0
      const bZeit = b.erledigtAm?.seconds || b.aktualisiertAm?.seconds || 0
      return bZeit - aZeit
    })
    .slice(0, 10), [bereichAufgaben])

  const gefilterteAufgaben = useMemo(() => {
    const term = suche.trim().toLowerCase()
    return bereichAufgaben
      .filter((item) => filterStatus === 'Alle' || (filterStatus === 'Erledigt' ? item.erledigt : !item.erledigt))
      .filter((item) => filterKategorie === 'Alle' || item.kategorieId === filterKategorie || kategorien.some((kategorie) => kategorie.id === item.kategorieId && kategorie.parentId === filterKategorie))
      .filter((item) => {
        if (!term) return true
        const unteraufgabenText = unteraufgabenNormalisieren(item.unteraufgaben)
          .map((unteraufgabe) => `${unteraufgabe.titel} ${richTextToPlainText(unteraufgabe.notiz)}`)
          .join(' ')
        return [
          item.titel,
          datumsGruppeFormatieren(planungsSchluessel(item)),
          richTextToPlainText(item.beschreibung),
          richTextToPlainText(item.notizen),
          item.verantwortlich,
          unteraufgabenText,
        ].some((wert) => String(wert || '').toLowerCase().includes(term))
      })
  }, [bereichAufgaben, filterKategorie, filterStatus, suche, kategorien])

  const kalenderAnzahlen = useMemo(() => {
    const anzahl = {}
    gefilterteAufgaben.forEach((aufgabe) => {
      if (!aufgabe.quarantaene && aufgabe.planungsart !== 'kw' && aufgabe.faelligAm) anzahl[aufgabe.faelligAm] = (anzahl[aufgabe.faelligAm] || 0) + 1
    })
    return anzahl
  }, [gefilterteAufgaben])

  const kalenderTage = useMemo(() => {
    const [jahr, monat] = kalenderMonat.split('-').map(Number)
    const offset = (new Date(jahr, monat - 1, 1).getDay() + 6) % 7
    const anzahl = new Date(jahr, monat, 0).getDate()
    return Array.from({ length: Math.ceil((offset + anzahl) / 7) * 7 }, (_, index) => {
      const tag = index - offset + 1
      return tag < 1 || tag > anzahl ? '' : `${kalenderMonat}-${String(tag).padStart(2, '0')}`
    })
  }, [kalenderMonat])

  function kalenderBlaettern(schritt) {
    const [jahr, monat] = kalenderMonat.split('-').map(Number)
    const datum = new Date(jahr, monat - 1 + schritt, 1)
    setKalenderMonat(`${datum.getFullYear()}-${String(datum.getMonth() + 1).padStart(2, '0')}`)
  }

  const prioritaetsGruppen = useMemo(() => PRIORITAETEN
    .map((prioritaet) => {
      const gruppenAufgaben = gefilterteAufgaben
        .filter((aufgabe) => (aufgabe.prioritaet || 'Mittel') === prioritaet)
        .sort((a, b) => {
          if (manuelleSortierung) {
            const reihenfolgeA = Number.isFinite(Number(a.manuelleReihenfolge))
              ? Number(a.manuelleReihenfolge)
              : Number.MAX_SAFE_INTEGER
            const reihenfolgeB = Number.isFinite(Number(b.manuelleReihenfolge))
              ? Number(b.manuelleReihenfolge)
              : Number.MAX_SAFE_INTEGER
            if (reihenfolgeA !== reihenfolgeB) return reihenfolgeA - reihenfolgeB
          }

          if (sortierung === 'Titel') return String(a.titel).localeCompare(String(b.titel), 'de')
          const faelligkeit = String(a.faelligAm || '9999-12-31').localeCompare(String(b.faelligAm || '9999-12-31'))
          if (faelligkeit !== 0) return faelligkeit
          return String(a.titel).localeCompare(String(b.titel), 'de')
        })

      return { id: `prioritaet-${prioritaet.toLowerCase()}`, prioritaet, name: `Priorität ${prioritaet}`, aufgaben: gruppenAufgaben }
    })
    .filter((gruppe) => gruppe.aufgaben.length > 0), [gefilterteAufgaben, manuelleSortierung, sortierung])

  const sortiertePlanAufgaben = prioritaetsGruppen.flatMap((gruppe) => gruppe.aufgaben)

  function verschiebenOeffnen(aufgabe) {
    setFehler('')
    const kw = isoWoche(heute)
    setVerschiebenForm({ id: aufgabe.id, titel: aufgabe.titel, kategorieId: aufgabe.kategorieId,
      art: aufgabe.quarantaene ? 'zurueck' : aufgabe.planungsart === 'kw' ? 'kw' : aufgabe.faelligAm ? 'tag' : 'ohne',
      datum: aufgabe.faelligAm || heute, jahr: aufgabe.kalenderjahr || kw.jahr, woche: aufgabe.kalenderwoche || kw.woche })
  }

  async function aufgabePlanungAendern(aufgabe, ziel) {
    if (!user || speichert || sortierungSpeichert || !aufgabe || aufgabe.bereich !== bereich) return
    if (ziel.art === 'kw' && !kwGueltig(Number(ziel.jahr), Number(ziel.woche))) {
      setFehler('Bitte eine gültige ISO-Kalenderwoche und ein gültiges Jahr wählen.'); return
    }
    if (ziel.art === 'tag' && !/^\d{4}-\d{2}-\d{2}$/.test(ziel.datum || '')) {
      setFehler('Bitte ein Datum wählen.'); return
    }
    if (ziel.kategorieId && !bereichKategorien.some((item) => item.id === ziel.kategorieId)) {
      setFehler('Bitte eine Kategorie aus diesem Bereich wählen.'); return
    }
    setSpeichert(true)
    setFehler('')
    try {
      await updateDoc(doc(db, 'suiteAufgaben', aufgabe.id), {
        ...planungVerschieben(aufgabe, ziel),
        ...(ziel.kategorieId ? { kategorieId: ziel.kategorieId } : {}),
        aktualisiertAm: serverTimestamp(),
      })
      setVerschiebenForm(null)
    } catch (error) {
      console.error(error)
      setFehler('Aufgabe konnte nicht verschoben werden. Die bisherige Planung bleibt erhalten.')
    } finally { setSpeichert(false); dragBeenden() }
  }

  function planungAblegen(event, ziel) {
    if (event.dataTransfer.types.includes('application/x-sven-unteraufgabe')) return
    const id = event.dataTransfer.getData('text/plain') || gezogeneAufgabeId
    const aufgabe = aufgaben.find((item) => item.id === id)
    if (aufgabe) aufgabePlanungAendern(aufgabe, ziel)
  }

  function bereichWechseln(_event, neuerBereich) {
    if (!neuerBereich) return
    if (
      tagesablaufHatAenderungen
      && !window.confirm('Im Tagesablauf gibt es ungespeicherte Änderungen. Bereich trotzdem wechseln?')
    ) return

    setTagesablaufGeladen(false)
    setTagesablaufSeiten([''])
    setTagesablaufEntwuerfe([''])
    setTagesablaufAbschnitte([])
    setTagesablaufAbschnittEntwuerfe([])
    setTagesablaufSeite(0)
    setBereich(neuerBereich)
    setFilterKategorie('Alle')
    if (bereichSchluessel) localStorage.setItem(bereichSchluessel, neuerBereich)
  }

  function tagesablaufDatumWechseln(event) {
    const neuesDatum = event.target.value
    if (!neuesDatum || neuesDatum === tagesablaufDatum) return
    if (
      tagesablaufHatAenderungen
      && !window.confirm('Im Tagesablauf gibt es ungespeicherte Änderungen. Datum trotzdem wechseln?')
    ) return
    setTagesablaufGeladen(false)
    setTagesablaufSeiten([''])
    setTagesablaufEntwuerfe([''])
    setTagesablaufAbschnitte([])
    setTagesablaufAbschnittEntwuerfe([])
    setTagesablaufSeite(0)
    setTagesablaufDatum(neuesDatum)
  }

  async function tagesablaufSpeichern() {
    if (!user || !tagesablaufDatum || tagesablaufSpeichert) return

    setTagesablaufSpeichert(true)
    setFehler('')
    try {
      const seiten = tagesablaufEntwuerfe
        .slice(0, MAX_TAGESABLAUF_SEITEN)
        .map((inhalt) => cleanRichTextForStorage(inhalt))
      if (!seiten.length) seiten.push('')
      const abschnitte = tagesablaufAbschnittEntwuerfe.map((item) => ({ id: item.id, titel: item.titel.trim(), inhalt: cleanRichTextForStorage(item.inhalt) }))

      await setDoc(
        doc(
          db,
          'aufgabenTagesablaeufe',
          tagesablaufDokumentId(user.uid, bereich, tagesablaufDatum),
        ),
        {
          userId: user.uid,
          bereich,
          datum: tagesablaufDatum,
          inhalt: seiten[0] || '',
          seiten,
          seitenAnzahl: seiten.length,
          abschnitte,
          aktualisiertAm: serverTimestamp(),
        },
        { merge: true },
      )
      setTagesablaufSeiten(seiten)
      setTagesablaufEntwuerfe(seiten)
      setTagesablaufAbschnitte(abschnitte)
      setTagesablaufAbschnittEntwuerfe(abschnitte)
    } catch (error) {
      console.error(error)
      setFehler('Tagesablauf konnte nicht gespeichert werden.')
    } finally {
      setTagesablaufSpeichert(false)
    }
  }

  const offeneRueckmeldungenGesamt = useMemo(() => bereichAufgaben
    .filter((aufgabe) => !aufgabe.quarantaene && aufgabe.offeneRueckmeldung === true && !aufgabe.erledigt && aufgabe.status !== 'Erledigt')
    .sort((erste, zweite) => {
      const datum = planungsSchluessel(erste).localeCompare(planungsSchluessel(zweite))
      return datum || String(erste.titel || '').localeCompare(String(zweite.titel || ''), 'de')
    }), [bereichAufgaben])

  function neueAufgabe(kategorieId = '', prioritaet = 'Mittel', faelligAm = '') {
    setAufgabeId(null)
    setAufgabeForm({
      ...LEERE_AUFGABE,
      bereich,
      kategorieId: kategorieId || standardKategorie?.id || sortierteKategorien[0]?.id || '',
      prioritaet,
      ...planungAusSchluessel(faelligAm),
    })
    setAufgabeDialog(true)
  }

  function aufgabeUmschalten(id) {
    setOffeneAufgaben((vorher) => ({ ...vorher, [id]: !vorher[id] }))
  }

  function manuelleSortierungUmschalten(event) {
    const aktiviert = event.target.checked
    setManuelleSortierung(aktiviert)
    setGezogeneAufgabeId('')
    setDragUeberAufgabeId('')
    setGezogeneUnteraufgabe({ aufgabeId: '', unteraufgabeId: '' })
    setDragUeberUnteraufgabeId('')
    if (manuelleSortierungSchluessel) {
      localStorage.setItem(manuelleSortierungSchluessel, String(aktiviert))
    }
  }

  function naechsteManuelleReihenfolge(prioritaet, aufgabenBereich, ausgeschlossenId = '') {
    const werte = aufgaben
      .filter((aufgabe) => aufgabe.id !== ausgeschlossenId)
      .filter((aufgabe) => (aufgabe.bereich || 'arbeit') === aufgabenBereich)
      .filter((aufgabe) => (aufgabe.prioritaet || 'Mittel') === prioritaet)
      .map((aufgabe) => Number(aufgabe.manuelleReihenfolge))
      .filter(Number.isFinite)

    return (werte.length ? Math.max(...werte) : 0) + 1000
  }

  function dragStarten(event, aufgabe) {
    if (sortierungSpeichert) return
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', aufgabe.id)
    setGezogeneAufgabeId(aufgabe.id)
  }

  function dragUeber(event, zielAufgabe) {
    if (!manuelleSortierung || sortierungSpeichert) return
    const quelle = aufgaben.find((aufgabe) => aufgabe.id === gezogeneAufgabeId)
    if (
      !quelle
      || (quelle.prioritaet || 'Mittel') !== (zielAufgabe.prioritaet || 'Mittel')
      || quelle.kategorieId !== zielAufgabe.kategorieId
      || Boolean(quelle.quarantaene) !== Boolean(zielAufgabe.quarantaene)
      || planungsSchluessel(quelle) !== planungsSchluessel(zielAufgabe)
      || (quelle.offeneRueckmeldung === true) !== (zielAufgabe.offeneRueckmeldung === true)
    ) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDragUeberAufgabeId(zielAufgabe.id)
  }

  function dragBeenden() {
    setGezogeneAufgabeId('')
    setDragUeberAufgabeId('')
  }

  async function aufgabeAblegen(event, zielAufgabe) {
    event.preventDefault()
    event.stopPropagation()
    const quelle = aufgaben.find((aufgabe) => aufgabe.id === (event.dataTransfer.getData('text/plain') || gezogeneAufgabeId))
    if (quelle && (planungsSchluessel(quelle) !== planungsSchluessel(zielAufgabe)
      || Boolean(quelle.quarantaene) !== Boolean(zielAufgabe.quarantaene)
      || (quelle.offeneRueckmeldung === true) !== (zielAufgabe.offeneRueckmeldung === true)) && !sortierungSpeichert) {
      if (zielAufgabe.quarantaene) {
        await aufgabePlanungAendern(quelle, { art: 'quarantaene' })
        return
      }
      await aufgabeTagesKategorieAendern(event, planungsSchluessel(zielAufgabe), false, zielAufgabe.offeneRueckmeldung === true)
      return
    }
    if (!manuelleSortierung || sortierungSpeichert) {
      dragBeenden()
      return
    }
    const quellId = event.dataTransfer.getData('text/plain') || gezogeneAufgabeId
    const quellAufgabe = aufgaben.find((aufgabe) => aufgabe.id === quellId)
    if (!quellAufgabe || quellAufgabe.id === zielAufgabe.id) {
      dragBeenden()
      return
    }

    const prioritaet = quellAufgabe.prioritaet || 'Mittel'
    if (
      prioritaet !== (zielAufgabe.prioritaet || 'Mittel')
      || quellAufgabe.kategorieId !== zielAufgabe.kategorieId
      || Boolean(quellAufgabe.quarantaene) !== Boolean(zielAufgabe.quarantaene)
      || planungsSchluessel(quellAufgabe) !== planungsSchluessel(zielAufgabe)
      || (quellAufgabe.offeneRueckmeldung === true) !== (zielAufgabe.offeneRueckmeldung === true)
    ) {
      setFehler('Aufgaben können nur innerhalb derselben Priorität, desselben Fälligkeitstags und derselben Tageskategorie sortiert werden.')
      dragBeenden()
      return
    }

    const sichtbareGruppe = prioritaetsGruppen.find((gruppe) => gruppe.prioritaet === prioritaet)
    if (!sichtbareGruppe) {
      dragBeenden()
      return
    }

    const sichtbareIds = sichtbareGruppe.aufgaben
      .filter((aufgabe) => aufgabe.kategorieId === quellAufgabe.kategorieId && Boolean(aufgabe.quarantaene) === Boolean(quellAufgabe.quarantaene))
      .filter((aufgabe) => planungsSchluessel(aufgabe) === planungsSchluessel(quellAufgabe))
      .filter((aufgabe) => (aufgabe.offeneRueckmeldung === true) === (quellAufgabe.offeneRueckmeldung === true))
      .map((aufgabe) => aufgabe.id)
    const quellIndex = sichtbareIds.indexOf(quellAufgabe.id)
    const zielIndex = sichtbareIds.indexOf(zielAufgabe.id)
    if (quellIndex < 0 || zielIndex < 0) {
      dragBeenden()
      return
    }

    const neueSichtbareIds = [...sichtbareIds]
    const [verschobeneId] = neueSichtbareIds.splice(quellIndex, 1)
    neueSichtbareIds.splice(zielIndex, 0, verschobeneId)

    const vollstaendigeGruppe = [...bereichAufgaben]
      .filter((aufgabe) => aufgabe.kategorieId === quellAufgabe.kategorieId && Boolean(aufgabe.quarantaene) === Boolean(quellAufgabe.quarantaene))
      .filter((aufgabe) => (aufgabe.prioritaet || 'Mittel') === prioritaet)
      .filter((aufgabe) => planungsSchluessel(aufgabe) === planungsSchluessel(quellAufgabe))
      .filter((aufgabe) => (aufgabe.offeneRueckmeldung === true) === (quellAufgabe.offeneRueckmeldung === true))
      .sort((a, b) => {
        const aWert = Number.isFinite(Number(a.manuelleReihenfolge)) ? Number(a.manuelleReihenfolge) : Number.MAX_SAFE_INTEGER
        const bWert = Number.isFinite(Number(b.manuelleReihenfolge)) ? Number(b.manuelleReihenfolge) : Number.MAX_SAFE_INTEGER
        if (aWert !== bWert) return aWert - bWert
        return String(a.faelligAm || '9999-12-31').localeCompare(String(b.faelligAm || '9999-12-31'))
      })

    const sichtbareMenge = new Set(sichtbareIds)
    let sichtbarerIndex = 0
    const neueGesamtreihenfolge = vollstaendigeGruppe.map((aufgabe) => {
      if (!sichtbareMenge.has(aufgabe.id)) return aufgabe
      const naechsteId = neueSichtbareIds[sichtbarerIndex]
      sichtbarerIndex += 1
      return vollstaendigeGruppe.find((eintrag) => eintrag.id === naechsteId)
    })

    setSortierungSpeichert(true)
    setFehler('')
    try {
      const batch = writeBatch(db)
      neueGesamtreihenfolge.forEach((aufgabe, index) => {
        batch.update(doc(db, 'suiteAufgaben', aufgabe.id), {
          manuelleReihenfolge: (index + 1) * 1000,
          aktualisiertAm: serverTimestamp(),
        })
      })
      await batch.commit()
    } catch (error) {
      console.error(error)
      setFehler('Die individuelle Reihenfolge konnte nicht gespeichert werden.')
    } finally {
      setSortierungSpeichert(false)
      dragBeenden()
    }
  }

  async function aufgabeTagesKategorieAendern(event, zielDatum, zielIstUeberfaellig, offeneRueckmeldung) {
    event.preventDefault()
    event.stopPropagation()
    if (!user || sortierungSpeichert) return

    const quellId = event.dataTransfer.getData('text/plain') || gezogeneAufgabeId
    const quellAufgabe = aufgaben.find((aufgabe) => aufgabe.id === quellId)
    if (!quellAufgabe) {
      dragBeenden()
      return
    }

    const istQuelleUeberfaellig = Boolean(
      !quellAufgabe.erledigt
      && !quellAufgabe.quarantaene
      && quellAufgabe.faelligAm
      && quellAufgabe.faelligAm < heute,
    )
    const gleicherTag = zielIstUeberfaellig
      ? istQuelleUeberfaellig
      : planungsSchluessel(quellAufgabe) === (zielDatum || '')

    if (!gleicherTag && zielIstUeberfaellig) { dragBeenden(); return }

    if (!quellAufgabe.quarantaene && gleicherTag && (quellAufgabe.offeneRueckmeldung === true) === offeneRueckmeldung) {
      dragBeenden()
      return
    }

    setSortierungSpeichert(true)
    setFehler('')
    try {
      await updateDoc(doc(db, 'suiteAufgaben', quellAufgabe.id), {
        ...(!gleicherTag ? planungAusSchluessel(zielDatum || '') : {}),
        quarantaene: false,
        offeneRueckmeldung,
        aktualisiertAm: serverTimestamp(),
      })
    } catch (error) {
      console.error(error)
      setFehler('Die Aufgabe konnte nicht in die gewünschte Tageskategorie verschoben werden.')
    } finally {
      setSortierungSpeichert(false)
      dragBeenden()
    }
  }

  function aufgabeBearbeiten(aufgabe) {
    setAufgabeId(aufgabe.id)
    setAufgabeForm({
      ...LEERE_AUFGABE,
      ...aufgabe,
      bereich: aufgabe.bereich || bereich,
      status: aufgabe.erledigt ? 'Erledigt' : (aufgabe.status || 'Offen'),
      unteraufgaben: unteraufgabenNormalisieren(aufgabe.unteraufgaben),
    })
    setAufgabeDialog(true)
  }

  async function aufgabeSpeichern() {
    if (!user || !aufgabeForm.titel.trim() || !aufgabeForm.kategorieId) return
    if (aufgabeForm.planungsart === 'kw' && !kwGueltig(Number(aufgabeForm.kalenderjahr), Number(aufgabeForm.kalenderwoche))) {
      setFehler('Bitte ein gültiges Kalenderjahr und eine gültige ISO-Kalenderwoche eingeben.')
      return
    }
    setSpeichert(true)
    setFehler('')
    try {
      const erledigt = aufgabeForm.status === 'Erledigt'
      const bisherigeAufgabe = aufgaben.find((aufgabe) => aufgabe.id === aufgabeId)
      const aufgabenBereich = aufgabeForm.bereich || bereich
      const prioritaet = aufgabeForm.prioritaet || 'Mittel'
      const prioritaetOderBereichGeaendert = !bisherigeAufgabe
        || (bisherigeAufgabe.prioritaet || 'Mittel') !== prioritaet
        || (bisherigeAufgabe.bereich || 'arbeit') !== aufgabenBereich
      const manuelleReihenfolge = prioritaetOderBereichGeaendert
        ? naechsteManuelleReihenfolge(prioritaet, aufgabenBereich, aufgabeId || '')
        : (Number.isFinite(Number(bisherigeAufgabe.manuelleReihenfolge))
          ? Number(bisherigeAufgabe.manuelleReihenfolge)
          : naechsteManuelleReihenfolge(prioritaet, aufgabenBereich, aufgabeId || ''))
      const daten = {
        ...aufgabeForm,
        ...planungAusSchluessel(planungsSchluessel(aufgabeForm)),
        prioritaet,
        manuelleReihenfolge,
        bereich: aufgabeForm.bereich || bereich,
        titel: aufgabeForm.titel.trim(),
        beschreibung: cleanRichTextForStorage(aufgabeForm.beschreibung),
        notizen: cleanRichTextForStorage(aufgabeForm.notizen),
        verantwortlich: aufgabeForm.verantwortlich.trim(),
        unteraufgaben: unteraufgabenNormalisieren(aufgabeForm.unteraufgaben),
        erledigt,
        userId: user.uid,
        aktualisiertAm: serverTimestamp(),
      }
      if (aufgabeId) await updateDoc(doc(db, 'suiteAufgaben', aufgabeId), daten)
      else await addDoc(collection(db, 'suiteAufgaben'), { ...daten, erstelltAm: serverTimestamp() })
      setAufgabeDialog(false)
    } catch (error) {
      console.error(error)
      setFehler('Aufgabe konnte nicht gespeichert werden.')
    } finally { setSpeichert(false) }
  }

  function unteraufgabeDragStarten(event, aufgabe, unteraufgabe) {
    event.stopPropagation()
    if (!manuelleSortierung || unteraufgabeSpeichertId === aufgabe.id) {
      event.preventDefault()
      return
    }

    const payload = `${aufgabe.id}:${unteraufgabe.id}`
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-sven-unteraufgabe', payload)
    event.dataTransfer.setData('text/plain', `unteraufgabe:${payload}`)
    setGezogeneUnteraufgabe({ aufgabeId: aufgabe.id, unteraufgabeId: unteraufgabe.id })
    setDragUeberUnteraufgabeId('')
  }

  function unteraufgabeDragUeber(event, aufgabe, unteraufgabe) {
    if (
      !manuelleSortierung
      || unteraufgabeSpeichertId === aufgabe.id
      || gezogeneUnteraufgabe.aufgabeId !== aufgabe.id
      || !gezogeneUnteraufgabe.unteraufgabeId
    ) return

    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'move'
    setDragUeberUnteraufgabeId(`${aufgabe.id}:${unteraufgabe.id}`)
  }

  function unteraufgabeDragBeenden(event) {
    event?.stopPropagation?.()
    setGezogeneUnteraufgabe({ aufgabeId: '', unteraufgabeId: '' })
    setDragUeberUnteraufgabeId('')
  }

  async function unteraufgabeAblegen(event, aufgabe, zielUnteraufgabeId) {
    event.preventDefault()
    event.stopPropagation()

    if (!manuelleSortierung || unteraufgabeSpeichertId === aufgabe.id) {
      unteraufgabeDragBeenden()
      return
    }

    const payload = event.dataTransfer.getData('application/x-sven-unteraufgabe')
    const [payloadAufgabeId = '', payloadUnteraufgabeId = ''] = payload.split(':')
    const quellAufgabeId = payloadAufgabeId || gezogeneUnteraufgabe.aufgabeId
    const quellUnteraufgabeId = payloadUnteraufgabeId || gezogeneUnteraufgabe.unteraufgabeId

    if (!quellUnteraufgabeId || quellUnteraufgabeId === zielUnteraufgabeId) {
      unteraufgabeDragBeenden()
      return
    }

    if (quellAufgabeId !== aufgabe.id) {
      setFehler('Unteraufgaben können nur innerhalb derselben Hauptaufgabe sortiert werden.')
      unteraufgabeDragBeenden()
      return
    }

    const unteraufgaben = unteraufgabenNormalisieren(aufgabe.unteraufgaben)
    const quellIndex = unteraufgaben.findIndex((unteraufgabe) => unteraufgabe.id === quellUnteraufgabeId)
    const zielIndex = unteraufgaben.findIndex((unteraufgabe) => unteraufgabe.id === zielUnteraufgabeId)
    if (quellIndex < 0 || zielIndex < 0) {
      unteraufgabeDragBeenden()
      return
    }

    const neueUnteraufgaben = [...unteraufgaben]
    const [verschobeneUnteraufgabe] = neueUnteraufgaben.splice(quellIndex, 1)
    neueUnteraufgaben.splice(zielIndex, 0, verschobeneUnteraufgabe)

    setUnteraufgabeSpeichertId(aufgabe.id)
    setFehler('')
    try {
      await updateDoc(doc(db, 'suiteAufgaben', aufgabe.id), {
        unteraufgaben: neueUnteraufgaben,
        aktualisiertAm: serverTimestamp(),
      })
      setAufgaben((vorher) => vorher.map((item) => (
        item.id === aufgabe.id ? { ...item, unteraufgaben: neueUnteraufgaben } : item
      )))
    } catch (error) {
      console.error(error)
      setFehler('Die Reihenfolge der Unteraufgaben konnte nicht gespeichert werden.')
    } finally {
      setUnteraufgabeSpeichertId('')
      unteraufgabeDragBeenden()
    }
  }

  async function unteraufgabeHinzufuegen(aufgabe) {
    const titel = String(unteraufgabeEingaben[aufgabe.id] || '').trim()
    const notiz = cleanRichTextForStorage(unteraufgabeNotizEingaben[aufgabe.id] || '')
    if (!user || !titel || unteraufgabeSpeichertId === aufgabe.id) return

    setUnteraufgabeSpeichertId(aufgabe.id)
    setFehler('')
    try {
      const unteraufgaben = [
        ...unteraufgabenNormalisieren(aufgabe.unteraufgaben),
        {
          id: neueUnteraufgabeId(),
          titel,
          notiz,
          erledigt: false,
          erstelltAm: new Date().toISOString(),
        },
      ]
      await updateDoc(doc(db, 'suiteAufgaben', aufgabe.id), {
        unteraufgaben,
        aktualisiertAm: serverTimestamp(),
      })
      setUnteraufgabeEingaben((vorher) => ({ ...vorher, [aufgabe.id]: '' }))
      setUnteraufgabeNotizEingaben((vorher) => ({ ...vorher, [aufgabe.id]: '' }))
    } catch (error) {
      console.error(error)
      setFehler('Unteraufgabe konnte nicht hinzugefügt werden.')
    } finally {
      setUnteraufgabeSpeichertId('')
    }
  }

  async function unteraufgabeTitelAendern(aufgabe, unteraufgabeId, titel) {
    if (!user || unteraufgabeSpeichertId === aufgabe.id) return

    const normalisierteUnteraufgaben = unteraufgabenNormalisieren(aufgabe.unteraufgaben)
    const aktuelleUnteraufgabe = normalisierteUnteraufgaben.find((unteraufgabe) => unteraufgabe.id === unteraufgabeId)
    const neuerTitel = String(titel || '').trim()
    if (!aktuelleUnteraufgabe || !neuerTitel || aktuelleUnteraufgabe.titel === neuerTitel) return

    setUnteraufgabeSpeichertId(aufgabe.id)
    setFehler('')
    try {
      const unteraufgaben = normalisierteUnteraufgaben.map((unteraufgabe) => (
        unteraufgabe.id === unteraufgabeId
          ? { ...unteraufgabe, titel: neuerTitel }
          : unteraufgabe
      ))
      await updateDoc(doc(db, 'suiteAufgaben', aufgabe.id), {
        unteraufgaben,
        aktualisiertAm: serverTimestamp(),
      })
    } catch (error) {
      console.error(error)
      setFehler('Titel der Unteraufgabe konnte nicht gespeichert werden.')
    } finally {
      setUnteraufgabeSpeichertId('')
    }
  }

  async function unteraufgabeNotizAendern(aufgabe, unteraufgabeId, notiz) {
    if (!user || unteraufgabeSpeichertId === aufgabe.id) return false

    const normalisierteUnteraufgaben = unteraufgabenNormalisieren(aufgabe.unteraufgaben)
    const aktuelleUnteraufgabe = normalisierteUnteraufgaben.find((unteraufgabe) => unteraufgabe.id === unteraufgabeId)
    const neueNotiz = cleanRichTextForStorage(notiz)
    if (!aktuelleUnteraufgabe) return false
    if (cleanRichTextForStorage(aktuelleUnteraufgabe.notiz) === neueNotiz) return true

    setUnteraufgabeSpeichertId(aufgabe.id)
    setFehler('')
    try {
      const unteraufgaben = normalisierteUnteraufgaben.map((unteraufgabe) => (
        unteraufgabe.id === unteraufgabeId
          ? { ...unteraufgabe, notiz: neueNotiz }
          : unteraufgabe
      ))
      await updateDoc(doc(db, 'suiteAufgaben', aufgabe.id), {
        unteraufgaben,
        aktualisiertAm: serverTimestamp(),
      })
      setAufgaben((vorher) => vorher.map((item) => (
        item.id === aufgabe.id ? { ...item, unteraufgaben } : item
      )))
      return true
    } catch (error) {
      console.error(error)
      setFehler('Notiz der Unteraufgabe konnte nicht gespeichert werden.')
      return false
    } finally {
      setUnteraufgabeSpeichertId('')
    }
  }

  async function unteraufgabeNotizEntwurfSpeichern(aufgabe, unteraufgabeId) {
    const schluessel = `${aufgabe.id}:${unteraufgabeId}`
    if (!Object.prototype.hasOwnProperty.call(unteraufgabeNotizEntwuerfe, schluessel)) return

    const entwurf = unteraufgabeNotizEntwuerfe[schluessel]
    const gespeichert = await unteraufgabeNotizAendern(aufgabe, unteraufgabeId, entwurf)
    if (!gespeichert) return

    setUnteraufgabeNotizEntwuerfe((vorher) => {
      if (vorher[schluessel] !== entwurf) return vorher
      const naechsterStand = { ...vorher }
      delete naechsterStand[schluessel]
      return naechsterStand
    })
  }

  async function unteraufgabeStatusAendern(aufgabe, unteraufgabeId) {
    if (!user || unteraufgabeSpeichertId === aufgabe.id) return

    setUnteraufgabeSpeichertId(aufgabe.id)
    setFehler('')
    try {
      const unteraufgaben = unteraufgabenNormalisieren(aufgabe.unteraufgaben).map((unteraufgabe) => (
        unteraufgabe.id === unteraufgabeId
          ? { ...unteraufgabe, erledigt: !unteraufgabe.erledigt }
          : unteraufgabe
      ))
      await updateDoc(doc(db, 'suiteAufgaben', aufgabe.id), {
        unteraufgaben,
        aktualisiertAm: serverTimestamp(),
      })
    } catch (error) {
      console.error(error)
      setFehler('Status der Unteraufgabe konnte nicht geändert werden.')
    } finally {
      setUnteraufgabeSpeichertId('')
    }
  }

  async function unteraufgabeLoeschen(aufgabe, unteraufgabe) {
    if (!window.confirm(`Unteraufgabe „${unteraufgabe.titel}“ wirklich löschen?`)) return
    if (!user || unteraufgabeSpeichertId === aufgabe.id) return

    setUnteraufgabeSpeichertId(aufgabe.id)
    setFehler('')
    try {
      const unteraufgaben = unteraufgabenNormalisieren(aufgabe.unteraufgaben)
        .filter((eintrag) => eintrag.id !== unteraufgabe.id)
      await updateDoc(doc(db, 'suiteAufgaben', aufgabe.id), {
        unteraufgaben,
        aktualisiertAm: serverTimestamp(),
      })
    } catch (error) {
      console.error(error)
      setFehler('Unteraufgabe konnte nicht gelöscht werden.')
    } finally {
      setUnteraufgabeSpeichertId('')
    }
  }

  async function aufgabeStatusAendern(aufgabe) {
    try {
      const wirdErledigt = !aufgabe.erledigt
      await updateDoc(doc(db, 'suiteAufgaben', aufgabe.id), {
        erledigt: wirdErledigt,
        status: wirdErledigt ? 'Erledigt' : 'Offen',
        erledigtAm: wirdErledigt ? serverTimestamp() : null,
        aktualisiertAm: serverTimestamp(),
      })
      if (wirdErledigt && aufgabe.wiederholung && aufgabe.wiederholung !== 'Keine' && aufgabe.faelligAm) {
        await addDoc(collection(db, 'suiteAufgaben'), {
          ...aufgabe,
          id: undefined,
          erledigt: false,
          status: 'Offen',
          bereich: aufgabe.bereich || bereich,
          faelligAm: naechstesDatum(aufgabe.faelligAm, aufgabe.wiederholung),
          unteraufgaben: unteraufgabenNormalisieren(aufgabe.unteraufgaben).map((unteraufgabe) => ({
            ...unteraufgabe,
            erledigt: false,
          })),
          manuelleReihenfolge: naechsteManuelleReihenfolge(
            aufgabe.prioritaet || 'Mittel',
            aufgabe.bereich || bereich,
          ),
          userId: user.uid,
          erstelltAm: serverTimestamp(),
          aktualisiertAm: serverTimestamp(),
        })
      }
    } catch (error) {
      console.error(error)
      setFehler('Status konnte nicht geändert werden.')
    }
  }

  async function aufgabeLoeschen(aufgabe) {
    if (!window.confirm(`Aufgabe „${aufgabe.titel}“ wirklich löschen?`)) return
    try { await deleteDoc(doc(db, 'suiteAufgaben', aufgabe.id)) }
    catch (error) { console.error(error); setFehler('Aufgabe konnte nicht gelöscht werden.') }
  }

  function neueKategorie() { setKategorieId(null); setKategorieName(''); setKategorieBereich(bereich); setKategorieParentId(''); setKategorieDialog(true) }
  function kategorieBearbeiten(kategorie) { setKategorieId(kategorie.id); setKategorieName(kategorie.name); setKategorieBereich(kategorie.bereich || 'arbeit'); setKategorieParentId(kategorie.parentId || ''); setKategorieDialog(true) }

  async function kategorieSpeichern() {
    const name = kategorieName.trim()
    if (!user || !name) return
    if (kategorien.some((item) => item.id !== kategorieId && (item.bereich || 'arbeit') === kategorieBereich && item.name.toLowerCase() === name.toLowerCase())) {
      setFehler('Eine Kategorie mit diesem Namen existiert bereits.'); return
    }
    if (kategorieParentId && (!kategorien.some((item) => item.id === kategorieParentId && !item.parentId && (item.bereich || 'arbeit') === kategorieBereich && item.id !== kategorieId)
      || kategorien.some((item) => item.parentId === kategorieId))) {
      setFehler('Bitte ein Oberthema aus demselben Bereich wählen. Ein Oberthema mit Unterkategorien kann nicht selbst zur Unterkategorie werden.'); return
    }
    setSpeichert(true); setFehler('')
    try {
      if (kategorieId) await updateDoc(doc(db, 'aufgabenKategorien', kategorieId), { name, parentId: kategorieParentId, aktualisiertAm: serverTimestamp() })
      else await addDoc(collection(db, 'aufgabenKategorien'), { userId: user.uid, name, parentId: kategorieParentId, bereich: kategorieBereich, system: false, erstelltAm: serverTimestamp(), aktualisiertAm: serverTimestamp() })
      setKategorieDialog(false)
    } catch (error) { console.error(error); setFehler('Kategorie konnte nicht gespeichert werden.') }
    finally { setSpeichert(false) }
  }

  function loeschenVorbereiten(kategorie) { setLoeschKategorie(kategorie); setLoeschBestaetigung(''); setVerschiebeAufgaben(true) }

  async function kategorieSicherLoeschen() {
    if (!user || !loeschKategorie || loeschBestaetigung !== loeschKategorie.name) return
    const betroffeneAufgaben = aufgaben.filter((item) => item.kategorieId === loeschKategorie.id)
    if (betroffeneAufgaben.length && !standardKategorie) { setFehler('Keine Standardkategorie vorhanden.'); return }
    setSpeichert(true); setFehler('')
    try {
      const batch = writeBatch(db)
      betroffeneAufgaben.forEach((aufgabe) => {
        const ref = doc(db, 'suiteAufgaben', aufgabe.id)
        if (verschiebeAufgaben) batch.update(ref, { kategorieId: standardKategorie.id, aktualisiertAm: serverTimestamp() })
        else batch.delete(ref)
      })
      kategorien.filter((item) => item.parentId === loeschKategorie.id).forEach((item) => {
        batch.update(doc(db, 'aufgabenKategorien', item.id), { parentId: '', aktualisiertAm: serverTimestamp() })
      })
      batch.delete(doc(db, 'aufgabenKategorien', loeschKategorie.id))
      await batch.commit()
      if (filterKategorie === loeschKategorie.id) setFilterKategorie('Alle')
      setLoeschKategorie(null)
    } catch (error) { console.error(error); setFehler('Kategorie konnte nicht sicher gelöscht werden.') }
    finally { setSpeichert(false) }
  }

  function aufgabeKarte(aufgabe) {
                                const ueberfaellig = !aufgabe.quarantaene && !aufgabe.erledigt && aufgabe.faelligAm && aufgabe.faelligAm < heute
                                const individuelleRahmenfarbe = /^#[0-9a-fA-F]{6}$/.test(String(aufgabe.rahmenfarbe || ''))
                                  ? aufgabe.rahmenfarbe
                                  : ''
                                const wirdGezogen = gezogeneAufgabeId === aufgabe.id
                                const istDragZiel = dragUeberAufgabeId === aufgabe.id && !wirdGezogen
                                const kategorie = kategorien.find((eintrag) => eintrag.id === aufgabe.kategorieId)
                                const aufgabeIstOffen = offeneAufgaben[aufgabe.id] === true
                                const hatBeschreibung = Boolean(richTextToPlainText(aufgabe.beschreibung || '').trim())
                                const hatNotiz = Boolean(richTextToPlainText(aufgabe.notizen || '').trim())
                                const inhaltsHinweis = hatBeschreibung && hatNotiz
                                  ? 'Beschreibung und Notiz vorhanden'
                                  : (hatBeschreibung ? 'Beschreibung vorhanden' : 'Notiz vorhanden')
                                const unteraufgaben = unteraufgabenNormalisieren(aufgabe.unteraufgaben)
                                const erledigteUnteraufgaben = unteraufgaben.filter((unteraufgabe) => unteraufgabe.erledigt).length
                                return (
                                  <Card
                                    key={aufgabe.id}
                                    variant="outlined"
                                    draggable={!sortierungSpeichert}
                                    onDragStart={(event) => dragStarten(event, aufgabe)}
                                    onDragOver={(event) => dragUeber(event, aufgabe)}
                                    onDrop={(event) => aufgabeAblegen(event, aufgabe)}
                                    onDragEnd={dragBeenden}
                                    sx={{
                                      width: '100%',
                                      maxWidth: '100%',
                                      overflow: 'hidden',
                                      opacity: wirdGezogen ? 0.45 : (aufgabe.erledigt ? 0.65 : 1),
                                      borderColor: istDragZiel
                                        ? 'primary.main'
                                        : (individuelleRahmenfarbe || (ueberfaellig ? 'error.main' : 'divider')),
                                      borderWidth: istDragZiel ? 2 : (individuelleRahmenfarbe ? 2 : 1),
                                      cursor: manuelleSortierung ? 'grab' : 'default',
                                      transition: 'border-color 120ms ease, opacity 120ms ease',
                                      '&:active': manuelleSortierung ? { cursor: 'grabbing' } : undefined,
                                    }}
                                  >
                                    <CardContent sx={{ p: 1, '&:last-child': { pb: 1 } }}>
                                      <Box
                                        sx={{
                                          display: 'grid',
                                          gridTemplateColumns: {
                                            xs: 'auto minmax(0, 1fr)',
                                            sm: 'auto auto minmax(0, 1fr) auto',
                                          },
                                          columnGap: { xs: 0.5, sm: 1 },
                                          rowGap: 0.75,
                                          alignItems: 'flex-start',
                                          minWidth: 0,
                                        }}
                                      >
                                        <Tooltip title={manuelleSortierung ? 'Ziehen zum Sortieren oder Verschieben' : 'Ziehen, um die Tageskategorie zu ändern'}>
                                            <Box
                                              aria-label="Aufgabe verschieben"
                                              sx={{
                                                display: { xs: 'none', sm: 'grid' },
                                                placeItems: 'center',
                                                minWidth: 28,
                                                minHeight: 40,
                                                color: 'text.secondary',
                                                cursor: 'grab',
                                              }}
                                            >
                                              <DragIndicatorIcon />
                                            </Box>
                                          </Tooltip>
                                        <Checkbox
                                          checked={aufgabe.erledigt === true}
                                          onChange={() => aufgabeStatusAendern(aufgabe)}
                                          sx={{ p: 0.5, flexShrink: 0 }}
                                        />
                                        <Box sx={{ flexGrow: 1, minWidth: 0, overflow: 'hidden' }}>
                                          <Typography
                                           sx={{ fontWeight: 800, ...({
                                              textDecoration: aufgabe.erledigt ? 'line-through' : 'none',
                                              overflowWrap: 'anywhere',
                                              wordBreak: 'break-word',
                                            }) }}>
                                            {aufgabe.titel}
                                          </Typography>
                                          <Stack direction="row" useFlexGap sx={{ gap: 0.75, flexWrap: "wrap", mt: 0.5, ...({ minWidth: 0, alignItems: 'center' }) }}>
                                            {!aufgabeIstOffen && (hatBeschreibung || hatNotiz) && (
                                              <Tooltip title={`${inhaltsHinweis} – zum Anzeigen aufklappen`}>
                                                <IconButton
                                                  size="small"
                                                  color="info"
                                                  aria-label={`${inhaltsHinweis} – Aufgabe ausklappen`}
                                                  aria-expanded={false}
                                                  onClick={() => aufgabeUmschalten(aufgabe.id)}
                                                >
                                                  <InfoOutlinedIcon fontSize="small" />
                                                </IconButton>
                                              </Tooltip>
                                            )}
                                            <Chip size="small" color={prioritaetsFarbe(aufgabe.prioritaet)} label={aufgabe.prioritaet || 'Mittel'} />
                                            <Chip size="small" variant="outlined" label={kategorie?.name || 'Ohne Kategorie'} sx={{ maxWidth: '100%', '& .MuiChip-label': { overflow: 'hidden', textOverflow: 'ellipsis' } }} />
                                            {aufgabe.offeneRueckmeldung === true && (
                                              <Chip size="small" color="info" variant="outlined" label="Offene Rückmeldung" />
                                            )}
                                            {aufgabe.quarantaene && <Chip size="small" color="warning" variant="outlined" label="Quarantäne" />}
                                            {!aufgabe.quarantaene && aufgabe.planungsart === 'kw' && <Chip size="small" variant="outlined" label={datumsGruppeFormatieren(planungsSchluessel(aufgabe))} />}
                                            {!aufgabe.quarantaene && aufgabe.planungsart !== 'kw' && aufgabe.faelligAm && <Chip size="small" variant="outlined" label={datumFormatieren(aufgabe.faelligAm)} />}
                                            {ueberfaellig && <Chip size="small" color="error" label="Überfällig" />}
                                            {unteraufgaben.length > 0 && (
                                              <Chip
                                                size="small"
                                                variant="outlined"
                                                label={`Unteraufgaben: ${erledigteUnteraufgaben}/${unteraufgaben.length}`}
                                              />
                                            )}
                                          </Stack>
                                        </Box>
                                        <Stack
                                          direction="row"
                                         sx={{ alignItems: "flex-start", justifyContent: "flex-end", gap: 0.25, ...({
                                            gridColumn: { xs: '1 / -1', sm: 'auto' },
                                            minWidth: 0,
                                            ml: 'auto',
                                          }) }}>
                                          <Tooltip title="Aufgabe verschieben">
                                            <IconButton size="small" aria-label={`Aufgabe ${aufgabe.titel} verschieben`} onClick={() => verschiebenOeffnen(aufgabe)}><DriveFileMoveIcon fontSize="small" /></IconButton>
                                          </Tooltip>
                                          {aufgabe.quarantaene && <Tooltip title="In die bisherige Planung zurückholen"><IconButton size="small" disabled={speichert} aria-label={`Aufgabe ${aufgabe.titel} zurückholen`} onClick={() => aufgabePlanungAendern(aufgabe, { art: 'zurueck' })}><RestoreIcon fontSize="small" /></IconButton></Tooltip>}
                                          <Tooltip title="Aufgabe bearbeiten">
                                            <IconButton
                                              size="small"
                                              onClick={(event) => {
                                                event.stopPropagation()
                                                aufgabeBearbeiten(aufgabe)
                                              }}
                                              onDragStart={(event) => event.stopPropagation()}
                                              aria-label={`Aufgabe ${aufgabe.titel} bearbeiten`}
                                              sx={{ flexShrink: 0 }}
                                            >
                                              <EditIcon fontSize="small" />
                                            </IconButton>
                                          </Tooltip>
                                          <Tooltip title="Aufgabe löschen">
                                            <IconButton
                                              size="small"
                                              color="error"
                                              onClick={(event) => {
                                                event.stopPropagation()
                                                aufgabeLoeschen(aufgabe)
                                              }}
                                              onDragStart={(event) => event.stopPropagation()}
                                              aria-label={`Aufgabe ${aufgabe.titel} löschen`}
                                              sx={{ flexShrink: 0 }}
                                            >
                                              <DeleteIcon fontSize="small" />
                                            </IconButton>
                                          </Tooltip>
                                        <Tooltip title={aufgabeIstOffen ? 'Aufgabe einklappen' : 'Aufgabe ausklappen'}>
                                          <IconButton
                                            size="small"
                                            onClick={() => aufgabeUmschalten(aufgabe.id)}
                                            aria-expanded={aufgabeIstOffen}
                                            aria-label={aufgabeIstOffen ? 'Aufgabe einklappen' : 'Aufgabe ausklappen'}
                                            sx={{ flexShrink: 0 }}
                                          >
                                            {aufgabeIstOffen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                                          </IconButton>
                                        </Tooltip>
                                        </Stack>
                                      </Box>

                                      <Collapse in={aufgabeIstOffen} timeout="auto" unmountOnExit>
                                        <Divider sx={{ my: 1.5 }} />
                                        <Stack spacing={1.25} sx={{ minWidth: 0 }}>
                                          {aufgabe.beschreibung && (
                                            <Box>
                                              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>Beschreibung</Typography>
                                              <RichTextContent value={aufgabe.beschreibung} sx={{ mt: 0.25 }} />
                                            </Box>
                                          )}
                                          {aufgabe.notizen && (
                                            <Box>
                                              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>Notiz</Typography>
                                              <RichTextContent value={aufgabe.notizen} sx={{ mt: 0.25, fontSize: '0.875rem' }} />
                                            </Box>
                                          )}
                                          <Box>
                                            <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                                              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                                                Unteraufgaben
                                              </Typography>
                                              {unteraufgaben.length > 0 && (
                                                <Chip
                                                  size="small"
                                                  variant="outlined"
                                                  label={`${erledigteUnteraufgaben}/${unteraufgaben.length} erledigt`}
                                                />
                                              )}
                                            </Stack>
                                            {unteraufgaben.length > 0 && (
                                              <Stack spacing={0.5} sx={{ mt: 0.75 }}>
                                                {unteraufgaben.map((unteraufgabe) => (
                                                  <Box
                                                    key={unteraufgabe.id}
                                                    onDragOver={(event) => unteraufgabeDragUeber(event, aufgabe, unteraufgabe)}
                                                    onDrop={(event) => unteraufgabeAblegen(event, aufgabe, unteraufgabe.id)}
                                                    sx={{
                                                      minWidth: 0,
                                                      px: 0.5,
                                                      py: 0.5,
                                                      borderRadius: 1,
                                                      bgcolor: unteraufgabe.erledigt ? 'action.disabledBackground' : 'transparent',
                                                      opacity: unteraufgabe.erledigt ? 0.62 : 1,
                                                      outline: dragUeberUnteraufgabeId === `${aufgabe.id}:${unteraufgabe.id}` ? '2px solid' : 'none',
                                                      outlineColor: 'primary.main',
                                                      outlineOffset: '-1px',
                                                      transition: 'background-color 160ms ease, opacity 160ms ease, outline-color 160ms ease',
                                                      '&:hover': {
                                                        bgcolor: unteraufgabe.erledigt ? 'action.disabledBackground' : 'action.hover',
                                                      },
                                                    }}
                                                  >
                                                    <Box sx={{ minWidth: 0 }}>
                                                      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 0.25, ...({ minWidth: 0 }) }}>
                                                        <Tooltip title={manuelleSortierung ? 'Unteraufgabe ziehen zum Sortieren' : '„Individuell sortieren“ aktivieren'}>
                                                          <Box
                                                            draggable={manuelleSortierung && unteraufgabeSpeichertId !== aufgabe.id}
                                                            onDragStart={(event) => unteraufgabeDragStarten(event, aufgabe, unteraufgabe)}
                                                            onDragEnd={unteraufgabeDragBeenden}
                                                            aria-label={`Unteraufgabe ${unteraufgabe.titel} verschieben`}
                                                            sx={{
                                                              display: 'grid',
                                                              placeItems: 'center',
                                                              width: 26,
                                                              minHeight: 34,
                                                              flexShrink: 0,
                                                              color: manuelleSortierung ? 'text.secondary' : 'action.disabled',
                                                              cursor: manuelleSortierung ? 'grab' : 'default',
                                                              '&:active': manuelleSortierung ? { cursor: 'grabbing' } : undefined,
                                                            }}
                                                          >
                                                            <DragIndicatorIcon fontSize="small" />
                                                          </Box>
                                                        </Tooltip>
                                                        <Checkbox
                                                          size="small"
                                                          checked={unteraufgabe.erledigt}
                                                          disabled={unteraufgabeSpeichertId === aufgabe.id}
                                                          onChange={() => unteraufgabeStatusAendern(aufgabe, unteraufgabe.id)}
                                                          sx={{ p: 0.5, mt: 0.25, flexShrink: 0 }}
                                                          inputProps={{ 'aria-label': `Unteraufgabe ${unteraufgabe.titel} erledigt` }}
                                                        />
                                                        <TextField
                                                          key={`${unteraufgabe.id}-${unteraufgabe.titel}`}
                                                          size="small"
                                                          fullWidth
                                                          multiline
                                                          minRows={1}
                                                          variant="standard"
                                                          label="Unteraufgabe"
                                                          defaultValue={unteraufgabe.titel}
                                                          disabled={unteraufgabeSpeichertId === aufgabe.id}
                                                          onBlur={(event) => unteraufgabeTitelAendern(
                                                            aufgabe,
                                                            unteraufgabe.id,
                                                            event.target.value,
                                                          )}
                                                          inputProps={{
                                                            'aria-label': `Unteraufgabe ${unteraufgabe.titel} bearbeiten`,
                                                          }}
                                                          sx={{
                                                            flexGrow: 1,
                                                            minWidth: 0,
                                                            '& .MuiInputBase-root': { alignItems: 'flex-start' },
                                                            '& .MuiInputBase-inputMultiline': {
                                                              overflow: 'hidden',
                                                              overflowWrap: 'anywhere',
                                                              whiteSpace: 'pre-wrap',
                                                              lineHeight: 1.45,
                                                              textDecoration: unteraufgabe.erledigt ? 'line-through' : 'none',
                                                              textDecorationThickness: unteraufgabe.erledigt ? '1.5px' : 'auto',
                                                              color: unteraufgabe.erledigt ? 'text.disabled' : 'text.primary',
                                                            },
                                                            '& .MuiInputLabel-root': {
                                                              color: unteraufgabe.erledigt ? 'text.disabled' : undefined,
                                                            },
                                                          }}
                                                        />
                                                        <Tooltip title={offeneUnteraufgabeNotizen[`${aufgabe.id}:${unteraufgabe.id}`] ? 'Notiz einklappen' : 'Notiz ausklappen'}>
                                                          <IconButton
                                                            size="small"
                                                            onClick={() => setOffeneUnteraufgabeNotizen((vorher) => {
                                                              const schluessel = `${aufgabe.id}:${unteraufgabe.id}`
                                                              return { ...vorher, [schluessel]: !vorher[schluessel] }
                                                            })}
                                                            aria-expanded={Boolean(offeneUnteraufgabeNotizen[`${aufgabe.id}:${unteraufgabe.id}`])}
                                                            aria-label={`Notiz zu Unteraufgabe ${unteraufgabe.titel} ${offeneUnteraufgabeNotizen[`${aufgabe.id}:${unteraufgabe.id}`] ? 'einklappen' : 'ausklappen'}`}
                                                            sx={{ flexShrink: 0, mt: 0.15 }}
                                                          >
                                                            {offeneUnteraufgabeNotizen[`${aufgabe.id}:${unteraufgabe.id}`] ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
                                                          </IconButton>
                                                        </Tooltip>
                                                        <Tooltip title="Unteraufgabe löschen">
                                                          <IconButton
                                                            size="small"
                                                            color="error"
                                                            disabled={unteraufgabeSpeichertId === aufgabe.id}
                                                            onClick={() => unteraufgabeLoeschen(aufgabe, unteraufgabe)}
                                                            aria-label={`Unteraufgabe ${unteraufgabe.titel} löschen`}
                                                            sx={{ flexShrink: 0, mt: 0.15 }}
                                                          >
                                                            <DeleteIcon fontSize="small" />
                                                          </IconButton>
                                                        </Tooltip>
                                                      </Stack>
                                                      <Collapse in={Boolean(offeneUnteraufgabeNotizen[`${aufgabe.id}:${unteraufgabe.id}`])} timeout="auto" unmountOnExit>
                                                        <Box
                                                          onBlur={(event) => {
                                                            if (event.currentTarget.contains(event.relatedTarget)) return
                                                            unteraufgabeNotizEntwurfSpeichern(aufgabe, unteraufgabe.id)
                                                          }}
                                                          sx={{
                                                            mt: 0.75,
                                                            ml: { xs: 0, sm: 4.25 },
                                                            width: { xs: '100%', sm: 'calc(100% - 34px)' },
                                                            opacity: unteraufgabe.erledigt ? 0.78 : 1,
                                                          }}
                                                        >
                                                          <RichTextEditor
                                                            label="Notiz zur Unteraufgabe"
                                                            value={Object.prototype.hasOwnProperty.call(
                                                              unteraufgabeNotizEntwuerfe,
                                                              `${aufgabe.id}:${unteraufgabe.id}`,
                                                            )
                                                              ? unteraufgabeNotizEntwuerfe[`${aufgabe.id}:${unteraufgabe.id}`]
                                                              : unteraufgabe.notiz}
                                                            onChange={(wert) => setUnteraufgabeNotizEntwuerfe((vorher) => ({
                                                              ...vorher,
                                                              [`${aufgabe.id}:${unteraufgabe.id}`]: wert,
                                                            }))}
                                                            minHeight={76}
                                                          />
                                                        </Box>
                                                      </Collapse>
                                                    </Box>
                                                  </Box>
                                                ))}
                                              </Stack>
                                            )}
                                            <Stack
                                              direction={{ xs: 'column', sm: 'row' }}
                                             sx={{ gap: 0.75, alignItems: { xs: 'stretch', sm: 'center' }, ...({ mt: 0.75 }) }}>
                                              <Stack spacing={0.75} sx={{ flexGrow: 1, minWidth: 0 }}>
                                                <TextField
                                                  size="small"
                                                  fullWidth
                                                  label="Neue Unteraufgabe"
                                                  value={unteraufgabeEingaben[aufgabe.id] || ''}
                                                  disabled={unteraufgabeSpeichertId === aufgabe.id}
                                                  onChange={(event) => setUnteraufgabeEingaben((vorher) => ({
                                                    ...vorher,
                                                    [aufgabe.id]: event.target.value,
                                                  }))}
                                                  onKeyDown={(event) => {
                                                    if (event.key === 'Enter') {
                                                      event.preventDefault()
                                                      unteraufgabeHinzufuegen(aufgabe)
                                                    }
                                                  }}
                                                />
                                                <Box
                                                  sx={{
                                                    opacity: unteraufgabeSpeichertId === aufgabe.id ? 0.6 : 1,
                                                    pointerEvents: unteraufgabeSpeichertId === aufgabe.id ? 'none' : 'auto',
                                                  }}
                                                >
                                                  <RichTextEditor
                                                    label="Notiz zur Unteraufgabe (optional)"
                                                    value={unteraufgabeNotizEingaben[aufgabe.id] || ''}
                                                    onChange={(wert) => setUnteraufgabeNotizEingaben((vorher) => ({
                                                      ...vorher,
                                                      [aufgabe.id]: wert,
                                                    }))}
                                                    minHeight={70}
                                                  />
                                                </Box>
                                              </Stack>
                                              <Button
                                                size="small"
                                                variant="outlined"
                                                startIcon={<AddIcon />}
                                                disabled={
                                                  unteraufgabeSpeichertId === aufgabe.id
                                                  || !String(unteraufgabeEingaben[aufgabe.id] || '').trim()
                                                }
                                                onClick={() => unteraufgabeHinzufuegen(aufgabe)}
                                                sx={{ flexShrink: 0 }}
                                              >
                                                Hinzufügen
                                              </Button>
                                            </Stack>
                                          </Box>
                                          <Stack direction="row" useFlexGap sx={{ gap: 0.75, flexWrap: "wrap" }}>
                                            <Chip size="small" variant="outlined" label={aufgabe.planungsart === 'kw' ? datumsGruppeFormatieren(planungsSchluessel(aufgabe)) : `Fällig: ${datumFormatieren(aufgabe.faelligAm)}`} sx={{ maxWidth: '100%', height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.35, overflowWrap: 'anywhere' } }} />
                                            {aufgabe.verantwortlich && <Chip size="small" variant="outlined" label={`Verantwortlich: ${aufgabe.verantwortlich}`} sx={{ maxWidth: '100%', height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.35, overflowWrap: 'anywhere' } }} />}
                                            {aufgabe.wiederholung && aufgabe.wiederholung !== 'Keine' && <Chip size="small" variant="outlined" label={`Wiederholung: ${aufgabe.wiederholung}`} sx={{ maxWidth: '100%', height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.35, overflowWrap: 'anywhere' } }} />}
                                          </Stack>
                                        </Stack>
                                      </Collapse>
                                    </CardContent>
                                  </Card>
                                )
  }

  const anzahlBetroffen = loeschKategorie ? aufgaben.filter((item) => item.kategorieId === loeschKategorie.id).length : 0

  return (
    <Stack spacing={1.5}>
      <Paper sx={{ p: { xs: 1.5, sm: 2 } }}>
        <Stack direction={{ xs: 'column', md: 'row' }} sx={{ justifyContent: 'space-between', alignItems: { xs: 'stretch', md: 'center' }, gap: 1.25 }}>
          <Box>
            <Typography variant="overline" color="primary" sx={{ fontWeight: 800 }}>Business Suite 5.5.0</Typography>
            <Typography variant="h4" sx={{ fontWeight: 800 }}>Aufgaben</Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>Aufgaben für Arbeit und Privat getrennt planen, priorisieren und verwalten.</Typography>
          </Box>
          <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
            <Button startIcon={<CategoryIcon />} variant="outlined" onClick={neueKategorie}>Kategorie</Button>
            <Button startIcon={<AddIcon />} variant="contained" onClick={() => neueAufgabe()} disabled={!kategorien.length}>Neue Aufgabe</Button>
          </Stack>
        </Stack>
      </Paper>

      <Paper sx={{ p: 1.25 }}>
        <ToggleButtonGroup
          value={bereich}
          exclusive
          onChange={bereichWechseln}
          fullWidth
          color="primary"
          aria-label="Aufgabenbereich auswählen"
          sx={{
            '& .MuiToggleButton-root': {
              py: 0.6,
              gap: 0.75,
              fontWeight: 850,
              textTransform: 'none',
              fontSize: { xs: '0.95rem', sm: '1rem' },
            },
          }}
        >
          <ToggleButton value="arbeit" aria-label="Arbeitsaufgaben anzeigen">
            <WorkIcon />
            Arbeit
          </ToggleButton>
          <ToggleButton value="privat" aria-label="Private Aufgaben anzeigen">
            <HomeOutlinedIcon />
            Privat
          </ToggleButton>
        </ToggleButtonGroup>
      </Paper>

      {fehler && <Alert severity="error" onClose={() => setFehler('')}>{fehler}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 1 }}>
        <Kennzahl icon={<AssignmentIcon color="primary" />} label="Offen" wert={kennzahlen.offen} />
        <Kennzahl icon={<TodayIcon color="warning" />} label="Heute fällig" wert={kennzahlen.heute} />
        <Kennzahl icon={<WarningAmberIcon color="error" />} label="Überfällig" wert={kennzahlen.ueberfaellig} />
        <Kennzahl icon={<TaskAltIcon color="success" />} label="Erledigt" wert={kennzahlen.erledigt} />
      </Box>

      <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
         sx={{ alignItems: { xs: 'stretch', sm: 'center' }, gap: 1, ...({ p: { xs: 1.25, sm: 1.5 }, bgcolor: tagesablaufOffen ? 'action.hover' : 'background.paper' }) }}>
          <Stack
            direction="row"
            onClick={() => setTagesablaufOffen((offen) => !offen)}
           sx={{ alignItems: "flex-start", gap: 0.75, ...({ flexGrow: 1, minWidth: 0, cursor: 'pointer' }) }}>
            <IconButton
              size="small"
              tabIndex={-1}
              aria-label={tagesablaufOffen ? 'Tagesablauf einklappen' : 'Tagesablauf ausklappen'}
              sx={{ flexShrink: 0 }}
            >
              {tagesablaufOffen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
            </IconButton>
            <Box sx={{ minWidth: 0, flexGrow: 1 }}>
              <Stack direction="row" useFlexGap sx={{ gap: 0.75, alignItems: "center", flexWrap: "wrap" }}>
                <Typography sx={{ fontWeight: 850 }}>Tagesablauf</Typography>
                {tagesablaufDatum === heute && <Chip size="small" color="warning" label="Heute" />}
                {tagesablaufSeitenAnzahl > 1 && (
                  <Chip size="small" variant="outlined" label={`Seite ${tagesablaufSeite + 1}/${tagesablaufSeitenAnzahl}`} />
                )}
                {tagesablaufHatAenderungen && <Chip size="small" color="warning" variant="outlined" label="Ungespeichert" />}
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ textTransform: 'capitalize' }}>
                {datumsGruppeFormatieren(tagesablaufDatum)} · {bereichName}
              </Typography>
            </Box>
          </Stack>
          <TextField
            size="small"
            label="Tag"
            type="date"
            value={tagesablaufDatum}
            onChange={tagesablaufDatumWechseln}
            InputLabelProps={{ shrink: true }}
            sx={{ width: { xs: '100%', sm: 180 }, flexShrink: 0 }}
          />
        </Stack>

        <Collapse in={tagesablaufOffen} timeout="auto" unmountOnExit>
          <Divider />
          <Box sx={{ p: { xs: 1.25, sm: 1.75 } }}>
            {!tagesablaufGeladen ? (
              <Typography color="text.secondary">Tagesablauf wird geladen …</Typography>
            ) : (
              <Stack spacing={1.25}>
                <Stack direction="row" useFlexGap sx={{ gap: 0.75, alignItems: "center", flexWrap: "wrap" }}>
                  {tagesablaufEntwuerfe.map((_seite, index) => (
                    <Button
                      key={`tagesablauf-seite-${index + 1}`}
                      size="small"
                      variant={index === tagesablaufSeite ? 'contained' : 'outlined'}
                      onClick={() => setTagesablaufSeite(index)}
                      sx={{ minWidth: 42 }}
                    >
                      {index + 1}
                    </Button>
                  ))}
                  {tagesablaufSeitenAnzahl < MAX_TAGESABLAUF_SEITEN && (
                    <Button
                      size="small"
                      variant="text"
                      startIcon={<AddIcon />}
                      onClick={tagesablaufSeiteHinzufuegen}
                    >
                      Seite
                    </Button>
                  )}
                  <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' } }}>
                    Seite {tagesablaufSeite + 1} von {tagesablaufSeitenAnzahl} · max. {MAX_TAGESABLAUF_SEITEN}
                  </Typography>
                </Stack>
                <RichTextEditor
                  label={`Notiz für ${datumFormatieren(tagesablaufDatum)} · Seite ${tagesablaufSeite + 1}`}
                  value={tagesablaufEntwurf}
                  onChange={tagesablaufEntwurfAktualisieren}
                  minHeight={180}
                />
                <TagesplanAbschnitte key={`${bereich}-${tagesablaufDatum}`} value={tagesablaufAbschnittEntwuerfe} onChange={setTagesablaufAbschnittEntwuerfe} />
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                 sx={{ justifyContent: "space-between", alignItems: { sm: 'center' }, gap: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    Bis zu vier Tagesablauf-Seiten mit Fett, Kursiv, Unterstrichen, Schriftfarbe und Zeilenumbrüchen.
                  </Typography>
                  <Button
                    variant="contained"
                    onClick={tagesablaufSpeichern}
                    disabled={tagesablaufSpeichert || !tagesablaufHatAenderungen}
                    sx={{ minWidth: 120, flexShrink: 0 }}
                  >
                    {tagesablaufSpeichert ? 'Speichert …' : 'Speichern'}
                  </Button>
                </Stack>
              </Stack>
            )}
          </Box>
        </Collapse>
      </Paper>

      <KompaktAbschnitt titel="Suche & Filter">
        <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} sx={{ alignItems: { lg: 'center' } }}>
          <TextField label="Suche" value={suche} onChange={(e) => setSuche(e.target.value)} fullWidth />
          <TextField select label="Kategorie" value={filterKategorie} onChange={(e) => setFilterKategorie(e.target.value)} sx={{ minWidth: 210 }}>
            <MenuItem value="Alle">Alle Kategorien</MenuItem>
            {sortierteKategorien.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
          </TextField>
          <TextField select label="Status" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} sx={{ minWidth: 150 }}>
            {['Offen', 'Erledigt', 'Alle'].map((wert) => <MenuItem key={wert} value={wert}>{wert}</MenuItem>)}
          </TextField>
          <TextField
            select
            label="Sortierung"
            value={sortierung}
            onChange={(e) => setSortierung(e.target.value)}
            disabled={manuelleSortierung}
            sx={{ minWidth: 170 }}
          >
            {['Fälligkeit', 'Titel'].map((wert) => <MenuItem key={wert} value={wert}>{wert}</MenuItem>)}
          </TextField>
          <FormControlLabel
            sx={{ minWidth: 230, ml: { lg: 0.5 } }}
            control={(
              <Switch
                checked={manuelleSortierung}
                onChange={manuelleSortierungUmschalten}
                disabled={sortierungSpeichert}
              />
            )}
            label={sortierungSpeichert ? 'Reihenfolge wird gespeichert …' : 'Individuell sortieren'}
          />
        </Stack>
      </KompaktAbschnitt>

      <KompaktAbschnitt titel="Kalender" hinweis={<Typography variant="body2" color="text.secondary">Optional einen Tag filtern oder Aufgaben auf einen Kalendertag ziehen.</Typography>}>
        <Stack direction="row" useFlexGap sx={{ alignItems: "center", justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}>
          <Button aria-label="Vorheriger Monat" onClick={() => kalenderBlaettern(-1)}>‹</Button>
          <Typography variant="h6" sx={{ fontWeight: 800 }}>{new Date(`${kalenderMonat}-01T12:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</Typography>
          <Button aria-label="Nächster Monat" onClick={() => kalenderBlaettern(1)}>›</Button>
          <Button onClick={() => { setKalenderMonat(heute.slice(0, 7)); setKalenderTag(heute) }}>Heute</Button>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>Rot: Aufgaben im aktuellen Filter. Einen Tag anklicken, um seine Aufgaben zu öffnen.</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: { xs: 0.5, sm: 1 } }}>
          {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((name) => <Typography key={name} sx={{ textAlign: "center", fontWeight: 700 }}>{name}</Typography>)}
          {kalenderTage.map((datum, index) => datum ? (
            <Button key={datum}
              aria-label={`${datumsGruppeFormatieren(datum)}, ${kalenderAnzahlen[datum] || 0} Aufgaben`}
              aria-pressed={kalenderTag === datum}
              onClick={() => { setKalenderTag(datum) }}
              onDragOver={(event) => { if (gezogeneAufgabeId && !sortierungSpeichert) event.preventDefault() }}
              onDrop={(event) => {
                const quelle = aufgaben.find((aufgabe) => aufgabe.id === (event.dataTransfer.getData('text/plain') || gezogeneAufgabeId))
                if (quelle) aufgabeTagesKategorieAendern(event, datum, false, quelle.offeneRueckmeldung === true)
              }}
              sx={{ minWidth: 0, minHeight: 58, flexDirection: 'column', border: '2px solid', borderColor: kalenderTag === datum ? 'primary.main' : datum === heute ? 'text.secondary' : 'divider', color: kalenderAnzahlen[datum] ? 'error.main' : 'text.primary', bgcolor: kalenderAnzahlen[datum] ? 'rgba(211,47,47,0.12)' : 'background.paper', '&:hover': { bgcolor: kalenderAnzahlen[datum] ? 'rgba(211,47,47,0.22)' : 'action.hover' } }}>
              <span>{Number(datum.slice(-2))}</span>
              {Boolean(kalenderAnzahlen[datum]) && <Typography component="span" variant="caption">{kalenderAnzahlen[datum]}</Typography>}
            </Button>
          ) : <Box key={`leer-${index}`} />)}
        </Box>
        {kalenderTag && <Stack direction="row" useFlexGap sx={{ gap: 1, alignItems: "center", flexWrap: "wrap", ...({ mt: 2 }) }}>
          <Typography sx={{ fontWeight: 700 }}>{datumsGruppeFormatieren(kalenderTag)} · {kalenderAnzahlen[kalenderTag] || 0} Aufgaben</Typography>
          <Button startIcon={<AddIcon />} onClick={() => neueAufgabe('', 'Mittel', kalenderTag)}>Aufgabe hinzufügen</Button>
          <Button onClick={() => setKalenderTag('')}>Tagesansicht schließen</Button>
        </Stack>}
      </KompaktAbschnitt>

          <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
            <Button
              fullWidth
              aria-expanded={rueckmeldungsUebersichtOffen}
              onClick={() => setRueckmeldungsUebersichtOffen((offen) => !offen)}
              endIcon={rueckmeldungsUebersichtOffen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              sx={{ p: 2, justifyContent: 'space-between', textTransform: 'none' }}
            >
              <Typography component="span" sx={{ fontWeight: 800 }}>Alle offenen Rückmeldungen · {offeneRueckmeldungenGesamt.length}</Typography>
            </Button>
            <Collapse in={rueckmeldungsUebersichtOffen}><Box
              onDragOver={(event) => {
                if (!gezogeneAufgabeId || sortierungSpeichert) return
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
              }}
              onDrop={(event) => {
                const quelle = aufgaben.find((aufgabe) => aufgabe.id === (event.dataTransfer.getData('text/plain') || gezogeneAufgabeId))
                if (quelle) aufgabeTagesKategorieAendern(event, planungsSchluessel(quelle), false, true)
              }}
              sx={{ mx: 2, mb: 2, p: 1.5, border: '2px dashed', borderColor: 'info.main', borderRadius: 1, bgcolor: gezogeneAufgabeId ? 'action.hover' : 'background.default' }}
            >
              <Typography variant="body2">Aufgabe aus einer KW oder einem Tag hierher ziehen → offene Rückmeldung. Die bisherige Planung bleibt erhalten.</Typography>
            </Box></Collapse>
            <Collapse in={rueckmeldungsUebersichtOffen} timeout="auto">
              <Stack spacing={1.25} sx={{ p: 2, pt: 0 }}>
                <Typography variant="body2" color="text.secondary">
                  Alle offenen Rückmeldungen in „{bereichName}“, unabhängig von Tagesauswahl, Suche und Filtern. Die Einträge bleiben zusätzlich beim jeweiligen Tag oder der Kalenderwoche sichtbar.
                </Typography>
                {!offeneRueckmeldungenGesamt.length && <Typography color="text.secondary">Keine offenen Rückmeldungen vorhanden.</Typography>}
                {offeneRueckmeldungenGesamt.map((aufgabe) => aufgabeKarte(aufgabe))}
              </Stack>
            </Collapse>
          </Paper>

      <AufgabenPlanung key={bereich} bereich={bereich} aufgaben={sortiertePlanAufgaben} kategorien={sortierteKategorien} heute={heute} renderAufgabe={aufgabeKarte} onNeu={neueAufgabe} onDrop={planungAblegen} ausgewaehlterTag={kalenderTag} onAlleTage={() => setKalenderTag('')} />

      <KompaktAbschnitt key={`kategorien-${bereich}`} titel="Oberthemen & Unterkategorien verwalten" anzahl={sortierteKategorien.length} aktionen={<IconButton size="small" color="primary" aria-label="Kategorie hinzufügen" onClick={neueKategorie}><AddIcon /></IconButton>}>
        <Stack spacing={0.75}>{sortierteKategorien.map((kategorie) => <Stack key={kategorie.id} direction="row" sx={{ alignItems: 'center', pl: kategorie.parentId ? 2 : 0 }}>
          <Typography sx={{ fontWeight: kategorie.parentId ? 500 : 800, ...({ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }) }}>{kategorie.parentId ? '↳ ' : ''}{kategorie.name}</Typography>
          <IconButton size="small" aria-label={`Kategorie ${kategorie.name} bearbeiten`} onClick={() => kategorieBearbeiten(kategorie)}><EditIcon fontSize="small" /></IconButton>
          <IconButton size="small" aria-label={`Kategorie ${kategorie.name} löschen`} disabled={kategorie.system === true} onClick={() => loeschenVorbereiten(kategorie)}><DeleteIcon fontSize="small" /></IconButton>
        </Stack>)}</Stack>
      </KompaktAbschnitt>

      <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
        <Stack
          direction="row"
          onClick={() => setErledigteOffen((vorher) => !vorher)}
         sx={{ justifyContent: "space-between", alignItems: "center", ...({ p: 2, cursor: 'pointer', bgcolor: 'action.hover' }) }}>
          <Box>
            <Typography sx={{ fontWeight: 800 }}>Erledigte Aufgaben · {letzteErledigte.length} · {bereichName}</Typography>
            <Typography variant="body2" color="text.secondary">Mit Abschlussdatum und Uhrzeit · jederzeit wiederherstellbar</Typography>
          </Box>
          <IconButton aria-label={erledigteOffen ? 'Erledigte Aufgaben einklappen' : 'Erledigte Aufgaben ausklappen'}>
            {erledigteOffen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </IconButton>
        </Stack>
        <Collapse in={erledigteOffen} timeout="auto">
          <Stack spacing={1} sx={{ p: 2, pt: 1.5 }}>
            {!letzteErledigte.length && <Typography color="text.secondary">In diesem Bereich wurden noch keine Aufgaben erledigt.</Typography>}
            {letzteErledigte.map((aufgabe) => (
              <Paper
                key={aufgabe.id}
                variant="outlined"
                sx={{
                  p: 1.5,
                  borderColor: /^#[0-9a-fA-F]{6}$/.test(String(aufgabe.rahmenfarbe || ''))
                    ? aufgabe.rahmenfarbe
                    : 'divider',
                  borderWidth: /^#[0-9a-fA-F]{6}$/.test(String(aufgabe.rahmenfarbe || '')) ? 2 : 1,
                }}
              >
                <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ justifyContent: "space-between", alignItems: { xs: 'stretch', sm: 'center' }, gap: 1.5 }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 800 }}>{aufgabe.titel}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      Erledigt am {zeitstempelFormatieren(aufgabe.erledigtAm || aufgabe.aktualisiertAm)}
                    </Typography>
                  </Box>
                  <Button variant="outlined" size="small" onClick={() => aufgabeStatusAendern(aufgabe)}>
                    Wiederherstellen
                  </Button>
                </Stack>
              </Paper>
            ))}
          </Stack>
        </Collapse>
      </Paper>

      <Dialog open={aufgabeDialog} onClose={() => setAufgabeDialog(false)} fullWidth maxWidth="sm">
        <DialogTitle>{aufgabeId ? 'Aufgabe bearbeiten' : 'Aufgabe anlegen'}</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <Chip
            icon={aufgabeForm.bereich === 'privat' ? <HomeOutlinedIcon /> : <WorkIcon />}
            label={aufgabeForm.bereich === 'privat' ? 'Privat' : 'Arbeit'}
            color="primary"
            variant="outlined"
            sx={{ alignSelf: 'flex-start', fontWeight: 750 }}
          />
          <TextField
            label="Titel"
            value={aufgabeForm.titel}
            onChange={(event) => setAufgabeForm({ ...aufgabeForm, titel: event.target.value })}
            required
            autoFocus
            fullWidth
            multiline
            minRows={1}
            sx={{
              minWidth: 0,
              '& .MuiInputBase-inputMultiline': {
                overflow: 'hidden',
                overflowWrap: 'anywhere',
                whiteSpace: 'pre-wrap',
              },
            }}
          />
          <RichTextEditor
            label="Beschreibung"
            value={aufgabeForm.beschreibung}
            onChange={(value) => setAufgabeForm((vorher) => ({ ...vorher, beschreibung: value }))}
            minHeight={100}
          />
          <RichTextEditor
            label="Notizen"
            value={aufgabeForm.notizen}
            onChange={(value) => setAufgabeForm((vorher) => ({ ...vorher, notizen: value }))}
            minHeight={100}
          />
          <TextField label="Verantwortlich" value={aufgabeForm.verantwortlich} onChange={(e) => setAufgabeForm({ ...aufgabeForm, verantwortlich: e.target.value })} />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField select fullWidth label="Kategorie" value={aufgabeForm.kategorieId} onChange={(e) => setAufgabeForm({ ...aufgabeForm, kategorieId: e.target.value })} required>{sortierteKategorien.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}</TextField>
            <TextField select fullWidth label="Priorität" value={aufgabeForm.prioritaet} onChange={(e) => setAufgabeForm({ ...aufgabeForm, prioritaet: e.target.value })}>{['Hoch', 'Mittel', 'Niedrig'].map((wert) => <MenuItem key={wert} value={wert}>{wert}</MenuItem>)}</TextField>
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField select fullWidth label="Planungsart" value={aufgabeForm.planungsart === 'kw' ? 'kw' : aufgabeForm.faelligAm ? 'tag' : 'ohne'} onChange={(event) => setAufgabeForm({ ...aufgabeForm, ...planungAusSchluessel(event.target.value === 'kw' ? isoWoche(heute).schluessel : event.target.value === 'tag' ? heute : '') })}>
              <MenuItem value="ohne">Ohne Datum</MenuItem>
              <MenuItem value="tag">Konkreter Tag</MenuItem>
              <MenuItem value="kw">Kalenderwoche (ohne festen Tag)</MenuItem>
            </TextField>
            {aufgabeForm.planungsart === 'kw' ? <Stack direction="row" spacing={2}>
              <TextField fullWidth label="Kalenderjahr" type="number" value={aufgabeForm.kalenderjahr || ''} onChange={(event) => setAufgabeForm({ ...aufgabeForm, kalenderjahr: event.target.value })} />
              <TextField fullWidth label="Kalenderwoche" type="number" inputProps={{ min: 1, max: 53 }} value={aufgabeForm.kalenderwoche || ''} onChange={(event) => setAufgabeForm({ ...aufgabeForm, kalenderwoche: event.target.value })} />
            </Stack> : aufgabeForm.faelligAm ? <TextField fullWidth label="Fällig am" type="date" InputLabelProps={{ shrink: true }} value={aufgabeForm.faelligAm} onChange={(e) => setAufgabeForm({ ...aufgabeForm, faelligAm: e.target.value })} /> : null}
            <TextField select fullWidth label="Wiederholung" value={aufgabeForm.wiederholung} onChange={(e) => setAufgabeForm({ ...aufgabeForm, wiederholung: e.target.value })}>{['Keine', 'Täglich', 'Wöchentlich', 'Monatlich', 'Jährlich'].map((wert) => <MenuItem key={wert} value={wert}>{wert}</MenuItem>)}</TextField>
          </Stack>
          <FormControlLabel
            control={(
              <Checkbox
                checked={aufgabeForm.offeneRueckmeldung === true}
                onChange={(event) => setAufgabeForm((vorher) => ({
                  ...vorher,
                  offeneRueckmeldung: event.target.checked,
                }))}
              />
            )}
            label="Offene Rückmeldung"
          />
          <Paper variant="outlined" sx={{ p: 1.25 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ alignItems: { sm: 'center' } }}>
              <Box sx={{ flexGrow: 1 }}>
                <Typography sx={{ fontWeight: 750 }}>Rahmenfarbe</Typography>
                <Typography variant="caption" color="text.secondary">Frei wählbare Umrandung für diese Aufgabe.</Typography>
              </Box>
              <Box
                component="input"
                type="color"
                aria-label="Rahmenfarbe auswählen"
                value={aufgabeForm.rahmenfarbe || '#1976d2'}
                onChange={(event) => setAufgabeForm((vorher) => ({
                  ...vorher,
                  rahmenfarbe: event.target.value,
                }))}
                sx={{ width: 58, height: 40, p: 0.25, border: '1px solid', borderColor: 'divider', borderRadius: 1, bgcolor: 'background.paper', cursor: 'pointer' }}
              />
              <Button
                size="small"
                variant="outlined"
                disabled={!aufgabeForm.rahmenfarbe}
                onClick={() => setAufgabeForm((vorher) => ({ ...vorher, rahmenfarbe: '' }))}
              >
                Keine Farbe
              </Button>
            </Stack>
          </Paper>
          <TextField select label="Status" value={aufgabeForm.status} onChange={(e) => setAufgabeForm({ ...aufgabeForm, status: e.target.value })}>{['Offen', 'In Bearbeitung', 'Erledigt'].map((wert) => <MenuItem key={wert} value={wert}>{wert}</MenuItem>)}</TextField>
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setAufgabeDialog(false)}>Abbrechen</Button><Button variant="contained" onClick={aufgabeSpeichern} disabled={speichert || !aufgabeForm.titel.trim() || !aufgabeForm.kategorieId}>Speichern</Button></DialogActions>
      </Dialog>

      <Dialog open={Boolean(verschiebenForm)} onClose={() => { if (!speichert) setVerschiebenForm(null) }} fullWidth maxWidth="sm">
        <DialogTitle>Aufgabe verschieben</DialogTitle>
        <DialogContent><Stack spacing={1.5} sx={{ pt: 1 }}>
          <Typography sx={{ fontWeight: 700, ...({ overflowWrap: 'anywhere' }) }}>{verschiebenForm?.titel}</Typography>
          {fehler && <Alert severity="error">{fehler}</Alert>}
          <TextField select label="Ziel" fullWidth value={verschiebenForm?.art || 'ohne'} onChange={(event) => setVerschiebenForm({ ...verschiebenForm, art: event.target.value })}>
            <MenuItem value="ohne">Ohne Datum</MenuItem><MenuItem value="tag">Konkreter Tag</MenuItem><MenuItem value="kw">Kalenderwoche</MenuItem><MenuItem value="quarantaene">Quarantäne – zurückstellen</MenuItem>
            {aufgaben.find((item) => item.id === verschiebenForm?.id)?.quarantaene && <MenuItem value="zurueck">Bisherige Planung wiederherstellen</MenuItem>}
          </TextField>
          {verschiebenForm?.art === 'tag' && <TextField type="date" label="Datum" fullWidth slotProps={{ inputLabel: { shrink: true } }} value={verschiebenForm.datum} onChange={(event) => setVerschiebenForm({ ...verschiebenForm, datum: event.target.value })} />}
          {verschiebenForm?.art === 'kw' && <Stack direction="row" spacing={1}><TextField label="Jahr" type="number" value={verschiebenForm.jahr} onChange={(event) => setVerschiebenForm({ ...verschiebenForm, jahr: event.target.value })} /><TextField label="Kalenderwoche" type="number" value={verschiebenForm.woche} onChange={(event) => setVerschiebenForm({ ...verschiebenForm, woche: event.target.value })} /></Stack>}
          <TextField select label="Kategorie" fullWidth value={verschiebenForm?.kategorieId || ''} onChange={(event) => setVerschiebenForm({ ...verschiebenForm, kategorieId: event.target.value })}>{sortierteKategorien.map((item) => <MenuItem key={item.id} value={item.id}>{item.parentId ? `${kategorien.find((parent) => parent.id === item.parentId)?.name || ''} › ` : ''}{item.name}</MenuItem>)}</TextField>
          <Typography variant="body2" color="text.secondary">In der Quarantäne bleibt die bisherige Planung gespeichert. Die Aufgabe zählt dort nicht zu offenen oder überfälligen Aufgaben.</Typography>
        </Stack></DialogContent>
        <DialogActions><Button disabled={speichert} onClick={() => setVerschiebenForm(null)}>Abbrechen</Button><Button disabled={speichert} variant="contained" onClick={() => aufgabePlanungAendern(aufgaben.find((item) => item.id === verschiebenForm.id), verschiebenForm)}>{speichert ? 'Speichert …' : 'Verschieben'}</Button></DialogActions>
      </Dialog>

      <Dialog open={kategorieDialog} onClose={() => setKategorieDialog(false)} fullWidth maxWidth="xs">
        <DialogTitle>{kategorieId ? 'Kategorie bearbeiten' : 'Kategorie anlegen'}</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          {!kategorieId && <TextField select label="Bereich" value={kategorieBereich} onChange={(e) => { setKategorieBereich(e.target.value); setKategorieParentId('') }} fullWidth>
            <MenuItem value="arbeit">Arbeit</MenuItem>
            <MenuItem value="privat">Privat</MenuItem>
          </TextField>}
          {kategorieId && <Chip icon={kategorieBereich === 'privat' ? <HomeOutlinedIcon /> : <WorkIcon />} label={`Fest zugeordnet: ${kategorieBereich === 'privat' ? 'Privat' : 'Arbeit'}`} color="primary" variant="outlined" sx={{ alignSelf: 'flex-start' }} />}
          <TextField label="Kategoriename" value={kategorieName} onChange={(e) => setKategorieName(e.target.value)} fullWidth autoFocus />
          <TextField select label="Übergeordnetes Thema" fullWidth value={kategorieParentId} disabled={kategorien.find((item) => item.id === kategorieId)?.system === true} onChange={(event) => setKategorieParentId(event.target.value)}>
            <MenuItem value="">Keines – eigenständiges Oberthema</MenuItem>
            {kategorien.filter((item) => (item.bereich || 'arbeit') === kategorieBereich && !item.parentId && item.id !== kategorieId).map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
          </TextField>
          {fehler && <Alert severity="error">{fehler}</Alert>}
          <Alert severity="info">Die Kategorie wird ausschließlich im gewählten Bereich angezeigt und kann später nicht in den anderen Bereich verschoben werden.</Alert>
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setKategorieDialog(false)}>Abbrechen</Button><Button variant="contained" onClick={kategorieSpeichern} disabled={speichert || !kategorieName.trim()}>Speichern</Button></DialogActions>
      </Dialog>

      <Dialog open={loeschKategorie !== null} onClose={() => setLoeschKategorie(null)} fullWidth maxWidth="sm">
        <DialogTitle>Kategorie sicher löschen</DialogTitle>
        <DialogContent><Alert severity="warning" sx={{ mb: 2 }}>Diese Aktion kann nicht rückgängig gemacht werden. Unterkategorien bleiben als eigenständige Oberthemen erhalten.</Alert><Typography>Die Kategorie <strong>{loeschKategorie?.name}</strong> enthält {anzahlBetroffen} Aufgabe{anzahlBetroffen === 1 ? '' : 'n'}.</Typography>{anzahlBetroffen > 0 && <FormControlLabel sx={{ mt: 1 }} control={<Checkbox checked={verschiebeAufgaben} onChange={(e) => setVerschiebeAufgaben(e.target.checked)} />} label={`Aufgaben nach „${standardKategorie?.name || STANDARD_KATEGORIE}“ verschieben`} />}{anzahlBetroffen > 0 && !verschiebeAufgaben && <Alert severity="error" sx={{ mt: 1 }}>Auch alle enthaltenen Aufgaben werden endgültig gelöscht.</Alert>}<Typography sx={{ mt: 2, mb: 1 }}>Zur Bestätigung den Kategorienamen exakt eingeben:</Typography><TextField value={loeschBestaetigung} onChange={(e) => setLoeschBestaetigung(e.target.value)} placeholder={loeschKategorie?.name || ''} fullWidth autoFocus /></DialogContent>
        <DialogActions><Button onClick={() => setLoeschKategorie(null)}>Abbrechen</Button><Button color="error" variant="contained" onClick={kategorieSicherLoeschen} disabled={speichert || loeschBestaetigung !== loeschKategorie?.name}>Endgültig löschen</Button></DialogActions>
      </Dialog>
    </Stack>
  )
}
