import { useState } from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, TextField } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import KompaktAbschnitt from './KompaktAbschnitt'
import { RichTextEditor } from './RichText'

export default function TagesplanAbschnitte({ value, onChange }) {
  const [dialog, setDialog] = useState(false)
  const [titel, setTitel] = useState('')
  function aktualisieren(id, felder) { onChange(value.map((item) => item.id === id ? { ...item, ...felder } : item)) }
  return <Box>
    <Stack spacing={0.75}>
      {value.map((item) => <KompaktAbschnitt key={item.id} titel={item.titel || 'Abschnitt ohne Titel'} aktionen={<IconButton size="small" aria-label={`Tagesplanabschnitt ${item.titel} löschen`} onClick={() => { if (window.confirm(`Abschnitt „${item.titel}“ mit Inhalt löschen? Die Änderung wird mit dem Tagesablauf gespeichert.`)) onChange(value.filter((eintrag) => eintrag.id !== item.id)) }}><DeleteIcon fontSize="small" /></IconButton>}>
        <Stack spacing={1}><TextField label="Abschnittstitel" fullWidth multiline value={item.titel} onChange={(event) => aktualisieren(item.id, { titel: event.target.value })} /><RichTextEditor listen label={`Inhalt ${item.titel}`} value={item.inhalt} onChange={(inhalt) => aktualisieren(item.id, { inhalt })} /></Stack>
      </KompaktAbschnitt>)}
    </Stack>
    <Button size="small" startIcon={<AddIcon />} onClick={() => { setTitel(''); setDialog(true) }} sx={{ mt: 1 }}>Überschrift hinzufügen</Button>
    <Dialog open={dialog} onClose={() => setDialog(false)} fullWidth maxWidth="xs"><DialogTitle>Neuer Tagesplanabschnitt</DialogTitle><DialogContent><TextField autoFocus fullWidth multiline label="Überschrift" value={titel} onChange={(event) => setTitel(event.target.value)} sx={{ mt: 1 }} /></DialogContent><DialogActions><Button onClick={() => setDialog(false)}>Abbrechen</Button><Button disabled={!titel.trim()} onClick={() => { onChange([...value, { id: crypto.randomUUID(), titel: titel.trim(), inhalt: '' }]); setDialog(false) }}>Hinzufügen</Button></DialogActions></Dialog>
  </Box>
}
